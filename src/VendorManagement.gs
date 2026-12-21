/**
 * VendorManagement.gs : database vendor (MASTER_VENDOR) dan evaluasi vendor (GA_VENDOR).
 * Riwayat transaksi & pekerjaan diambil dari procurement, maintenance, dan biaya yang memakai vendor tersebut.
 */
var VendorManagement = (function () {
  function def() {
    return {
      label: 'Vendor', sheet: 'MASTER_VENDOR', idField: 'VENDOR_ID', prefix: 'MST-VND', perm: 'vendor', titleField: 'VENDOR_NAME',
      fields: [
        { name: 'VENDOR_NAME', label: 'Nama Vendor', type: 'text', required: true, max: 150 },
        { name: 'PIC_NAME', label: 'Nama PIC', type: 'text', required: true, max: 100 },
        { name: 'PHONE', label: 'Nomor Telepon', type: 'phone', required: true },
        { name: 'EMAIL', label: 'Email', type: 'email' },
        { name: 'ADDRESS', label: 'Alamat', type: 'textarea', max: 500 },
        { name: 'CATEGORY', label: 'Kategori Vendor', type: 'select', required: true, options: ['Kontraktor & Renovasi', 'Elektrikal', 'AC & Pendingin', 'Keamanan & CCTV', 'IT & Jaringan', 'ATK & Perlengkapan', 'Kebersihan', 'Transportasi & Ekspedisi', 'Furnitur', 'Lainnya'] },
        { name: 'PRODUCTS', label: 'Produk / Jasa', type: 'textarea', required: true, max: 1000 },
        { name: 'NPWP', label: 'NPWP', type: 'text', max: 30 },
        { name: 'BANK_ACCOUNT', label: 'Rekening Bank', type: 'text', max: 100 },
        { name: 'PARTNERSHIP_STATUS', label: 'Status Kerja Sama', type: 'select', required: true, options: ['Aktif', 'Tidak Aktif', 'Blacklist'] },
        { name: 'CONTRACT_END', label: 'Akhir Kontrak', type: 'date' },
        { name: 'LEGAL_DOCS', label: 'Dokumen Legal Vendor', type: 'file' },
        { name: 'NOTES', label: 'Catatan', type: 'textarea' }
      ],
      listColumns: ['VENDOR_ID', 'VENDOR_NAME', 'CATEGORY', 'PIC_NAME', 'PHONE', 'PARTNERSHIP_STATUS'],
      filters: ['CATEGORY', 'PARTNERSHIP_STATUS'],
      actions: ['vendor.evaluate'],
      detail: function (ctx, rec) { return detailData(rec.VENDOR_ID); }
    };
  }

  function detailData(id) {
    var evals = Db.rows('GA_VENDOR').filter(function (r) { return r.VENDOR_ID === id; })
      .sort(function (a, b) { return String(b.EVALUATION_DATE).localeCompare(String(a.EVALUATION_DATE)); });
    function pick(sheet, fields) {
      return Db.rows(sheet).filter(function (r) { return r.VENDOR_ID === id && !Util.bool(r.IS_ARCHIVED); })
        .map(function (r) { var o = {}; fields.forEach(function (f) { o[f] = r[f]; }); return o; });
    }
    var avg = evals.length ? evals.reduce(function (a, e) { return a + Util.num(e.TOTAL_SCORE); }, 0) / evals.length : null;
    return {
      evaluations: evals,
      averageScore: avg === null ? null : Math.round(avg * 100) / 100,
      procurements: pick('GA_PROCUREMENT', ['PROCUREMENT_ID', 'REQUEST_DATE', 'ITEM_NAME', 'TOTAL_AMOUNT', 'STATUS']),
      maintenance: pick('GA_MAINTENANCE', ['TICKET_ID', 'REPORT_DATE', 'DAMAGE_CATEGORY', 'ACTUAL_COST', 'STATUS']),
      expenses: pick('GA_EXPENSE', ['EXPENSE_ID', 'TRANSACTION_DATE', 'DESCRIPTION', 'AMOUNT', 'PAYMENT_STATUS'])
    };
  }

  function detail(ctx, p) {
    Permissions.require(ctx, 'vendor.view');
    var v = ModuleEngine.find(ModuleEngine.def('VENDOR'), p.id);
    var out = detailData(v.VENDOR_ID);
    out.vendor = v;
    return out;
  }

  function evaluate(ctx, p) {
    Permissions.require(ctx, 'vendor.update');
    var v = ModuleEngine.find(ModuleEngine.def('VENDOR'), p.id);
    var scores = ['quality', 'timeliness', 'price', 'service'].map(function (k) {
      var n = Util.num(p[k]);
      if (!(n >= 1 && n <= 5) || Math.round(n) !== n) throw new AppError('Setiap nilai evaluasi harus 1 sampai 5.', 'VALIDATION');
      return n;
    });
    var date = Util.str(p.date) || Util.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError('Tanggal evaluasi tidak valid.', 'VALIDATION');
    var rec = Db.withLock(function () {
      var r = {
        EVALUATION_ID: Db.nextId('GA_VENDOR', 'EVALUATION_ID', 'GA-VEV'), VENDOR_ID: v.VENDOR_ID, EVALUATION_DATE: date,
        REF_MODULE: Util.str(p.refModule).slice(0, 30), REF_ID: Util.str(p.refId).slice(0, 40),
        QUALITY_SCORE: scores[0], TIMELINESS_SCORE: scores[1], PRICE_SCORE: scores[2], SERVICE_SCORE: scores[3],
        TOTAL_SCORE: (scores[0] + scores[1] + scores[2] + scores[3]) / 4, NOTE: Util.str(p.note).slice(0, 1000),
        CREATED_AT: Util.now(), CREATED_BY: ctx.user.USER_ID, CREATED_BY_NAME: ctx.user.FULL_NAME || ctx.user.USERNAME
      };
      Db.insert('GA_VENDOR', r);
      return r;
    });
    AuditLog.write(ctx, 'VENDOR_EVALUATION', 'vendor', v.VENDOR_ID, rec);
    return rec;
  }

  return { def: def, detail: detail, evaluate: evaluate };
})();
