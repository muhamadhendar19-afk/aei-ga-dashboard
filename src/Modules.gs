/**
 * Modules.gs : mesin modul generik (CRUD, validasi, arsip, transisi status) untuk seluruh modul GA.
 * Setiap modul mendefinisikan skemanya sendiri (lihat AssetManagement.gs, Maintenance.gs, dll.).
 * Semua validasi tipe, wajib isi, pilihan, panjang teks, dan hak akses dilakukan DI SERVER.
 *
 * Tipe field: text, textarea, number, currency, date, select, file, image, quotes, email, phone
 */
var ModuleEngine = (function () {
  var _defs = null;

  function defs() {
    if (_defs) return _defs;
    _defs = {
      OUTLET: MasterData.outletDef(),
      ASSET_CATEGORY: MasterData.assetCategoryDef(),
      BUDGET_CATEGORY: MasterData.budgetCategoryDef(),
      EXPENSE_CATEGORY: MasterData.expenseCategoryDef(),
      APPROVAL_MATRIX: MasterData.approvalMatrixDef(),
      DATA_SOURCE: DataSource.def(),
      VENDOR: VendorManagement.def(),
      REQUEST: GaRequest.def(),
      ASSET: AssetManagement.def(),
      MAINTENANCE: Maintenance.def(),
      PROCUREMENT: Procurement.def(),
      BUDGET: BudgetManagement.def(),
      EXPENSE: ExpenseTracking.def()
    };
    Object.keys(_defs).forEach(function (k) { _defs[k].key = k; });
    return _defs;
  }

  function def(key) {
    var d = defs()[String(key || '')];
    if (!d) throw new AppError('Modul tidak dikenal.', 'BAD_MODULE');
    return d;
  }

  function headersFor(d) {
    var h = [d.idField];
    d.fields.forEach(function (f) { if (h.indexOf(f.name) === -1) h.push(f.name); });
    if (d.approval) APPROVAL_COLUMNS.forEach(function (c) { if (h.indexOf(c) === -1) h.push(c); });
    SYSTEM_COLUMNS.forEach(function (c) { if (h.indexOf(c) === -1) h.push(c); });
    return h;
  }

  /** Skema yang aman dikirim ke browser (tanpa hook server). */
  function schemas(ctx) {
    var out = {};
    var all = defs();
    Object.keys(all).forEach(function (k) {
      var d = all[k];
      if (!Permissions.has(ctx, d.perm + '.view')) return;
      out[k] = {
        key: k, label: d.label, perm: d.perm, idField: d.idField, titleField: d.titleField, dateField: d.dateField || 'CREATED_AT',
        fields: d.fields.map(function (f) {
          var c = {};
          for (var x in f) if (typeof f[x] !== 'function') c[x] = f[x];
          return c;
        }),
        statusField: d.statusField || '', transitions: d.transitions || {}, editableStatuses: d.editableStatuses || null,
        approval: d.approval ? { amountField: d.approval.amountField, submitStatuses: d.approval.submitStatuses } : null,
        listColumns: d.listColumns, filters: d.filters || [], group: d.group || '', actions: d.actions || []
      };
    });
    return out;
  }

  function canView(ctx, d) { Permissions.require(ctx, d.perm + '.view'); }

  /** Validasi & normalisasi input form berdasarkan definisi field. */
  function validate(d, data, old) {
    var clean = {}, errors = [];
    var lookups = null;
    d.fields.forEach(function (f) {
      if (f.form === false || f.type === 'file' || f.type === 'image') return;
      if (old && f.lockOnUpdate) return;
      var raw = data[f.name];
      var v;
      switch (f.type) {
        case 'number': case 'currency':
          if (raw === '' || raw === null || raw === undefined) { v = ''; break; }
          v = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^0-9.\-]/g, ''));
          if (!isFinite(v)) { errors.push(f.label + ' harus berupa angka.'); v = ''; break; }
          if (f.min !== undefined && v < f.min) errors.push(f.label + ' minimal ' + f.min + '.');
          if (f.maxValue !== undefined && v > f.maxValue) errors.push(f.label + ' maksimal ' + f.maxValue + '.');
          break;
        case 'date':
          v = Util.str(raw);
          if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors.push(f.label + ' harus berformat tanggal yang valid.');
          break;
        case 'select':
          v = Util.str(raw);
          if (v) {
            if (f.options && f.options.indexOf(v) === -1) errors.push(f.label + ' tidak valid.');
            if (f.source) {
              lookups = lookups || Lookups.raw();
              var list = lookups[f.source] || [];
              var ok = list.some(function (o) { return o.id === v; }) || (old && String(old[f.name]) === v);
              if (!ok) errors.push(f.label + ' tidak ditemukan atau sudah tidak aktif.');
            }
          }
          break;
        case 'quotes':
          var arr = [];
          try { arr = Array.isArray(raw) ? raw : (raw ? JSON.parse(raw) : []); } catch (e) { errors.push(f.label + ' tidak valid.'); }
          v = JSON.stringify(arr.slice(0, 10).map(function (q) {
            return { vendor: Util.str(q.vendor).slice(0, 120), price: Util.num(q.price), note: Util.str(q.note).slice(0, 300) };
          }).filter(function (q) { return q.vendor; }));
          if (v === '[]') v = '';
          break;
        case 'email':
          v = Util.str(raw);
          if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errors.push(f.label + ' tidak valid.');
          break;
        case 'phone':
          v = Util.str(raw);
          if (v && !/^[0-9+\-() ]{6,20}$/.test(v)) errors.push(f.label + ' tidak valid.');
          break;
        default:
          v = Util.str(raw);
      }
      if (typeof v === 'string') {
        var max = f.max || (f.type === 'textarea' ? 2000 : 200);
        if (v.length > max) errors.push(f.label + ' maksimal ' + max + ' karakter.');
      }
      if (f.required && (v === '' || v === null || v === undefined)) errors.push(f.label + ' wajib diisi.');
      clean[f.name] = v;
    });
    if (errors.length) throw new AppError(errors.join(' '), 'VALIDATION');
    return clean;
  }

  function stamp(ctx, rec, isNew) {
    var now = Util.now();
    if (isNew) {
      rec.CREATED_AT = now; rec.CREATED_BY = ctx.user.USER_ID; rec.CREATED_BY_NAME = ctx.user.FULL_NAME || ctx.user.USERNAME;
      rec.IS_ARCHIVED = false;
    }
    rec.UPDATED_AT = now; rec.UPDATED_BY = ctx.user.USER_ID;
    return rec;
  }

  function diff(oldRec, newRec) {
    var out = {};
    Object.keys(newRec).forEach(function (k) {
      if (/^(UPDATED_|_)/.test(k)) return;
      if (String(oldRec[k] === undefined ? '' : oldRec[k]) !== String(newRec[k] === undefined ? '' : newRec[k])) {
        out[k] = { from: oldRec[k], to: newRec[k] };
      }
    });
    return out;
  }

  function fileFields(d) { return d.fields.filter(function (f) { return f.type === 'file' || f.type === 'image'; }); }

  function requireFiles(d, files, rec) {
    fileFields(d).forEach(function (f) {
      if (files && files[f.name]) Documents.validate(f, files[f.name]);
      if (!f.required) return;
      var has = (files && files[f.name] && files[f.name].length) || (rec && Util.str(rec[f.name]));
      if (!has) throw new AppError(f.label + ' wajib diunggah.', 'VALIDATION');
    });
  }

  /** Menyimpan file upload lalu mengisi kolom file dengan daftar DOC_ID. */
  function attachFiles(ctx, d, id, files, removeDocs) {
    var ff = fileFields(d);
    if (!ff.length) return null;
    var changes = {}, changed = false;
    var rec = Db.findBy(d.sheet, d.idField, id);
    ff.forEach(function (f) {
      var current = Util.str(rec[f.name]).split(',').filter(String);
      if (removeDocs && removeDocs.length) {
        var before = current.length;
        current = current.filter(function (docId) { return removeDocs.indexOf(docId) === -1; });
        if (current.length !== before) changed = true;
      }
      var list = files && files[f.name];
      if (list && list.length) {
        var ids = Documents.saveFiles(ctx, d, id, f, list);
        current = current.concat(ids);
        changed = true;
      }
      changes[f.name] = current.join(',');
    });
    if (!changed) return null;
    if (removeDocs && removeDocs.length) Documents.archiveDocs(ctx, d, id, removeDocs);
    return Db.withLock(function () { return Db.updateById(d.sheet, d.idField, id, changes); });
  }

  function list(ctx, p) {
    var d = def(p.module);
    canView(ctx, d);
    var rows = Db.rows(d.sheet);
    var includeArchived = p.includeArchived && Permissions.has(ctx, d.perm + '.archive');
    var q = Util.str(p.search).toLowerCase();
    var filters = p.filters || {};
    var dateField = d.dateField || 'CREATED_AT';
    var from = Util.str(p.dateFrom), to = Util.str(p.dateTo);
    var searchFields = [d.idField].concat(d.fields.filter(function (f) { return f.search !== false && ['text', 'textarea', 'select', 'email', 'phone'].indexOf(f.type) > -1; }).map(function (f) { return f.name; }));

    var out = rows.filter(function (r) {
      var archived = Util.bool(r.IS_ARCHIVED);
      if (p.onlyArchived) { if (!archived) return false; }
      else if (archived && !includeArchived) return false;
      for (var k in filters) {
        if (!filters[k]) continue;
        if (!/^[A-Z_]+$/.test(k)) continue;
        if (String(r[k]) !== String(filters[k])) return false;
      }
      var dv = String(r[dateField] || '').slice(0, 10);
      if (from && dv < from) return false;
      if (to && dv > to) return false;
      if (d.rowFilter && !d.rowFilter(ctx, r, p)) return false;
      if (!q) return true;
      return searchFields.some(function (f) { return String(r[f] || '').toLowerCase().indexOf(q) > -1; });
    });
    var sortField = /^[A-Z_]+$/.test(String(p.sortField || '')) ? p.sortField : 'CREATED_AT';
    var dir = p.sortDir === 'asc' ? 1 : -1;
    out.sort(function (a, b) {
      var x = a[sortField], y = b[sortField];
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
      return String(x || '').localeCompare(String(y || '')) * dir;
    });
    var size = Math.min(Math.max(Util.num(p.pageSize) || 25, 1), p.all ? 5000 : 200);
    var page = Math.max(Util.num(p.page) || 1, 1);
    var summary = d.listSummary ? d.listSummary(out) : null;
    return { total: out.length, page: page, pageSize: size, rows: out.slice((page - 1) * size, page * size), summary: summary };
  }

  function find(d, id) {
    var r = Db.findBy(d.sheet, d.idField, Util.str(id));
    if (!r) throw new AppError(d.label + ' dengan ID ' + id + ' tidak ditemukan.', 'NOT_FOUND');
    return r;
  }

  function get(ctx, p) {
    var d = def(p.module);
    canView(ctx, d);
    var rec = find(d, p.id);
    var res = { record: rec, documents: Documents.listFor(d, rec), approvals: d.approval ? Approval.historyFor(d.key, rec[d.idField]) : [] };
    res.audit = Db.rows('AUDIT_LOG').filter(function (r) { return r.REF_ID === rec[d.idField]; })
      .sort(function (a, b) { return String(b.TIMESTAMP).localeCompare(String(a.TIMESTAMP)); }).slice(0, 100)
      .map(function (r) { return { TIMESTAMP: r.TIMESTAMP, USERNAME: r.USERNAME, ROLE: r.ROLE, ACTION: r.ACTION, DETAIL: r.DETAIL }; });
    if (d.detail) res.extra = d.detail(ctx, rec);
    return res;
  }

  function create(ctx, p) {
    var d = def(p.module);
    Permissions.require(ctx, d.perm + '.create');
    var data = p.data || {};
    var clean = validate(d, data, null);
    requireFiles(d, p.files, null);
    var rec = Db.withLock(function () {
      var r = clean;
      r[d.idField] = Db.nextId(d.sheet, d.idField, d.prefix);
      if (d.statusField && d.initialStatus) r[d.statusField] = d.initialStatus;
      stamp(ctx, r, true);
      if (d.beforeSave) d.beforeSave(ctx, r, null);
      Db.insert(d.sheet, r);
      return r;
    });
    var id = rec[d.idField];
    var withFiles = attachFiles(ctx, d, id, p.files, null);
    if (withFiles) rec = withFiles;
    AuditLog.write(ctx, 'CREATE', d.perm, id, d.label + ' dibuat');
    if (d.afterSave) d.afterSave(ctx, rec, null);
    return rec;
  }

  function update(ctx, p) {
    var d = def(p.module);
    Permissions.require(ctx, d.perm + '.update');
    var id = Util.str(p.id);
    var changes = {};
    fileFields(d).forEach(function (f) { if (p.files && p.files[f.name]) Documents.validate(f, p.files[f.name]); });
    var result = Db.withLock(function () {
      var old = find(d, id);
      if (Util.bool(old.IS_ARCHIVED)) throw new AppError('Data yang diarsipkan tidak dapat diubah. Pulihkan terlebih dahulu.', 'VALIDATION');
      if (d.editableStatuses && d.statusField && d.editableStatuses.indexOf(old[d.statusField]) === -1) {
        throw new AppError(d.label + ' dengan status "' + old[d.statusField] + '" tidak dapat diubah.', 'VALIDATION');
      }
      if (d.canEdit) d.canEdit(ctx, old);
      changes = validate(d, p.data || {}, old);
      var merged = {};
      for (var k in old) merged[k] = old[k];
      for (var c in changes) merged[c] = changes[c];
      stamp(ctx, merged, false);
      if (d.beforeSave) d.beforeSave(ctx, merged, old);
      var toWrite = {};
      for (var m in merged) if (m.charAt(0) !== '_') toWrite[m] = merged[m];
      var saved = Db.updateById(d.sheet, d.idField, id, toWrite);
      return { old: old, rec: saved };
    });
    requireFiles(d, p.files, result.rec);
    var withFiles = attachFiles(ctx, d, id, p.files, p.removeDocs);
    var rec = withFiles || result.rec;
    AuditLog.write(ctx, 'UPDATE', d.perm, id, diff(result.old, rec));
    if (d.afterSave) d.afterSave(ctx, rec, result.old);
    return rec;
  }

  function archive(ctx, p) {
    var d = def(p.module);
    Permissions.require(ctx, d.perm + '.archive');
    var reason = Util.str(p.reason);
    if (!reason) throw new AppError('Alasan pengarsipan wajib diisi.', 'VALIDATION');
    var res = Db.withLock(function () {
      var old = find(d, p.id);
      if (Util.bool(old.IS_ARCHIVED)) throw new AppError('Data sudah diarsipkan.', 'VALIDATION');
      if (d.canArchive) d.canArchive(ctx, old);
      return { old: old, rec: Db.updateById(d.sheet, d.idField, old[d.idField], { IS_ARCHIVED: true, ARCHIVED_AT: Util.now(), ARCHIVED_BY: ctx.user.USER_ID, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID }) };
    });
    AuditLog.write(ctx, 'ARCHIVE', d.perm, res.rec[d.idField], 'Diarsipkan. Alasan: ' + reason);
    if (d.afterArchive) d.afterArchive(ctx, res.rec);
    return res.rec;
  }

  function restore(ctx, p) {
    var d = def(p.module);
    Permissions.require(ctx, d.perm + '.archive');
    var rec = Db.withLock(function () {
      var old = find(d, p.id);
      if (!Util.bool(old.IS_ARCHIVED)) throw new AppError('Data tidak dalam arsip.', 'VALIDATION');
      return Db.updateById(d.sheet, d.idField, old[d.idField], { IS_ARCHIVED: false, ARCHIVED_AT: '', ARCHIVED_BY: '', UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID });
    });
    AuditLog.write(ctx, 'RESTORE', d.perm, rec[d.idField], 'Dipulihkan dari arsip');
    if (d.afterArchive) d.afterArchive(ctx, rec);
    return rec;
  }

  /** Perubahan status manual sesuai tabel transisi modul (status approval dikendalikan Approval.gs). */
  function setStatus(ctx, p) {
    var d = def(p.module);
    Permissions.require(ctx, d.perm + '.update');
    if (!d.statusField || !d.transitions) throw new AppError('Modul ini tidak memiliki alur status.', 'VALIDATION');
    var to = Util.str(p.status), note = Util.str(p.note).slice(0, 1000);
    // Dokumen pendukung perubahan status (mis. bukti pembelian/pembayaran) disimpan lebih dulu.
    if (p.files) {
      var cur = find(d, p.id);
      if ((d.transitions[cur[d.statusField]] || []).indexOf(to) === -1) throw new AppError('Perubahan status dari "' + cur[d.statusField] + '" ke "' + to + '" tidak diizinkan.', 'VALIDATION');
      attachFiles(ctx, d, cur[d.idField], p.files, null);
    }
    var res = Db.withLock(function () {
      var old = find(d, p.id);
      if (Util.bool(old.IS_ARCHIVED)) throw new AppError('Data yang diarsipkan tidak dapat diubah.', 'VALIDATION');
      var from = old[d.statusField];
      var allowed = d.transitions[from] || [];
      if (allowed.indexOf(to) === -1) throw new AppError('Perubahan status dari "' + from + '" ke "' + to + '" tidak diizinkan.', 'VALIDATION');
      var changes = {};
      changes[d.statusField] = to;
      if (d.beforeStatus) d.beforeStatus(ctx, old, to, changes, p);
      changes.UPDATED_AT = Util.now(); changes.UPDATED_BY = ctx.user.USER_ID;
      return { old: old, rec: Db.updateById(d.sheet, d.idField, old[d.idField], changes) };
    });
    AuditLog.write(ctx, 'STATUS_CHANGE', d.perm, res.rec[d.idField], { from: res.old[d.statusField], to: to, note: note });
    if (d.afterStatus) d.afterStatus(ctx, res.rec, res.old[d.statusField], to);
    return res.rec;
  }

  return {
    defs: defs, def: def, headersFor: headersFor, schemas: schemas, validate: validate, list: list, get: get,
    create: create, update: update, archive: archive, restore: restore, setStatus: setStatus, find: find,
    attachFiles: attachFiles, stamp: stamp
  };
})();

