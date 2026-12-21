/**
 * AssetManagement.gs : aset & inventaris, mutasi, penghapusan, serta riwayat perawatan.
 * Lokasi & penanggung jawab aset hanya dapat diubah melalui MUTASI agar riwayatnya tercatat.
 */
var AssetManagement = (function () {
  var STATUSES = ['Aktif', 'Digunakan', 'Dalam perbaikan', 'Rusak', 'Hilang', 'Dihapuskan'];
  var MUTATION_TYPES = ['Mutasi Lokasi', 'Ganti Penanggung Jawab', 'Perubahan Status', 'Penghapusan'];

  function def() {
    return {
      label: 'Aset', sheet: 'GA_ASSET', idField: 'ASSET_ID', prefix: 'GA-AST', perm: 'asset', titleField: 'ASSET_NAME', dateField: 'PURCHASE_DATE',
      fields: [
        { name: 'ASSET_NAME', label: 'Nama Aset', type: 'text', required: true, max: 150 },
        { name: 'CATEGORY', label: 'Kategori Aset', type: 'select', source: 'assetCategory', required: true },
        { name: 'BRAND', label: 'Merek', type: 'text', max: 100 },
        { name: 'SPECIFICATION', label: 'Spesifikasi', type: 'textarea' },
        { name: 'SERIAL_NUMBER', label: 'Nomor Seri', type: 'text', max: 100 },
        { name: 'PURCHASE_DATE', label: 'Tanggal Pembelian', type: 'date', required: true },
        { name: 'PURCHASE_PRICE', label: 'Harga Pembelian', type: 'currency', required: true, min: 0 },
        { name: 'OUTLET_ID', label: 'Lokasi Aset', type: 'select', source: 'outlet', required: true, lockOnUpdate: true, help: 'Perubahan lokasi dilakukan melalui menu Mutasi.' },
        { name: 'PIC_NAME', label: 'Penanggung Jawab', type: 'text', required: true, max: 100, lockOnUpdate: true, help: 'Perubahan penanggung jawab dilakukan melalui menu Mutasi.' },
        { name: 'CONDITION', label: 'Kondisi', type: 'select', required: true, options: ['Baik', 'Cukup', 'Rusak Ringan', 'Rusak Berat'] },
        { name: 'STATUS', label: 'Status Aset', type: 'select', required: true, options: STATUSES.slice(0, 5) },
        { name: 'PHOTO', label: 'Foto Aset', type: 'image' },
        { name: 'DOCUMENTS', label: 'Dokumen Pendukung', type: 'file' },
        { name: 'NOTES', label: 'Catatan', type: 'textarea' },
        { name: 'DISPOSAL_DATE', label: 'Tanggal Penghapusan', type: 'date', form: false },
        { name: 'DISPOSAL_REASON', label: 'Alasan Penghapusan', type: 'textarea', form: false }
      ],
      listColumns: ['ASSET_ID', 'ASSET_NAME', 'CATEGORY', 'OUTLET_ID', 'PIC_NAME', 'CONDITION', 'STATUS', 'PURCHASE_PRICE'],
      filters: ['OUTLET_ID', 'CATEGORY', 'CONDITION', 'STATUS'],
      actions: ['asset.mutate'],
      canEdit: function (ctx, old) { if (old.STATUS === 'Dihapuskan') throw new AppError('Aset yang sudah dihapuskan tidak dapat diubah.', 'VALIDATION'); },
      beforeSave: function (ctx, rec, old) {
        if (rec.STATUS === 'Dihapuskan' && (!old || old.STATUS !== 'Dihapuskan')) throw new AppError('Penghapusan aset dilakukan melalui menu Mutasi > Penghapusan.', 'VALIDATION');
      },
      listSummary: function (rows) { return { totalValue: Util.sum(rows.filter(function (r) { return r.STATUS !== 'Dihapuskan'; }), 'PURCHASE_PRICE') }; },
      detail: function (ctx, rec) { return history(ctx, { id: rec.ASSET_ID }); }
    };
  }

  function mutate(ctx, p) {
    Permissions.require(ctx, 'asset.update');
    var type = Util.str(p.type), reason = Util.str(p.reason), date = Util.str(p.date) || Util.today();
    if (MUTATION_TYPES.indexOf(type) === -1) throw new AppError('Jenis mutasi tidak valid.', 'VALIDATION');
    if (!reason) throw new AppError('Alasan/keterangan mutasi wajib diisi.', 'VALIDATION');
    if (reason.length > 1000) throw new AppError('Alasan maksimal 1000 karakter.', 'VALIDATION');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError('Tanggal mutasi tidak valid.', 'VALIDATION');
    var lookups = Lookups.raw();
    if (p.files && p.files.DOCUMENTS) Documents.validate({ name: 'DOCUMENTS', label: 'Dokumen Mutasi', type: 'file' }, p.files.DOCUMENTS);

    var res = Db.withLock(function () {
      var a = ModuleEngine.find(ModuleEngine.def('ASSET'), p.id);
      if (Util.bool(a.IS_ARCHIVED)) throw new AppError('Aset diarsipkan.', 'VALIDATION');
      if (a.STATUS === 'Dihapuskan') throw new AppError('Aset sudah dihapuskan.', 'VALIDATION');
      var m = {
        MUTATION_ID: Db.nextId('GA_ASSET_MUTATION', 'MUTATION_ID', 'GA-MUT'), ASSET_ID: a.ASSET_ID, MUTATION_TYPE: type, MUTATION_DATE: date,
        FROM_OUTLET: a.OUTLET_ID, TO_OUTLET: a.OUTLET_ID, FROM_PIC: a.PIC_NAME, TO_PIC: a.PIC_NAME, FROM_STATUS: a.STATUS, TO_STATUS: a.STATUS,
        REASON: reason, CREATED_AT: Util.now(), CREATED_BY: ctx.user.USER_ID, CREATED_BY_NAME: ctx.user.FULL_NAME || ctx.user.USERNAME
      };
      var ch = { UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID };
      if (type === 'Mutasi Lokasi') {
        var to = Util.str(p.toOutlet);
        if (!lookups.outlet.some(function (o) { return o.id === to; })) throw new AppError('Lokasi tujuan tidak valid.', 'VALIDATION');
        if (to === a.OUTLET_ID) throw new AppError('Lokasi tujuan sama dengan lokasi saat ini.', 'VALIDATION');
        m.TO_OUTLET = to; ch.OUTLET_ID = to;
        if (Util.str(p.toPic)) { m.TO_PIC = Util.str(p.toPic).slice(0, 100); ch.PIC_NAME = m.TO_PIC; }
      } else if (type === 'Ganti Penanggung Jawab') {
        var pic = Util.str(p.toPic).slice(0, 100);
        if (!pic) throw new AppError('Penanggung jawab baru wajib diisi.', 'VALIDATION');
        m.TO_PIC = pic; ch.PIC_NAME = pic;
      } else if (type === 'Perubahan Status') {
        var st = Util.str(p.toStatus);
        if (STATUSES.slice(0, 5).indexOf(st) === -1) throw new AppError('Status tujuan tidak valid.', 'VALIDATION');
        m.TO_STATUS = st; ch.STATUS = st;
      } else if (type === 'Penghapusan') {
        m.TO_STATUS = 'Dihapuskan'; ch.STATUS = 'Dihapuskan'; ch.DISPOSAL_DATE = date; ch.DISPOSAL_REASON = reason;
      }
      Db.insert('GA_ASSET_MUTATION', m);
      Db.updateById('GA_ASSET', 'ASSET_ID', a.ASSET_ID, ch);
      return m;
    });
    if (p.files && p.files.DOCUMENTS && p.files.DOCUMENTS.length) {
      var ids = Documents.saveFor(ctx, 'ASSET_MUTATION', 'asset', res.MUTATION_ID, 'Dokumen Mutasi', p.files.DOCUMENTS);
      Db.withLock(function () { Db.updateById('GA_ASSET_MUTATION', 'MUTATION_ID', res.MUTATION_ID, { DOCUMENTS: ids.join(',') }); });
    }
    AuditLog.write(ctx, type === 'Penghapusan' ? 'ASSET_DISPOSAL' : 'ASSET_MUTATION', 'asset', res.ASSET_ID, res);
    return res;
  }

  function history(ctx, p) {
    Permissions.require(ctx, 'asset.view');
    var id = Util.str(p.id);
    var mutations = Db.rows('GA_ASSET_MUTATION').filter(function (r) { return r.ASSET_ID === id; })
      .sort(function (a, b) { return String(b.CREATED_AT).localeCompare(String(a.CREATED_AT)); });
    var maintenance = Db.rows('GA_MAINTENANCE').filter(function (r) { return r.ASSET_ID === id && !Util.bool(r.IS_ARCHIVED); })
      .map(function (r) { return { TICKET_ID: r.TICKET_ID, REPORT_DATE: r.REPORT_DATE, DAMAGE_CATEGORY: r.DAMAGE_CATEGORY, STATUS: r.STATUS, ACTUAL_COST: r.ACTUAL_COST, DESCRIPTION: r.DESCRIPTION }; });
    return {
      mutations: mutations.filter(function (m) { return m.MUTATION_TYPE !== 'Penghapusan'; }),
      disposals: mutations.filter(function (m) { return m.MUTATION_TYPE === 'Penghapusan'; }),
      maintenance: maintenance
    };
  }

  return { def: def, mutate: mutate, history: history, MUTATION_TYPES: MUTATION_TYPES };
})();
