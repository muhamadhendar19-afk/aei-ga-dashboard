/**
 * MasterData.gs : definisi master data (outlet, kategori, approval matrix).
 */
var MasterData = (function () {
  function categoryDef(label, sheet, prefix) {
    return {
      label: label, sheet: sheet, idField: 'CATEGORY_ID', prefix: prefix, perm: 'master', group: 'master', titleField: 'CATEGORY_NAME',
      fields: [
        { name: 'CATEGORY_CODE', label: 'Kode', type: 'text', max: 20 },
        { name: 'CATEGORY_NAME', label: 'Nama Kategori', type: 'text', required: true, max: 100 },
        { name: 'DESCRIPTION', label: 'Keterangan', type: 'textarea', max: 500 }
      ],
      listColumns: ['CATEGORY_ID', 'CATEGORY_CODE', 'CATEGORY_NAME', 'DESCRIPTION'],
      beforeSave: function (ctx, rec, old) { uniqueName(sheet, 'CATEGORY_ID', 'CATEGORY_NAME', rec, label); }
    };
  }

  function uniqueName(sheet, idField, field, rec, label) {
    var name = Util.str(rec[field]).toLowerCase();
    var dup = Db.rows(sheet).some(function (r) {
      return r[idField] !== rec[idField] && !Util.bool(r.IS_ARCHIVED) && Util.str(r[field]).toLowerCase() === name;
    });
    if (dup) throw new AppError(label + ' "' + rec[field] + '" sudah terdaftar.', 'VALIDATION');
  }

  function outletDef() {
    return {
      label: 'Outlet / Lokasi', sheet: 'MASTER_OUTLET', idField: 'OUTLET_ID', prefix: 'MST-OTL', perm: 'master', group: 'master', titleField: 'OUTLET_NAME',
      fields: [
        { name: 'OUTLET_CODE', label: 'Kode Outlet', type: 'text', required: true, max: 20 },
        { name: 'OUTLET_NAME', label: 'Nama Outlet / Lokasi', type: 'text', required: true, max: 120 },
        { name: 'OUTLET_TYPE', label: 'Tipe', type: 'select', required: true, options: ['Head Office', 'Cabang'] },
        { name: 'CITY', label: 'Kota', type: 'text', max: 80 },
        { name: 'ADDRESS', label: 'Alamat', type: 'textarea', max: 500 },
        { name: 'PIC_NAME', label: 'PIC Outlet', type: 'text', max: 100 },
        { name: 'PHONE', label: 'Telepon', type: 'phone' },
        { name: 'STATUS', label: 'Status', type: 'select', required: true, options: ['Aktif', 'Tidak Aktif'] }
      ],
      listColumns: ['OUTLET_CODE', 'OUTLET_NAME', 'OUTLET_TYPE', 'CITY', 'PIC_NAME', 'STATUS'],
      filters: ['OUTLET_TYPE', 'STATUS'],
      beforeSave: function (ctx, rec) { uniqueName('MASTER_OUTLET', 'OUTLET_ID', 'OUTLET_CODE', rec, 'Kode outlet'); }
    };
  }

  function approvalMatrixDef() {
    return {
      label: 'Approval Matrix', sheet: 'MASTER_APPROVAL_MATRIX', idField: 'RULE_ID', prefix: 'MST-APM', perm: 'master', group: 'master', titleField: 'DESCRIPTION',
      fields: [
        { name: 'MODULE', label: 'Modul', type: 'select', required: true, options: ['BUDGET', 'PROCUREMENT', 'MAINTENANCE'] },
        { name: 'CATEGORY', label: 'Kategori (ID/nama, * = semua)', type: 'text', required: true, max: 100, help: 'Isi * untuk semua kategori, atau ID/nama kategori tertentu.' },
        { name: 'MIN_AMOUNT', label: 'Nominal Minimum', type: 'currency', required: true, min: 0 },
        { name: 'MAX_AMOUNT', label: 'Nominal Maksimum (kosong = tak terbatas)', type: 'currency', min: 0 },
        { name: 'STEPS', label: 'Urutan Approver', type: 'text', required: true, max: 100, help: 'Pisahkan dengan ">" dari FINANCE, HR, COO, GA. Contoh: FINANCE>HR>COO. Isi NONE bila tidak perlu persetujuan.' },
        { name: 'PRIORITY', label: 'Prioritas (angka kecil diperiksa lebih dulu)', type: 'number', required: true, min: 1 },
        { name: 'ACTIVE', label: 'Aktif', type: 'select', required: true, options: ['Ya', 'Tidak'] },
        { name: 'DESCRIPTION', label: 'Keterangan', type: 'textarea', max: 500 }
      ],
      listColumns: ['RULE_ID', 'MODULE', 'CATEGORY', 'MIN_AMOUNT', 'MAX_AMOUNT', 'STEPS', 'PRIORITY', 'ACTIVE'],
      filters: ['MODULE', 'ACTIVE'],
      beforeSave: function (ctx, rec) {
        var steps = Util.str(rec.STEPS).toUpperCase().replace(/\s+/g, '');
        if (steps !== 'NONE') {
          var parts = steps.split('>');
          var valid = ['FINANCE', 'HR', 'COO', 'GA'];
          parts.forEach(function (s) { if (valid.indexOf(s) === -1) throw new AppError('Tahap approver "' + s + '" tidak dikenal. Gunakan FINANCE, HR, COO, atau GA.', 'VALIDATION'); });
          if (parts.length !== parts.filter(function (v, i) { return parts.indexOf(v) === i; }).length) throw new AppError('Tahap approver tidak boleh berulang.', 'VALIDATION');
        }
        rec.STEPS = steps;
        if (rec.MAX_AMOUNT !== '' && Util.num(rec.MAX_AMOUNT) < Util.num(rec.MIN_AMOUNT)) throw new AppError('Nominal maksimum harus lebih besar dari minimum.', 'VALIDATION');
      }
    };
  }

  return {
    outletDef: outletDef,
    assetCategoryDef: function () { return categoryDef('Kategori Aset', 'MASTER_ASSET_CATEGORY', 'MST-ACT'); },
    budgetCategoryDef: function () { return categoryDef('Kategori Anggaran', 'MASTER_BUDGET_CATEGORY', 'MST-BCT'); },
    expenseCategoryDef: function () { return categoryDef('Kategori Biaya', 'MASTER_EXPENSE_CATEGORY', 'MST-ECT'); },
    approvalMatrixDef: approvalMatrixDef
  };
})();