/** Lookup untuk dropdown (data master aktif). */
var Lookups = (function () {
  function active(r) { return !Util.bool(r.IS_ARCHIVED); }
  function raw() {
    var out = {};
    out.outlet = Db.rows('MASTER_OUTLET').filter(function (r) { return active(r) && r.STATUS !== 'Tidak Aktif'; })
      .map(function (r) { return { id: r.OUTLET_ID, label: (r.OUTLET_CODE ? r.OUTLET_CODE + ' - ' : '') + r.OUTLET_NAME, type: r.OUTLET_TYPE }; });
    out.vendor = Db.rows('MASTER_VENDOR').filter(function (r) { return active(r) && r.PARTNERSHIP_STATUS !== 'Blacklist'; })
      .map(function (r) { return { id: r.VENDOR_ID, label: r.VENDOR_NAME, category: r.CATEGORY }; });
    out.assetCategory = Db.rows('MASTER_ASSET_CATEGORY').filter(active).map(function (r) { return { id: r.CATEGORY_ID, label: r.CATEGORY_NAME }; });
    out.budgetCategory = Db.rows('MASTER_BUDGET_CATEGORY').filter(active).map(function (r) { return { id: r.CATEGORY_ID, label: r.CATEGORY_NAME }; });
    out.expenseCategory = Db.rows('MASTER_EXPENSE_CATEGORY').filter(active).map(function (r) { return { id: r.CATEGORY_ID, label: r.CATEGORY_NAME }; });
    out.asset = Db.rows('GA_ASSET').filter(function (r) { return active(r) && r.STATUS !== 'Dihapuskan'; })
      .map(function (r) { return { id: r.ASSET_ID, label: r.ASSET_ID + ' - ' + r.ASSET_NAME }; });
    out.budget = Db.rows('GA_BUDGET').filter(function (r) { return active(r) && r.STATUS === 'Approved'; })
      .map(function (r) { return { id: r.BUDGET_ID, label: r.BUDGET_ID + ' - ' + r.TITLE + ' (sisa ' + Util.num(r.REMAINING_AMOUNT) + ')', remaining: Util.num(r.REMAINING_AMOUNT) }; });
    return out;
  }
  /** Semua label (termasuk data arsip) untuk menampilkan nama di tabel. */
  function labels() {
    var map = {};
    function add(sheet, id, fn) { Db.rows(sheet).forEach(function (r) { map[r[id]] = fn(r); }); }
    add('MASTER_OUTLET', 'OUTLET_ID', function (r) { return (r.OUTLET_CODE ? r.OUTLET_CODE + ' - ' : '') + r.OUTLET_NAME; });
    add('MASTER_VENDOR', 'VENDOR_ID', function (r) { return r.VENDOR_NAME; });
    add('MASTER_DATA_SOURCE', 'SOURCE_ID', function (r) { return r.SOURCE_NAME; });
    add('MASTER_ASSET_CATEGORY', 'CATEGORY_ID', function (r) { return r.CATEGORY_NAME; });
    add('MASTER_BUDGET_CATEGORY', 'CATEGORY_ID', function (r) { return r.CATEGORY_NAME; });
    add('MASTER_EXPENSE_CATEGORY', 'CATEGORY_ID', function (r) { return r.CATEGORY_NAME; });
    add('GA_ASSET', 'ASSET_ID', function (r) { return r.ASSET_ID + ' - ' + r.ASSET_NAME; });
    add('GA_BUDGET', 'BUDGET_ID', function (r) { return r.BUDGET_ID + ' - ' + r.TITLE; });
    add('USERS', 'USER_ID', function (r) { return r.FULL_NAME || r.USERNAME; });
    return map;
  }
  function getAll(ctx) {
    var r = raw();
    if (!Permissions.has(ctx, 'asset.view')) r.asset = [];
    if (!Permissions.has(ctx, 'budget.view')) r.budget = [];
    r.labels = labels();
    return r;
  }
  return { raw: raw, labels: labels, getAll: getAll };
})();
