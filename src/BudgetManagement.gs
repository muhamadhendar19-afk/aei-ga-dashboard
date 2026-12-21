/**
 * BudgetManagement.gs : pengajuan, persetujuan (via Approval Matrix), realisasi, dan sisa anggaran GA.
 * Realisasi dihitung otomatis dari GA_EXPENSE yang mereferensikan BUDGET_ID (tidak diinput manual).
 */
var BudgetManagement = (function () {
  var MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  var STEP_STATUS = { FINANCE: 'Waiting Finance', HR: 'Waiting HR', COO: 'Waiting COO', GA: 'Under Review' };

  function def() {
    return {
      label: 'Anggaran', sheet: 'GA_BUDGET', idField: 'BUDGET_ID', prefix: 'GA-BDG', perm: 'budget', titleField: 'TITLE', dateField: 'CREATED_AT',
      fields: [
        { name: 'TITLE', label: 'Judul Pengajuan', type: 'text', required: true, max: 150 },
        { name: 'CATEGORY', label: 'Kategori Anggaran', type: 'select', source: 'budgetCategory', required: true },
        { name: 'SCOPE', label: 'Cakupan', type: 'select', required: true, options: ['Head Office', 'Cabang'] },
        { name: 'OUTLET_ID', label: 'Outlet / Lokasi', type: 'select', source: 'outlet', help: 'Wajib untuk anggaran cabang.' },
        { name: 'PERIOD_TYPE', label: 'Jenis Periode', type: 'select', required: true, options: ['Bulanan', 'Tahunan'] },
        { name: 'PERIOD_YEAR', label: 'Tahun', type: 'number', required: true, min: 2020, maxValue: 2100 },
        { name: 'PERIOD_MONTH', label: 'Bulan', type: 'select', options: MONTHS, help: 'Wajib untuk anggaran bulanan.' },
        { name: 'ESTIMATED_COST', label: 'Estimasi Biaya', type: 'currency', required: true, min: 0 },
        { name: 'REQUESTED_AMOUNT', label: 'Nominal Pengajuan', type: 'currency', required: true, min: 1 },
        { name: 'DESCRIPTION', label: 'Justifikasi / Keterangan', type: 'textarea', required: true },
        { name: 'ATTACHMENTS', label: 'Dokumen Pendukung', type: 'file' },
        { name: 'APPROVED_AMOUNT', label: 'Nominal Disetujui', type: 'currency', form: false },
        { name: 'REALIZED_AMOUNT', label: 'Realisasi', type: 'currency', form: false },
        { name: 'REMAINING_AMOUNT', label: 'Sisa Anggaran', type: 'currency', form: false },
        { name: 'STATUS', label: 'Status', type: 'select', form: false, options: ['Draft', 'Submitted', 'Under Review', 'Waiting Finance', 'Waiting HR', 'Waiting COO', 'Approved', 'Rejected', 'Revision Required', 'Completed'] },
        { name: 'REVISION_COUNT', label: 'Jumlah Revisi', type: 'number', form: false },
        { name: 'COMPLETED_AT', label: 'Tanggal Selesai', type: 'text', form: false }
      ],
      statusField: 'STATUS', initialStatus: 'Draft',
      transitions: { 'Approved': ['Completed'] },
      editableStatuses: ['Draft', 'Revision Required'],
      approval: {
        amountField: 'REQUESTED_AMOUNT', categoryField: 'CATEGORY', submitStatuses: ['Draft', 'Revision Required'], trackApprovedAmount: true,
        waitingStatus: function (step) { return STEP_STATUS[step] || 'Under Review'; },
        approvedStatus: 'Approved', rejectedStatus: 'Rejected', revisionStatus: 'Revision Required',
        onSubmit: function (ctx, rec, changes) { changes.APPROVED_AMOUNT = ''; },
        onApproved: function (ctx, changes, rec) {
          changes.REMAINING_AMOUNT = Util.num(changes.APPROVED_AMOUNT) - Util.num(rec.REALIZED_AMOUNT);
        }
      },
      listColumns: ['BUDGET_ID', 'TITLE', 'CATEGORY', 'SCOPE', 'OUTLET_ID', 'PERIOD_YEAR', 'PERIOD_MONTH', 'REQUESTED_AMOUNT', 'APPROVED_AMOUNT', 'REALIZED_AMOUNT', 'REMAINING_AMOUNT', 'STATUS'],
      filters: ['CATEGORY', 'SCOPE', 'OUTLET_ID', 'PERIOD_TYPE', 'PERIOD_YEAR', 'STATUS'],
      beforeSave: function (ctx, rec, old) {
        if (rec.SCOPE === 'Cabang' && !Util.str(rec.OUTLET_ID)) throw new AppError('Outlet wajib dipilih untuk anggaran cabang.', 'VALIDATION');
        if (rec.PERIOD_TYPE === 'Bulanan' && !Util.str(rec.PERIOD_MONTH)) throw new AppError('Bulan wajib dipilih untuk anggaran bulanan.', 'VALIDATION');
        if (rec.PERIOD_TYPE === 'Tahunan') rec.PERIOD_MONTH = '';
        if (!old) { rec.REALIZED_AMOUNT = 0; rec.REMAINING_AMOUNT = 0; rec.REVISION_COUNT = 0; }
      },
      beforeStatus: function (ctx, old, to, changes) {
        if (to === 'Completed') changes.COMPLETED_AT = Util.now();
      },
      canArchive: function (ctx, old) {
        var used = Db.rows('GA_EXPENSE').some(function (e) { return e.BUDGET_REF === old.BUDGET_ID && !Util.bool(e.IS_ARCHIVED); });
        if (used) throw new AppError('Anggaran sudah memiliki realisasi biaya dan tidak dapat diarsipkan.', 'VALIDATION');
        if (['Waiting Finance', 'Waiting HR', 'Waiting COO'].indexOf(old.STATUS) > -1) throw new AppError('Anggaran sedang dalam proses persetujuan.', 'VALIDATION');
      },
      listSummary: function (rows) {
        return { requested: Util.sum(rows, 'REQUESTED_AMOUNT'), approved: Util.sum(rows, 'APPROVED_AMOUNT'), realized: Util.sum(rows, 'REALIZED_AMOUNT'), remaining: Util.sum(rows, 'REMAINING_AMOUNT') };
      }
    };
  }

  /** Menghitung ulang realisasi & sisa anggaran dari data biaya, lalu memberi notifikasi batas anggaran. */
  function recalc(ctx, budgetId) {
    if (!budgetId) return null;
    return Db.withLock(function () {
      var b = Db.findBy('GA_BUDGET', 'BUDGET_ID', budgetId);
      if (!b) return null;
      var realized = Db.rows('GA_EXPENSE').filter(function (e) { return e.BUDGET_REF === budgetId && !Util.bool(e.IS_ARCHIVED); })
        .reduce(function (a, e) { return a + Util.num(e.AMOUNT); }, 0);
      var approved = Util.num(b.APPROVED_AMOUNT);
      var rec = Db.updateById('GA_BUDGET', 'BUDGET_ID', budgetId, { REALIZED_AMOUNT: realized, REMAINING_AMOUNT: approved - realized });
      if (approved > 0) {
        var pct = realized / approved * 100;
        var warn = Util.num(Settings.get('BUDGET_WARNING_PERCENT')) || 90;
        if (pct > 100) {
          Notification.notify({ role: 'GA', type: 'BUDGET_OVER', title: 'Anggaran melebihi batas', message: budgetId + ' - ' + b.TITLE + ': realisasi ' + pct.toFixed(1) + '% dari nominal disetujui.', module: 'BUDGET', refId: budgetId, dedupeKey: 'BDG_OVER_' + budgetId + '_' + Math.floor(realized) });
          Notification.notify({ role: 'COO', type: 'BUDGET_OVER', title: 'Anggaran melebihi batas', message: budgetId + ' - ' + b.TITLE + ': realisasi ' + pct.toFixed(1) + '%.', module: 'BUDGET', refId: budgetId, dedupeKey: 'BDG_OVER_COO_' + budgetId + '_' + Math.floor(realized) });
        } else if (pct >= warn) {
          Notification.notify({ role: 'GA', type: 'BUDGET_WARNING', title: 'Anggaran mendekati batas', message: budgetId + ' - ' + b.TITLE + ': realisasi ' + pct.toFixed(1) + '%.', module: 'BUDGET', refId: budgetId, dedupeKey: 'BDG_WARN_' + budgetId });
        }
      }
      return rec;
    });
  }

  function summary(ctx, p) {
    Permissions.require(ctx, 'budget.view');
    var year = Util.str(p.year) || Util.today().slice(0, 4);
    var rows = Db.rows('GA_BUDGET').filter(function (r) { return !Util.bool(r.IS_ARCHIVED) && String(r.PERIOD_YEAR) === year; });
    var labels = Lookups.labels();
    function group(field) {
      var o = {};
      rows.forEach(function (r) {
        var k = labels[r[field]] || r[field] || (field === 'OUTLET_ID' ? 'Head Office' : '-');
        o[k] = o[k] || { requested: 0, approved: 0, realized: 0, remaining: 0 };
        o[k].requested += Util.num(r.REQUESTED_AMOUNT); o[k].approved += Util.num(r.APPROVED_AMOUNT);
        o[k].realized += Util.num(r.REALIZED_AMOUNT); o[k].remaining += Util.num(r.REMAINING_AMOUNT);
      });
      return o;
    }
    return { year: year, byCategory: group('CATEGORY'), byOutlet: group('OUTLET_ID'), byStatus: Util.groupCount(rows, 'STATUS') };
  }

  function history(ctx, p) {
    Permissions.require(ctx, 'budget.view');
    var id = Util.str(p.id);
    return {
      approvals: Approval.historyFor('BUDGET', id),
      changes: Db.rows('AUDIT_LOG').filter(function (r) { return r.REF_ID === id; })
        .sort(function (a, b) { return String(b.TIMESTAMP).localeCompare(String(a.TIMESTAMP)); })
    };
  }

  return { def: def, recalc: recalc, summary: summary, history: history };
})();
