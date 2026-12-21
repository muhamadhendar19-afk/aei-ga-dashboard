/**
 * DataSource.gs : integrasi spreadsheet sumber (link-link spreadsheet di master database).
 *
 * - MASTER_DATA_SOURCE : daftar spreadsheet sumber (link, nama sheet, jenis data, kolom kunci).
 * - GA_SOURCE_DATA     : salinan data hasil sinkronisasi. Satu baris = satu baris di sumber,
 *                        diidentifikasi oleh SOURCE_ID + nilai kolom kunci (bukan nomor baris).
 * - Spreadsheet sumber hanya DIBACA, tidak pernah diubah.
 * - Setiap sinkronisasi dicatat di SYNC_LOG; status terakhir disimpan di MASTER_DATA_SOURCE.
 *
 * Spreadsheet sumber dibuka dengan akun yang men-deploy Web App (Execute as: Me),
 * sehingga akun tersebut wajib memiliki akses minimal Viewer ke setiap spreadsheet sumber.
 */
var DataSource = (function () {
  var DATA_SHEET = 'GA_SOURCE_DATA';
  var DATA_COLUMNS = ['RECORD_ID', 'SOURCE_ID', 'SOURCE_KEY', 'DATASET', 'OUTLET_ID', 'DATA_JSON', 'ROW_HASH',
    'FIRST_SYNC_AT', 'LAST_SYNC_AT', 'LAST_CHANGED_AT', 'IS_DELETED_AT_SOURCE'];
  var DATASETS = ['Aset', 'Maintenance', 'Pengadaan', 'Anggaran', 'Biaya', 'Vendor', 'Permintaan GA', 'Outlet', 'Lainnya'];
  var MAX_CELL = 49000;          // batas aman isi satu sel Google Sheets (50.000 karakter)
  var SYNC_TIME_BUDGET_MS = 270000; // berhenti memulai sumber baru setelah 4,5 menit (batas eksekusi 6 menit)

  /* ------------------------------------------------------------------ */
  /* Definisi modul (dikelola oleh ModuleEngine: CRUD, validasi, arsip)  */
  /* ------------------------------------------------------------------ */
  function def() {
    return {
      label: 'Sumber Data Spreadsheet', sheet: 'MASTER_DATA_SOURCE', idField: 'SOURCE_ID', prefix: 'MST-SRC',
      perm: 'source', group: 'source', titleField: 'SOURCE_NAME',
      fields: [
        { name: 'SOURCE_NAME', label: 'Nama Sumber', type: 'text', required: true, max: 120, help: 'Contoh: Data Aset Cabang Bandung' },
        { name: 'SPREADSHEET_URL', label: 'Link Spreadsheet', type: 'text', required: true, max: 500, help: 'Tempel link Google Sheets (https://docs.google.com/spreadsheets/d/...). Akun pemilik script harus punya akses minimal Viewer.' },
        { name: 'SHEET_NAME', label: 'Nama Sheet (tab)', type: 'text', required: true, max: 100, help: 'Nama tab persis seperti di spreadsheet sumber, mis. "Sheet1" atau "Data Aset".' },
        { name: 'DATASET', label: 'Jenis Data', type: 'select', required: true, options: DATASETS },
        { name: 'OUTLET_ID', label: 'Lokasi (opsional)', type: 'select', source: 'outlet', help: 'Isi bila seluruh isi sheet milik satu lokasi/cabang.' },
        { name: 'HEADER_ROW', label: 'Baris Header', type: 'number', required: true, min: 1, max: 50, help: 'Nomor baris yang berisi judul kolom (biasanya 1).' },
        { name: 'KEY_COLUMN', label: 'Kolom Kunci (ID unik)', type: 'text', max: 100, help: 'Judul kolom berisi ID unik tiap baris, mis. "Kode Aset". Sangat disarankan: tanpa kolom kunci, baris yang diubah tercatat sebagai baris baru.' },
        { name: 'ACTIVE', label: 'Aktif', type: 'select', required: true, options: ['Ya', 'Tidak'] },
        { name: 'NOTES', label: 'Catatan', type: 'textarea', max: 500 },
        { name: 'SPREADSHEET_ID', label: 'ID Spreadsheet', type: 'text', form: false },
        { name: 'SOURCE_HEADERS', label: 'Kolom Terbaca', type: 'textarea', form: false },
        { name: 'LAST_SYNC_AT', label: 'Sinkronisasi Terakhir', type: 'text', form: false },
        { name: 'LAST_SYNC_STATUS', label: 'Status Sinkronisasi', type: 'text', form: false },
        { name: 'LAST_SYNC_ROWS', label: 'Jumlah Baris Aktif', type: 'number', form: false },
        { name: 'LAST_SYNC_MESSAGE', label: 'Pesan Sinkronisasi', type: 'textarea', form: false }
      ],
      listColumns: ['SOURCE_ID', 'SOURCE_NAME', 'DATASET', 'OUTLET_ID', 'SHEET_NAME', 'ACTIVE', 'LAST_SYNC_STATUS', 'LAST_SYNC_AT', 'LAST_SYNC_ROWS'],
      filters: ['DATASET', 'ACTIVE', 'LAST_SYNC_STATUS'],
      beforeSave: function (ctx, rec) {
        var id = parseSpreadsheetId(rec.SPREADSHEET_URL);
        if (!id) throw new AppError('Link spreadsheet tidak valid. Gunakan link Google Sheets berbentuk https://docs.google.com/spreadsheets/d/....', 'VALIDATION');
        if (id === CONFIG.SPREADSHEET_ID) throw new AppError('Spreadsheet master database tidak boleh didaftarkan sebagai sumber data.', 'VALIDATION');
        rec.SPREADSHEET_ID = id;
        rec.SHEET_NAME = Util.str(rec.SHEET_NAME);
        rec.KEY_COLUMN = Util.str(rec.KEY_COLUMN);
        if (rec.HEADER_ROW === '' || rec.HEADER_ROW === undefined) rec.HEADER_ROW = 1;
        var dup = Db.rows('MASTER_DATA_SOURCE').some(function (r) {
          return r.SOURCE_ID !== rec.SOURCE_ID && !Util.bool(r.IS_ARCHIVED) && r.SPREADSHEET_ID === id &&
            Util.str(r.SHEET_NAME).toLowerCase() === rec.SHEET_NAME.toLowerCase();
        });
        if (dup) throw new AppError('Sheet "' + rec.SHEET_NAME + '" dari spreadsheet ini sudah terdaftar sebagai sumber data.', 'VALIDATION');
        if (!rec.LAST_SYNC_STATUS) rec.LAST_SYNC_STATUS = 'Belum disinkronkan';
      },
      afterSave: function () { try { refreshDaftarLink(); } catch (e) { /* daftar link tidak boleh menggagalkan simpan */ } },
      afterArchive: function () { try { refreshDaftarLink(); } catch (e) { /* idem */ } },
      detail: function (ctx, rec) {
        var logs = Db.rows('SYNC_LOG').filter(function (l) { return String(l.DETAIL || '').indexOf('[' + rec.SOURCE_ID + ']') > -1; })
          .slice(-10).reverse().map(function (l) { return { time: l.TIMESTAMP, status: l.STATUS, detail: l.DETAIL, duration: l.DURATION_MS }; });
        var headers = [];
        try { headers = JSON.parse(rec.SOURCE_HEADERS || '[]'); } catch (e) { headers = []; }
        return { syncLogs: logs, headers: headers };
      }
    };
  }

  function parseSpreadsheetId(url) {
    var s = Util.str(url);
    var m = s.match(/^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{20,})/);
    if (m) return m[1];
    if (/^[a-zA-Z0-9_-]{30,}$/.test(s)) return s; // ID mentah
    return '';
  }

  function sourceUrl(src) {
    return 'https://docs.google.com/spreadsheets/d/' + src.SPREADSHEET_ID + '/edit';
  }

  /* ------------------------------------------------------------------ */
  /* Membaca spreadsheet sumber                                          */
  /* ------------------------------------------------------------------ */
  function openSheet(spreadsheetId, sheetName) {
    var file;
    try {
      file = SpreadsheetApp.openById(spreadsheetId);
    } catch (e) {
      throw new AppError('Spreadsheet sumber tidak dapat dibuka. Pastikan link benar dan akun pemilik script (yang men-deploy Web App) diberi akses minimal Viewer ke spreadsheet tersebut.', 'SOURCE_ACCESS');
    }
    var sh = file.getSheetByName(sheetName);
    if (!sh) {
      var names = file.getSheets().map(function (s) { return s.getName(); });
      throw new AppError('Sheet "' + sheetName + '" tidak ditemukan di spreadsheet sumber. Sheet yang tersedia: ' + names.join(', '), 'SOURCE_SHEET');
    }
    return { file: file, sheet: sh };
  }

  function normalizeValue(v) {
    if (v === null || v === undefined) return '';
    if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Util.fmtDate(v);
    if (typeof v === 'string') return v.trim();
    return v;
  }

  function hash(text) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text);
    return bytes.slice(0, 12).map(function (b) { var h = (b < 0 ? b + 256 : b).toString(16); return h.length === 1 ? '0' + h : h; }).join('');
  }

  /**
   * Membaca & memvalidasi isi sheet sumber.
   * Hasil: { headers, records:[{key, data, hash}], rejected:[pesan], totalRows, warnings }
   */
  function readSource(src) {
    var opened = openSheet(src.SPREADSHEET_ID, src.SHEET_NAME);
    var sh = opened.sheet;
    var headerRow = Math.max(1, Math.floor(Util.num(src.HEADER_ROW) || 1));
    var lr = sh.getLastRow(), lc = sh.getLastColumn();
    if (lr < headerRow || lc < 1) throw new AppError('Sheet "' + src.SHEET_NAME + '" kosong atau baris header (' + headerRow + ') belum diisi.', 'SOURCE_EMPTY');
    var values = sh.getRange(headerRow, 1, lr - headerRow + 1, lc).getValues();
    var rawHeaders = values[0].map(function (h) { return Util.str(normalizeValue(h)); });
    var cols = [], seen = {};
    rawHeaders.forEach(function (h, i) {
      if (!h) return;
      var k = h.toLowerCase();
      if (seen[k]) throw new AppError('Judul kolom "' + h + '" muncul lebih dari sekali di baris header. Setiap judul kolom harus unik.', 'SOURCE_HEADER');
      seen[k] = true;
      cols.push({ name: h, index: i });
    });
    if (!cols.length) throw new AppError('Baris header (' + headerRow + ') tidak berisi judul kolom.', 'SOURCE_HEADER');
    var headers = cols.map(function (c) { return c.name; });

    var keyCol = null, warnings = [];
    if (src.KEY_COLUMN) {
      keyCol = cols.filter(function (c) { return c.name.toLowerCase() === Util.str(src.KEY_COLUMN).toLowerCase(); })[0];
      if (!keyCol) throw new AppError('Kolom kunci "' + src.KEY_COLUMN + '" tidak ditemukan. Kolom yang tersedia: ' + headers.join(', '), 'SOURCE_KEY');
    } else {
      warnings.push('Kolom kunci belum diisi: baris diidentifikasi dari isinya, sehingga baris yang diubah tercatat sebagai baris baru.');
    }

    var records = [], rejected = [], keys = {}, totalRows = 0;
    for (var i = 1; i < values.length; i++) {
      var row = values[i], data = {}, empty = true;
      cols.forEach(function (c) {
        var v = normalizeValue(row[c.index]);
        if (v !== '') empty = false;
        data[c.name] = v;
      });
      if (empty) continue;
      totalRows++;
      var sheetRow = headerRow + i; // hanya untuk pesan kesalahan, bukan identitas data
      var json = JSON.stringify(data);
      if (json.length > MAX_CELL) { rejected.push('Baris ' + sheetRow + ': isi terlalu panjang untuk disimpan.'); continue; }
      var key;
      if (keyCol) {
        key = Util.str(data[keyCol.name]);
        if (!key) { rejected.push('Baris ' + sheetRow + ': kolom kunci "' + keyCol.name + '" kosong.'); continue; }
      } else {
        key = 'H-' + hash(json);
      }
      if (keys[key]) {
        rejected.push('Baris ' + sheetRow + ': nilai kunci "' + key + '" duplikat (sudah dipakai baris ' + keys[key] + ').');
        continue;
      }
      keys[key] = sheetRow;
      records.push({ key: key, data: data, json: json, hash: hash(json) });
    }
    return { headers: headers, records: records, rejected: rejected, totalRows: totalRows, warnings: warnings, sheetNames: opened.file.getSheets().map(function (s) { return s.getName(); }) };
  }

  /* ------------------------------------------------------------------ */
  /* API                                                                  */
  /* ------------------------------------------------------------------ */

  /** Tes koneksi tanpa menyimpan apa pun: membaca header & 5 baris pertama. */
  function testConnection(ctx, p) {
    Permissions.require(ctx, 'source.update', 'Tes koneksi hanya untuk pengguna yang dapat mengelola sumber data.');
    var src;
    if (p.id) {
      src = Db.findBy('MASTER_DATA_SOURCE', 'SOURCE_ID', Util.str(p.id));
      if (!src) throw new AppError('Sumber data tidak ditemukan.', 'NOT_FOUND');
    } else {
      var sid = parseSpreadsheetId(p.url);
      if (!sid) throw new AppError('Link spreadsheet tidak valid.', 'VALIDATION');
      if (sid === CONFIG.SPREADSHEET_ID) throw new AppError('Spreadsheet master database tidak boleh didaftarkan sebagai sumber data.', 'VALIDATION');
      src = { SPREADSHEET_ID: sid, SHEET_NAME: Util.str(p.sheetName), HEADER_ROW: p.headerRow || 1, KEY_COLUMN: Util.str(p.keyColumn) };
      if (!src.SHEET_NAME) throw new AppError('Nama sheet wajib diisi.', 'VALIDATION');
    }
    var r = readSource(src);
    AuditLog.write(ctx, 'TEST_SOURCE', 'source', src.SOURCE_ID || '', 'Tes koneksi ' + src.SPREADSHEET_ID + ' / ' + src.SHEET_NAME);
    return {
      headers: r.headers, sample: r.records.slice(0, 5).map(function (x) { return x.data; }),
      totalRows: r.totalRows, validRows: r.records.length, rejected: r.rejected.slice(0, 20), rejectedCount: r.rejected.length,
      warnings: r.warnings, sheetNames: r.sheetNames
    };
  }

  /** Sinkronisasi satu sumber. Mengembalikan ringkasan; tidak melempar error sumber (dicatat sebagai FAILED). */
  function syncOne(ctx, src, by) {
    var started = Date.now();
    var tag = '[' + src.SOURCE_ID + '] ' + src.SOURCE_NAME + ': ';
    try {
      var r = readSource(src);
      var now = Util.now();
      var stats = Db.withLock(function () {
        var all = Db.rows(DATA_SHEET);
        var others = [], existing = {};
        all.forEach(function (row) {
          if (row.SOURCE_ID === src.SOURCE_ID) existing[String(row.SOURCE_KEY)] = row; else others.push(row);
        });
        var out = [], st = { added: 0, changed: 0, unchanged: 0, removed: 0, restored: 0 };
        r.records.forEach(function (rec) {
          var old = existing[rec.key];
          if (old) {
            delete existing[rec.key];
            var changed = old.ROW_HASH !== rec.hash;
            var wasDeleted = Util.bool(old.IS_DELETED_AT_SOURCE);
            if (changed) st.changed++; else if (wasDeleted) st.restored++; else st.unchanged++;
            out.push({
              RECORD_ID: old.RECORD_ID, SOURCE_ID: src.SOURCE_ID, SOURCE_KEY: rec.key, DATASET: src.DATASET, OUTLET_ID: src.OUTLET_ID || '',
              DATA_JSON: rec.json, ROW_HASH: rec.hash, FIRST_SYNC_AT: old.FIRST_SYNC_AT, LAST_SYNC_AT: now,
              LAST_CHANGED_AT: changed || wasDeleted ? now : old.LAST_CHANGED_AT, IS_DELETED_AT_SOURCE: false
            });
          } else {
            st.added++;
            out.push({
              RECORD_ID: src.SOURCE_ID + '-' + rec.key, SOURCE_ID: src.SOURCE_ID, SOURCE_KEY: rec.key, DATASET: src.DATASET, OUTLET_ID: src.OUTLET_ID || '',
              DATA_JSON: rec.json, ROW_HASH: rec.hash, FIRST_SYNC_AT: now, LAST_SYNC_AT: now, LAST_CHANGED_AT: now, IS_DELETED_AT_SOURCE: false
            });
          }
        });
        // Baris yang hilang dari sumber tidak dihapus: ditandai IS_DELETED_AT_SOURCE agar riwayat tetap ada.
        Object.keys(existing).forEach(function (k) {
          var old = existing[k];
          if (!Util.bool(old.IS_DELETED_AT_SOURCE)) { st.removed++; old.IS_DELETED_AT_SOURCE = true; old.LAST_CHANGED_AT = now; }
          old.DATASET = src.DATASET; old.OUTLET_ID = src.OUTLET_ID || '';
          out.push(old);
        });
        Db.replaceAll(DATA_SHEET, others.concat(out));
        var status = r.rejected.length ? 'PARTIAL' : 'SUCCESS';
        var msg = 'Baru ' + st.added + ', berubah ' + st.changed + ', tetap ' + st.unchanged + (st.restored ? ', muncul kembali ' + st.restored : '') +
          ', hilang dari sumber ' + st.removed + (r.rejected.length ? '. Ditolak ' + r.rejected.length + ' baris: ' + r.rejected.slice(0, 5).join(' ') : '') +
          (r.warnings.length ? ' Catatan: ' + r.warnings.join(' ') : '');
        Db.updateById('MASTER_DATA_SOURCE', 'SOURCE_ID', src.SOURCE_ID, {
          SOURCE_HEADERS: JSON.stringify(r.headers), LAST_SYNC_AT: now, LAST_SYNC_STATUS: status,
          LAST_SYNC_ROWS: r.records.length, LAST_SYNC_MESSAGE: msg.slice(0, 2000)
        });
        st.status = status; st.message = msg; st.rows = r.records.length; st.rejected = r.rejected.length;
        return st;
      });
      AuditLog.sync('SYNC_SOURCE', stats.status, tag + stats.message, Date.now() - started, by);
      return { sourceId: src.SOURCE_ID, name: src.SOURCE_NAME, status: stats.status, message: stats.message, rows: stats.rows, added: stats.added, changed: stats.changed, removed: stats.removed, rejected: stats.rejected };
    } catch (e) {
      var known = e instanceof AppError;
      var message = known ? e.message : 'Kesalahan sistem: ' + (e.message || e);
      try {
        Db.withLock(function () {
          Db.updateById('MASTER_DATA_SOURCE', 'SOURCE_ID', src.SOURCE_ID, { LAST_SYNC_AT: Util.now(), LAST_SYNC_STATUS: 'FAILED', LAST_SYNC_MESSAGE: message.slice(0, 2000) });
        });
      } catch (e2) { /* status gagal tetap tercatat di SYNC_LOG */ }
      AuditLog.sync('SYNC_SOURCE', 'FAILED', tag + message, Date.now() - started, by);
      if (!known) AuditLog.error(ctx, 'source.sync', e, { sourceId: src.SOURCE_ID });
      return { sourceId: src.SOURCE_ID, name: src.SOURCE_NAME, status: 'FAILED', message: message };
    }
  }

  function sync(ctx, p) {
    Permissions.require(ctx, 'source.update', 'Anda tidak memiliki hak untuk menjalankan sinkronisasi.');
    var src = Db.findBy('MASTER_DATA_SOURCE', 'SOURCE_ID', Util.str(p.id));
    if (!src || Util.bool(src.IS_ARCHIVED)) throw new AppError('Sumber data tidak ditemukan atau sudah diarsipkan.', 'NOT_FOUND');
    var res = syncOne(ctx, src, ctx.user.USERNAME);
    AuditLog.write(ctx, 'SYNC_SOURCE', 'source', src.SOURCE_ID, res.status + ': ' + res.message);
    return res;
  }

  /** Sinkronisasi seluruh sumber aktif (dipanggil pengguna atau job harian). */
  function syncAllInternal(ctx, by) {
    var started = Date.now();
    var list = Db.rows('MASTER_DATA_SOURCE').filter(function (s) { return !Util.bool(s.IS_ARCHIVED) && s.ACTIVE === 'Ya'; });
    var results = [], skipped = [];
    list.forEach(function (src) {
      if (Date.now() - started > SYNC_TIME_BUDGET_MS) { skipped.push(src.SOURCE_ID); return; }
      results.push(syncOne(ctx, src, by));
    });
    var failed = results.filter(function (r) { return r.status === 'FAILED'; });
    if (failed.length) {
      Notification.notify({
        role: 'GA', type: 'SYNC_FAILED', title: 'Sinkronisasi sumber data gagal',
        message: failed.length + ' sumber gagal disinkronkan: ' + failed.map(function (f) { return f.name; }).join(', '),
        module: 'source', dedupeKey: 'SYNCFAIL-' + Util.today() + '-' + failed.map(function (f) { return f.sourceId; }).join(',')
      });
    }
    if (skipped.length) {
      AuditLog.sync('SYNC_ALL_SOURCES', 'PARTIAL', 'Batas waktu eksekusi tercapai. Belum diproses: ' + skipped.join(', ') + '. Jalankan sinkronisasi lagi.', Date.now() - started, by);
    }
    try { refreshDaftarLink(); } catch (e) { /* abaikan */ }
    return { total: list.length, processed: results.length, failed: failed.length, skipped: skipped, results: results };
  }

  function syncAll(ctx) {
    Permissions.require(ctx, 'source.update', 'Anda tidak memiliki hak untuk menjalankan sinkronisasi.');
    var res = syncAllInternal(ctx, ctx.user.USERNAME);
    AuditLog.write(ctx, 'SYNC_ALL_SOURCES', 'source', '', 'Diproses ' + res.processed + '/' + res.total + ', gagal ' + res.failed);
    return res;
  }

  /** Data hasil sinkronisasi untuk tabel, filter, pencarian, dan ekspor. */
  function data(ctx, p) {
    Permissions.require(ctx, 'source.view');
    var sources = {};
    Db.rows('MASTER_DATA_SOURCE').forEach(function (s) { sources[s.SOURCE_ID] = s; });
    var sourceId = Util.str(p.sourceId), dataset = Util.str(p.dataset), outlet = Util.str(p.outletId);
    var q = Util.str(p.search).toLowerCase();
    var includeDeleted = !!p.includeDeleted;
    var rows = Db.rows(DATA_SHEET).filter(function (r) {
      var s = sources[r.SOURCE_ID];
      if (!s || Util.bool(s.IS_ARCHIVED)) return false;
      if (sourceId && r.SOURCE_ID !== sourceId) return false;
      if (dataset && r.DATASET !== dataset) return false;
      if (outlet && r.OUTLET_ID !== outlet) return false;
      if (!includeDeleted && Util.bool(r.IS_DELETED_AT_SOURCE)) return false;
      if (q && String(r.DATA_JSON).toLowerCase().indexOf(q) === -1 && String(r.SOURCE_KEY).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var columns = [];
    var colSeen = {};
    function addCols(list) { list.forEach(function (h) { if (!colSeen[h]) { colSeen[h] = true; columns.push(h); } }); }
    if (sourceId && sources[sourceId]) { try { addCols(JSON.parse(sources[sourceId].SOURCE_HEADERS || '[]')); } catch (e) { /* abaikan */ } }
    var total = rows.length;
    var pageSize = Math.min(Math.max(Util.num(p.pageSize) || 50, 1), p.all ? 20000 : 500);
    var page = Math.max(Util.num(p.page) || 1, 1);
    var slice = p.all ? rows : rows.slice((page - 1) * pageSize, page * pageSize);
    var out = slice.map(function (r) {
      var d = {};
      try { d = JSON.parse(r.DATA_JSON || '{}'); } catch (e) { d = {}; }
      addCols(Object.keys(d));
      var s = sources[r.SOURCE_ID] || {};
      return { recordId: r.RECORD_ID, sourceId: r.SOURCE_ID, source: s.SOURCE_NAME || r.SOURCE_ID, dataset: r.DATASET, outletId: r.OUTLET_ID,
        key: r.SOURCE_KEY, deleted: Util.bool(r.IS_DELETED_AT_SOURCE), lastChanged: r.LAST_CHANGED_AT, data: d };
    });
    if (p.all) AuditLog.write(ctx, 'EXPORT', 'source', sourceId, 'Ekspor data sumber (' + total + ' baris)');
    return { columns: columns, rows: out, total: total, page: page, pageSize: pageSize };
  }

  /** Ringkasan untuk dashboard & monitoring. */
  function summary(ctx) {
    Permissions.require(ctx, 'source.view');
    var list = Db.rows('MASTER_DATA_SOURCE').filter(function (s) { return !Util.bool(s.IS_ARCHIVED); });
    var counts = {};
    Db.rows(DATA_SHEET).forEach(function (r) { if (!Util.bool(r.IS_DELETED_AT_SOURCE)) counts[r.SOURCE_ID] = (counts[r.SOURCE_ID] || 0) + 1; });
    var byDataset = {};
    var sources = list.map(function (s) {
      var n = counts[s.SOURCE_ID] || 0;
      byDataset[s.DATASET] = (byDataset[s.DATASET] || 0) + n;
      return { id: s.SOURCE_ID, name: s.SOURCE_NAME, dataset: s.DATASET, outletId: s.OUTLET_ID, active: s.ACTIVE === 'Ya',
        status: s.LAST_SYNC_STATUS || 'Belum disinkronkan', lastSync: s.LAST_SYNC_AT, rows: n, message: s.LAST_SYNC_MESSAGE, url: sourceUrl(s) };
    });
    return {
      total: sources.length,
      active: sources.filter(function (s) { return s.active; }).length,
      failed: sources.filter(function (s) { return s.active && s.status === 'FAILED'; }).length,
      neverSynced: sources.filter(function (s) { return s.active && !s.lastSync; }).length,
      rows: sources.reduce(function (a, s) { return a + s.rows; }, 0),
      byDataset: byDataset, sources: sources, datasets: DATASETS
    };
  }

  /** Untuk DAFTAR_LINK. */
  function linkRows() {
    return Db.rows('MASTER_DATA_SOURCE').filter(function (s) { return !Util.bool(s.IS_ARCHIVED) && s.SPREADSHEET_ID; }).map(function (s) {
      return { name: s.SOURCE_NAME, info: s.DATASET + ' · tab "' + s.SHEET_NAME + '" · ' + (s.ACTIVE === 'Ya' ? 'aktif' : 'nonaktif') + ' · ' + (s.LAST_SYNC_STATUS || 'belum disinkronkan') + (s.LAST_SYNC_AT ? ' (' + s.LAST_SYNC_AT + ')' : ''), url: sourceUrl(s) };
    });
  }

  return {
    DATA_SHEET: DATA_SHEET, DATA_COLUMNS: DATA_COLUMNS, DATASETS: DATASETS,
    def: def, parseSpreadsheetId: parseSpreadsheetId, testConnection: testConnection, sync: sync, syncAll: syncAll,
    syncAllInternal: syncAllInternal, data: data, summary: summary, linkRows: linkRows
  };
})();
