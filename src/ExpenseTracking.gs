/**
 * ExpenseTracking.gs : pencatatan biaya operasional GA dan pengendalian terhadap anggaran.
 */
var ExpenseTracking = (function () {
  function def() {
    return {
      label: 'Biaya Operasional', sheet: 'GA_EXPENSE', idField: 'EXPENSE_ID', prefix: 'GA-EXP', perm: 'expense', titleField: 'DESCRIPTION', dateField: 'TRANSACTION_DATE',
      fields: [
        { name: 'TRANSACTION_DATE', label: 'Tanggal Transaksi', type: 'date', required: true },
        { name: 'OUTLET_ID', label: 'Lokasi', type: 'select', source: 'outlet', required: true },
        { name: 'CATEGORY', label: 'Kategori Biaya', type: 'select', source: 'expenseCategory', required: true },
        { name: 'DESCRIPTION', label: 'Deskripsi', type: 'textarea', required: true, max: 1000 },
        { name: 'AMOUNT', label: 'Nominal', type: 'currency', required: true, min: 1 },
        { name: 'VENDOR_ID', label: 'Vendor', type: 'select', source: 'vendor' },
        { name: 'BUDGET_REF', label: 'Referensi Pengajuan Anggaran', type: 'select', source: 'budget', help: 'Hanya anggaran berstatus Approved.' },
        { name: 'REF_MODULE_ID', label: 'Referensi Tiket/Procurement (opsional)', type: 'text', max: 40 },
        { name: 'RECEIPT', label: 'Bukti Transaksi', type: 'file', required: true },
        { name: 'PAYMENT_STATUS', label: 'Status Pembayaran', type: 'select', required: true, options: ['Belum Dibayar', 'Dibayar Sebagian', 'Lunas'] },
        { name: 'PAYMENT_DATE', label: 'Tanggal Pembayaran', type: 'date' },
        { name: 'NOTES', label: 'Catatan', type: 'textarea' }
      ],
      listColumns: ['EXPENSE_ID', 'TRANSACTION_DATE', 'OUTLET_ID', 'CATEGORY', 'DESCRIPTION', 'AMOUNT', 'BUDGET_REF', 'PAYMENT_STATUS'],
      filters: ['OUTLET_ID', 'CATEGORY', 'PAYMENT_STATUS', 'BUDGET_REF', 'VENDOR_ID'],
      beforeSave: function (ctx, rec, old) {
        var ref = Util.str(rec.BUDGET_REF);
        if (!ref) return;
        var b = Db.findBy('GA_BUDGET', 'BUDGET_ID', ref);
        if (!b || Util.bool(b.IS_ARCHIVED)) throw new AppError('Anggaran referensi tidak ditemukan.', 'VALIDATION');
        if (b.STATUS !== 'Approved') throw new AppError('Biaya hanya dapat direalisasikan pada anggaran berstatus Approved (status saat ini: ' + b.STATUS + ').', 'VALIDATION');
        var used = Db.rows('GA_EXPENSE').filter(function (e) { return e.BUDGET_REF === ref && !Util.bool(e.IS_ARCHIVED) && e.EXPENSE_ID !== rec.EXPENSE_ID; })
          .reduce(function (a, e) { return a + Util.num(e.AMOUNT); }, 0);
        var remaining = Util.num(b.APPROVED_AMOUNT) - used;
        if (Util.num(rec.AMOUNT) > remaining && Settings.get('ALLOW_OVER_BUDGET').toUpperCase() !== 'TRUE') {
          throw new AppError('Nominal melebihi sisa anggaran ' + ref + ' (sisa: Rp ' + remaining.toLocaleString('id-ID') + '). Ajukan tambahan anggaran terlebih dahulu.', 'BUDGET_EXCEEDED');
        }
      },
      afterSave: function (ctx, rec, old) {
        BudgetManagement.recalc(ctx, rec.BUDGET_REF);
        if (old && old.BUDGET_REF && old.BUDGET_REF !== rec.BUDGET_REF) BudgetManagement.recalc(ctx, old.BUDGET_REF);
      },
      afterArchive: function (ctx, rec) { BudgetManagement.recalc(ctx, rec.BUDGET_REF); },
      listSummary: function (rows) { return { total: Util.sum(rows, 'AMOUNT') }; }
    };
  }

  /** Laporan biaya berdasarkan periode, kategori, dan cabang. */
  function report(ctx, p) {
    Permissions.require(ctx, 'expense.view');
    var from = Util.str(p.dateFrom), to = Util.str(p.dateTo), outlet = Util.str(p.outlet), cat = Util.str(p.category);
    var labels = Lookups.labels();
    var rows = Db.rows('GA_EXPENSE').filter(function (r) {
      if (Util.bool(r.IS_ARCHIVED)) return false;
      var d = String(r.TRANSACTION_DATE).slice(0, 10);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (outlet && r.OUTLET_ID !== outlet) return false;
      if (cat && r.CATEGORY !== cat) return false;
      return true;
    });
    function group(fn) {
      var o = {};
      rows.forEach(function (r) { var k = fn(r); o[k] = (o[k] || 0) + Util.num(r.AMOUNT); });
      return o;
    }
    return {
      total: Util.sum(rows, 'AMOUNT'), count: rows.length,
      byMonth: group(function (r) { return String(r.TRANSACTION_DATE).slice(0, 7); }),
      byCategory: group(function (r) { return labels[r.CATEGORY] || r.CATEGORY; }),
      byOutlet: group(function (r) { return labels[r.OUTLET_ID] || r.OUTLET_ID; })
    };
  }

  return { def: def, report: report };
})();
