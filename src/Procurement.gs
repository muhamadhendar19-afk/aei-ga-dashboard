/**
 * Procurement.gs : pengadaan barang & jasa.
 * Alur: Draft -> Submitted -> Under Review -> (Approval Matrix) Waiting Approval -> Approved -> Ordered -> Received -> Completed.
 */
var Procurement = (function () {
  function def() {
    return {
      label: 'Procurement', sheet: 'GA_PROCUREMENT', idField: 'PROCUREMENT_ID', prefix: 'GA-PRC', perm: 'procurement', titleField: 'ITEM_NAME', dateField: 'REQUEST_DATE',
      fields: [
        { name: 'REQUEST_DATE', label: 'Tanggal Permintaan', type: 'date', required: true },
        { name: 'OUTLET_ID', label: 'Lokasi Pemohon', type: 'select', source: 'outlet', required: true },
        { name: 'REQUESTER_NAME', label: 'Nama Pemohon', type: 'text', required: true, max: 100 },
        { name: 'ITEM_NAME', label: 'Nama Barang / Jasa', type: 'text', required: true, max: 150 },
        { name: 'PROCUREMENT_CATEGORY', label: 'Kategori Pengadaan', type: 'select', required: true, options: ['Barang', 'Jasa', 'ATK & Perlengkapan', 'Peralatan Kantor', 'Peralatan Keamanan', 'IT & Elektronik', 'Furnitur', 'Renovasi', 'Lainnya'] },
        { name: 'QUANTITY', label: 'Jumlah', type: 'number', required: true, min: 1 },
        { name: 'UNIT', label: 'Satuan', type: 'text', max: 30 },
        { name: 'SPECIFICATION', label: 'Spesifikasi', type: 'textarea' },
        { name: 'ESTIMATED_PRICE', label: 'Estimasi Harga Satuan', type: 'currency', required: true, min: 0 },
        { name: 'VENDOR_ID', label: 'Vendor Terpilih', type: 'select', source: 'vendor' },
        { name: 'VENDOR_QUOTES', label: 'Perbandingan Penawaran Vendor', type: 'quotes' },
        { name: 'BUDGET_REF', label: 'Referensi Anggaran', type: 'select', source: 'budget' },
        { name: 'TOTAL_AMOUNT', label: 'Total Pengajuan', type: 'currency', form: false },
        { name: 'STATUS', label: 'Status', type: 'select', form: false, options: ['Draft', 'Submitted', 'Under Review', 'Waiting Approval', 'Approved', 'Rejected', 'Ordered', 'Received', 'Completed'] },
        { name: 'PURCHASE_PROOF', label: 'Bukti Pembelian', type: 'file', form: false },
        { name: 'PAYMENT_PROOF', label: 'Bukti Pembayaran', type: 'file', form: false },
        { name: 'RECEIPT_PROOF', label: 'Bukti Penerimaan Barang', type: 'file', form: false },
        { name: 'RECEIVER_NAME', label: 'Nama Penerima', type: 'text', form: false },
        { name: 'RECEIVED_DATE', label: 'Tanggal Penerimaan', type: 'date', form: false },
        { name: 'ORDERED_AT', label: 'Tanggal Order', type: 'text', form: false },
        { name: 'COMPLETED_AT', label: 'Tanggal Selesai', type: 'text', form: false }
      ],
      statusField: 'STATUS', initialStatus: 'Draft',
      transitions: {
        'Draft': ['Submitted'], 'Submitted': ['Under Review', 'Draft'], 'Under Review': ['Draft'],
        'Approved': ['Ordered'], 'Received': ['Completed']
      },
      editableStatuses: ['Draft', 'Submitted', 'Under Review'],
      approval: {
        amountField: 'TOTAL_AMOUNT', categoryField: 'PROCUREMENT_CATEGORY', submitStatuses: ['Draft', 'Submitted', 'Under Review'],
        waitingStatus: function () { return 'Waiting Approval'; },
        approvedStatus: 'Approved', rejectedStatus: 'Rejected', revisionStatus: 'Draft'
      },
      listColumns: ['PROCUREMENT_ID', 'REQUEST_DATE', 'OUTLET_ID', 'ITEM_NAME', 'QUANTITY', 'TOTAL_AMOUNT', 'VENDOR_ID', 'STATUS'],
      filters: ['OUTLET_ID', 'PROCUREMENT_CATEGORY', 'STATUS', 'VENDOR_ID'],
      actions: ['procurement.receive'],
      beforeSave: function (ctx, rec) { rec.TOTAL_AMOUNT = Util.num(rec.QUANTITY) * Util.num(rec.ESTIMATED_PRICE); },
      beforeStatus: function (ctx, old, to, changes) {
        if (to === 'Submitted' && !Util.str(old.VENDOR_ID) && !Util.str(old.VENDOR_QUOTES)) throw new AppError('Lengkapi vendor terpilih atau perbandingan penawaran vendor sebelum mengirim.', 'VALIDATION');
        if (to === 'Ordered') {
          if (!Util.str(old.PURCHASE_PROOF)) throw new AppError('Unggah bukti pembelian (PO/invoice) terlebih dahulu.', 'VALIDATION');
          changes.ORDERED_AT = Util.now();
        }
        if (to === 'Completed') {
          if (!Util.str(old.PAYMENT_PROOF)) throw new AppError('Unggah bukti pembayaran terlebih dahulu.', 'VALIDATION');
          changes.COMPLETED_AT = Util.now();
        }
      },
      afterStatus: function (ctx, rec, from, to) {
        if (to === 'Completed') {
          Notification.notify({ role: 'GA', type: 'PROCUREMENT_DONE', title: 'Procurement selesai', message: rec.PROCUREMENT_ID + ' - ' + rec.ITEM_NAME + ' telah selesai.', module: 'PROCUREMENT', refId: rec.PROCUREMENT_ID });
          if (rec.CREATED_BY && rec.CREATED_BY !== ctx.user.USER_ID) Notification.notify({ userId: rec.CREATED_BY, type: 'PROCUREMENT_DONE', title: 'Procurement selesai', message: rec.PROCUREMENT_ID + ' telah selesai.', module: 'PROCUREMENT', refId: rec.PROCUREMENT_ID });
        }
      },
      listSummary: function (rows) { return { total: Util.sum(rows, 'TOTAL_AMOUNT') }; }
    };
  }

  /** Mencatat penerimaan barang: nama penerima, tanggal, dan bukti penerimaan wajib. */
  function receive(ctx, p) {
    Permissions.require(ctx, 'procurement.update');
    var d = ModuleEngine.def('PROCUREMENT');
    var id = Util.str(p.id), receiver = Util.str(p.receiverName).slice(0, 100), date = Util.str(p.receivedDate);
    if (!receiver) throw new AppError('Nama penerima wajib diisi.', 'VALIDATION');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError('Tanggal penerimaan tidak valid.', 'VALIDATION');
    var cur = ModuleEngine.find(d, id);
    if (cur.STATUS !== 'Ordered') throw new AppError('Penerimaan hanya untuk procurement berstatus Ordered.', 'VALIDATION');
    var files = p.files || {};
    ModuleEngine.attachFiles(ctx, d, id, { RECEIPT_PROOF: files.RECEIPT_PROOF, PAYMENT_PROOF: files.PAYMENT_PROOF }, null);
    var rec = Db.withLock(function () {
      var old = ModuleEngine.find(d, id);
      if (old.STATUS !== 'Ordered') throw new AppError('Status sudah berubah. Muat ulang data.', 'VALIDATION');
      if (!Util.str(old.RECEIPT_PROOF)) throw new AppError('Bukti penerimaan barang wajib diunggah.', 'VALIDATION');
      return Db.updateById(d.sheet, d.idField, id, { STATUS: 'Received', RECEIVER_NAME: receiver, RECEIVED_DATE: date, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID });
    });
    AuditLog.write(ctx, 'PROCUREMENT_RECEIVED', 'procurement', id, { receiver: receiver, date: date });
    return rec;
  }

  return { def: def, receive: receive };
})();
