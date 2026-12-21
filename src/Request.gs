/**
 * Request.gs : Permintaan GA (GA_REQUEST) - permintaan umum dari HO/cabang ke tim GA.
 */
var GaRequest = (function () {
  function def() {
    return {
      label: 'Permintaan GA', sheet: 'GA_REQUEST', idField: 'REQUEST_ID', prefix: 'GA-REQ', perm: 'request', titleField: 'TITLE', dateField: 'REQUEST_DATE',
      fields: [
        { name: 'REQUEST_DATE', label: 'Tanggal Permintaan', type: 'date', required: true },
        { name: 'OUTLET_ID', label: 'Lokasi', type: 'select', source: 'outlet', required: true },
        { name: 'REQUESTER_NAME', label: 'Nama Pemohon', type: 'text', required: true, max: 100 },
        { name: 'REQUEST_TYPE', label: 'Jenis Permintaan', type: 'select', required: true, options: ['ATK & Perlengkapan', 'Fasilitas & Gedung', 'Kebersihan', 'Keamanan', 'Kendaraan', 'Dokumen & Perizinan', 'Lainnya'] },
        { name: 'TITLE', label: 'Judul Permintaan', type: 'text', required: true, max: 150 },
        { name: 'DESCRIPTION', label: 'Deskripsi', type: 'textarea', required: true },
        { name: 'PRIORITY', label: 'Prioritas', type: 'select', required: true, options: ['Critical', 'High', 'Medium', 'Low'] },
        { name: 'NEEDED_DATE', label: 'Tanggal Dibutuhkan', type: 'date' },
        { name: 'ATTACHMENTS', label: 'Lampiran', type: 'file' },
        { name: 'STATUS', label: 'Status', type: 'select', form: false, options: ['Open', 'In Progress', 'Pending', 'Completed', 'Rejected', 'Cancelled'] },
        { name: 'RESOLUTION_NOTE', label: 'Catatan Penyelesaian', type: 'textarea', form: false },
        { name: 'COMPLETED_AT', label: 'Tanggal Selesai', type: 'text', form: false }
      ],
      statusField: 'STATUS', initialStatus: 'Open',
      transitions: {
        'Open': ['In Progress', 'Pending', 'Rejected', 'Cancelled'],
        'In Progress': ['Pending', 'Completed', 'Cancelled'],
        'Pending': ['In Progress', 'Cancelled']
      },
      editableStatuses: ['Open', 'Pending'],
      listColumns: ['REQUEST_ID', 'REQUEST_DATE', 'OUTLET_ID', 'TITLE', 'REQUEST_TYPE', 'PRIORITY', 'STATUS'],
      filters: ['OUTLET_ID', 'REQUEST_TYPE', 'PRIORITY', 'STATUS'],
      beforeStatus: function (ctx, old, to, changes, p) {
        var note = Util.str(p.note);
        if ((to === 'Rejected' || to === 'Pending' || to === 'Cancelled') && !note) throw new AppError('Catatan/alasan wajib diisi.', 'VALIDATION');
        if (note) changes.RESOLUTION_NOTE = note;
        if (to === 'Completed') changes.COMPLETED_AT = Util.now();
      },
      afterSave: function (ctx, rec, old) {
        if (!old) Notification.notify({ role: 'GA', type: 'NEW_REQUEST', title: 'Permintaan GA baru', message: rec.REQUEST_ID + ' - ' + rec.TITLE, module: 'REQUEST', refId: rec.REQUEST_ID });
      }
    };
  }
  return { def: def };
})();
