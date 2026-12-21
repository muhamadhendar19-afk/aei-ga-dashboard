/**
 * Maintenance.gs : tiket perbaikan & pemeliharaan fasilitas HO dan cabang.
 * Alur: Open -> Under Review -> (Approval Matrix) Waiting Approval -> In Progress -> Completed.
 */
var Maintenance = (function () {
  var CLOSED = ['Completed', 'Rejected', 'Cancelled'];

  function def() {
    return {
      label: 'Maintenance', sheet: 'GA_MAINTENANCE', idField: 'TICKET_ID', prefix: 'GA-MTN', perm: 'maintenance', titleField: 'DESCRIPTION', dateField: 'REPORT_DATE',
      fields: [
        { name: 'REPORT_DATE', label: 'Tanggal Laporan', type: 'date', required: true },
        { name: 'OUTLET_ID', label: 'Lokasi', type: 'select', source: 'outlet', required: true },
        { name: 'ASSET_ID', label: 'Aset Terkait (opsional)', type: 'select', source: 'asset' },
        { name: 'REPORTER_NAME', label: 'Nama Pelapor', type: 'text', required: true, max: 100 },
        { name: 'DAMAGE_CATEGORY', label: 'Kategori Kerusakan', type: 'select', required: true, options: ['Bangunan', 'Listrik', 'Air & Sanitasi', 'AC & Pendingin', 'Keamanan & CCTV', 'Brankas & Etalase', 'IT & Jaringan', 'Kendaraan', 'Furnitur', 'Lainnya'] },
        { name: 'DESCRIPTION', label: 'Deskripsi Masalah', type: 'textarea', required: true },
        { name: 'DAMAGE_PHOTO', label: 'Foto Kerusakan', type: 'image' },
        { name: 'PRIORITY', label: 'Tingkat Prioritas', type: 'select', required: true, options: ['Critical', 'High', 'Medium', 'Low'] },
        { name: 'ESTIMATED_COST', label: 'Estimasi Biaya', type: 'currency', required: true, min: 0 },
        { name: 'VENDOR_ID', label: 'Vendor Pelaksana', type: 'select', source: 'vendor' },
        { name: 'SCHEDULED_DATE', label: 'Jadwal Pengerjaan', type: 'date' },
        { name: 'STATUS', label: 'Status', type: 'select', form: false, options: ['Open', 'Under Review', 'Waiting Approval', 'In Progress', 'Completed', 'Rejected', 'Cancelled'] },
        { name: 'PROGRESS', label: 'Progress (%)', type: 'number', form: false },
        { name: 'WORK_NOTE', label: 'Catatan Pekerjaan', type: 'textarea', form: false },
        { name: 'ACTUAL_COST', label: 'Biaya Aktual', type: 'currency', form: false },
        { name: 'RESULT_PHOTO', label: 'Foto Hasil Perbaikan', type: 'image', form: false },
        { name: 'COMPLETION_PROOF', label: 'Bukti Penyelesaian', type: 'file', form: false },
        { name: 'COMPLETED_AT', label: 'Tanggal Selesai', type: 'text', form: false }
      ],
      statusField: 'STATUS', initialStatus: 'Open',
      transitions: { 'Open': ['Under Review', 'Rejected', 'Cancelled'], 'Under Review': ['Rejected', 'Cancelled'], 'In Progress': ['Cancelled'] },
      editableStatuses: ['Open', 'Under Review'],
      approval: {
        amountField: 'ESTIMATED_COST', categoryField: 'DAMAGE_CATEGORY', submitStatuses: ['Open', 'Under Review'],
        waitingStatus: function () { return 'Waiting Approval'; },
        approvedStatus: 'In Progress', rejectedStatus: 'Rejected', revisionStatus: 'Under Review',
        onApproved: function (ctx, changes) { changes.PROGRESS = 0; }
      },
      listColumns: ['TICKET_ID', 'REPORT_DATE', 'OUTLET_ID', 'DAMAGE_CATEGORY', 'PRIORITY', 'ESTIMATED_COST', 'SCHEDULED_DATE', 'PROGRESS', 'STATUS'],
      filters: ['OUTLET_ID', 'DAMAGE_CATEGORY', 'PRIORITY', 'STATUS'],
      actions: ['maintenance.progress'],
      beforeStatus: function (ctx, old, to, changes, p) {
        if (['Rejected', 'Cancelled'].indexOf(to) > -1 && !Util.str(p.note)) throw new AppError('Alasan wajib diisi.', 'VALIDATION');
        if (Util.str(p.note)) changes.WORK_NOTE = Util.str(p.note).slice(0, 2000);
      },
      afterSave: function (ctx, rec, old) {
        if (!old) Notification.notify({ role: 'GA', type: 'NEW_MAINTENANCE', title: 'Maintenance baru (' + rec.PRIORITY + ')', message: rec.TICKET_ID + ' - ' + String(rec.DESCRIPTION).slice(0, 120), module: 'MAINTENANCE', refId: rec.TICKET_ID });
      },
      listSummary: function (rows) { return { estimated: Util.sum(rows, 'ESTIMATED_COST'), actual: Util.sum(rows, 'ACTUAL_COST') }; }
    };
  }

  /** Update progress pekerjaan; complete=true menyelesaikan tiket (wajib biaya aktual & bukti penyelesaian). */
  function updateProgress(ctx, p) {
    Permissions.require(ctx, 'maintenance.update');
    var d = ModuleEngine.def('MAINTENANCE');
    var id = Util.str(p.id);
    var cur = ModuleEngine.find(d, id);
    if (cur.STATUS !== 'In Progress') throw new AppError('Progress hanya dapat diperbarui untuk tiket berstatus In Progress.', 'VALIDATION');
    var progress = Util.num(p.progress);
    if (progress < 0 || progress > 100) throw new AppError('Progress harus 0-100.', 'VALIDATION');
    var files = p.files || {};
    var upd = ModuleEngine.attachFiles(ctx, d, id, { RESULT_PHOTO: files.RESULT_PHOTO, COMPLETION_PROOF: files.COMPLETION_PROOF }, null);
    var res = Db.withLock(function () {
      var old = ModuleEngine.find(d, id);
      if (old.STATUS !== 'In Progress') throw new AppError('Status tiket sudah berubah. Muat ulang data.', 'VALIDATION');
      var ch = { PROGRESS: progress, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID };
      if (Util.str(p.note)) ch.WORK_NOTE = Util.str(p.note).slice(0, 2000);
      if (p.actualCost !== '' && p.actualCost !== undefined && p.actualCost !== null) {
        if (Util.num(p.actualCost) < 0) throw new AppError('Biaya aktual tidak valid.', 'VALIDATION');
        ch.ACTUAL_COST = Util.num(p.actualCost);
      }
      if (p.complete) {
        if (ch.ACTUAL_COST === undefined && Util.str(old.ACTUAL_COST) === '') throw new AppError('Biaya aktual wajib diisi untuk menyelesaikan tiket.', 'VALIDATION');
        if (!Util.str(old.COMPLETION_PROOF)) throw new AppError('Bukti penyelesaian wajib diunggah untuk menyelesaikan tiket.', 'VALIDATION');
        ch.PROGRESS = 100; ch.STATUS = 'Completed'; ch.COMPLETED_AT = Util.now();
      }
      return { old: old, rec: Db.updateById(d.sheet, d.idField, id, ch) };
    });
    AuditLog.write(ctx, p.complete ? 'MAINTENANCE_COMPLETED' : 'MAINTENANCE_PROGRESS', 'maintenance', id, { progress: res.rec.PROGRESS, actualCost: res.rec.ACTUAL_COST, note: Util.str(p.note) });
    if (p.complete) Notification.notify({ userId: res.rec.CREATED_BY, type: 'MAINTENANCE_DONE', title: 'Maintenance selesai', message: id + ' telah diselesaikan.', module: 'MAINTENANCE', refId: id });
    return res.rec;
  }

  /** Dipanggil trigger harian: notifikasi maintenance yang melewati jadwal pengerjaan. */
  function checkOverdue() {
    var today = Util.today(), count = 0;
    Db.rows('GA_MAINTENANCE').forEach(function (r) {
      if (Util.bool(r.IS_ARCHIVED) || CLOSED.indexOf(r.STATUS) > -1) return;
      var sched = String(r.SCHEDULED_DATE || '').slice(0, 10);
      if (sched && sched < today) {
        count++;
        Notification.notify({ role: 'GA', type: 'MAINTENANCE_OVERDUE', title: 'Maintenance terlambat', message: r.TICKET_ID + ' melewati jadwal ' + sched + ' (status: ' + r.STATUS + ').', module: 'MAINTENANCE', refId: r.TICKET_ID, dedupeKey: 'MTN_LATE_' + r.TICKET_ID + '_' + sched });
      }
    });
    return count;
  }

  return { def: def, updateProgress: updateProgress, checkOverdue: checkOverdue, CLOSED: CLOSED };
})();
