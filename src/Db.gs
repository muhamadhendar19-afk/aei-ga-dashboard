/**
 * Db.gs : lapisan akses data Google Sheets.
 * - Baris dipetakan berdasarkan nama header, bukan posisi kolom.
 * - Identitas data selalu menggunakan ID unik, tidak pernah nomor baris.
 * - Seluruh operasi tulis dijalankan di dalam LockService (Db.withLock).
 * - Nilai teks yang diawali angka atau = + - @ disimpan dengan prefiks apostrof
 *   agar tidak diubah otomatis oleh Sheets dan mencegah formula injection.
 */

var Util = {
  now: function () { return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'); },
  today: function () { return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd'); },
  ym: function () { return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMM'); },
  fmtDate: function (d) {
    var s = Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    return s.slice(11) === '00:00:00' ? s.slice(0, 10) : s;
  },
  str: function (v) { return v === null || v === undefined ? '' : String(v).trim(); },
  num: function (v) {
    if (v === '' || v === null || v === undefined) return 0;
    var n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  },
  bool: function (v) { return v === true || String(v).toUpperCase() === 'TRUE'; },
  uuid: function () { return Utilities.getUuid().replace(/-/g, ''); },
  /** Mengubah Date menjadi string agar aman dikirim lewat google.script.run. */
  toClient: function (v) {
    if (v === null || v === undefined) return v;
    if (Object.prototype.toString.call(v) === '[object Date]') return Util.fmtDate(v);
    if (Array.isArray(v)) return v.map(Util.toClient);
    if (typeof v === 'object') {
      var o = {};
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k) && k.charAt(0) !== '_') o[k] = Util.toClient(v[k]);
      return o;
    }
    return v;
  },
  sum: function (rows, field) { return rows.reduce(function (a, r) { return a + Util.num(r[field]); }, 0); },
  groupCount: function (rows, field) {
    var o = {};
    rows.forEach(function (r) { var k = Util.str(r[field]) || '(kosong)'; o[k] = (o[k] || 0) + 1; });
    return o;
  }
};

var Db = (function () {
  var _ss = null;
  var _memo = {};

  function ss() {
    if (!_ss) {
      if (!CONFIG.SPREADSHEET_ID) throw new AppError('SPREADSHEET_ID belum dikonfigurasi di Code.gs.', 'DB_CONFIG');
      _ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    }
    return _ss;
  }

  function sheet(name) {
    var sh = ss().getSheetByName(name);
    if (!sh) throw new AppError('Sheet "' + name + '" belum tersedia. Jalankan setupDatabase() dari editor Apps Script.', 'DB_SETUP');
    return sh;
  }

  function cellOut(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    if (Object.prototype.toString.call(v) === '[object Date]') return Util.fmtDate(v);
    if (typeof v === 'object') v = JSON.stringify(v);
    v = String(v);
    if (/^[0-9=+\-@]/.test(v)) return "'" + v;
    return v;
  }

  function cellIn(v) {
    if (Object.prototype.toString.call(v) === '[object Date]') return Util.fmtDate(v);
    return v;
  }

  /** Membaca seluruh baris sebuah sheet sebagai array objek. Hasil di-memo per eksekusi. */
  function readAll(name) {
    if (_memo[name]) return _memo[name];
    var sh = sheet(name);
    var lr = sh.getLastRow(), lc = sh.getLastColumn();
    var res = { headers: [], rows: [] };
    if (lr >= 1 && lc >= 1) {
      var values = sh.getRange(1, 1, lr, lc).getValues();
      res.headers = values[0].map(function (h) { return String(h).trim(); });
      for (var i = 1; i < values.length; i++) {
        var row = values[i], o = {}, empty = true;
        for (var j = 0; j < res.headers.length; j++) {
          if (!res.headers[j]) continue;
          var v = cellIn(row[j]);
          if (v !== '' && v !== null) empty = false;
          o[res.headers[j]] = v;
        }
        if (!empty) { o._row = i + 1; res.rows.push(o); }
      }
    }
    _memo[name] = res;
    return res;
  }

  function rows(name) { return readAll(name).rows; }

  function invalidate(name) { if (name) delete _memo[name]; else _memo = {}; }

  function findBy(name, field, value) {
    var r = rows(name);
    for (var i = 0; i < r.length; i++) if (String(r[i][field]) === String(value)) return r[i];
    return null;
  }

  /** Menjalankan fn di dalam script lock untuk mencegah benturan transaksi bersamaan. */
  var _lockDepth = 0;
  function withLock(fn) {
    if (_lockDepth > 0) { return fn(); } // sudah di dalam lock (pemanggilan bertingkat)
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) {
      throw new AppError('Sistem sedang sibuk memproses transaksi lain. Silakan coba beberapa saat lagi.', 'LOCK_TIMEOUT');
    }
    _lockDepth++;
    try {
      invalidate(); // baca ulang data terbaru setelah lock didapat
      return fn();
    } finally {
      _lockDepth--;
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  }

  /**
   * Membuat ID unik berurutan: PREFIX-YYYYMM-NNNN (contoh GA-AST-202612-0001).
   * WAJIB dipanggil di dalam withLock agar nomor tidak ganda.
   */
  function nextId(name, idField, prefix) {
    var base = prefix + '-' + Util.ym() + '-';
    var max = 0;
    rows(name).forEach(function (r) {
      var id = String(r[idField] || '');
      if (id.indexOf(base) === 0) {
        var n = parseInt(id.substring(base.length), 10);
        if (n > max) max = n;
      }
    });
    var seq = String(max + 1);
    while (seq.length < 4) seq = '0' + seq;
    return base + seq;
  }

  function insert(name, obj) {
    var sh = sheet(name);
    var headers = readAll(name).headers;
    if (!headers.length) throw new AppError('Header sheet ' + name + ' kosong. Jalankan setupDatabase().', 'DB_SETUP');
    var row = headers.map(function (h) { return cellOut(obj[h]); });
    sh.appendRow(row);
    invalidate(name);
    return obj;
  }

  /** Memperbarui satu baris berdasarkan ID. Baris dicari ulang setiap kali (bukan dari nomor baris lama). */
  function updateById(name, idField, id, changes) {
    invalidate(name);
    var data = readAll(name);
    var rec = null;
    for (var i = 0; i < data.rows.length; i++) if (String(data.rows[i][idField]) === String(id)) { rec = data.rows[i]; break; }
    if (!rec) throw new AppError('Data dengan ID ' + id + ' tidak ditemukan.', 'NOT_FOUND');
    var merged = {};
    data.headers.forEach(function (h) { merged[h] = Object.prototype.hasOwnProperty.call(changes, h) ? changes[h] : rec[h]; });
    var row = data.headers.map(function (h) { return cellOut(merged[h]); });
    sheet(name).getRange(rec._row, 1, 1, row.length).setValues([row]);
    invalidate(name);
    merged._row = rec._row;
    return merged;
  }

  /**
   * Menulis ulang seluruh baris data sebuah sheet sekaligus (dipakai sinkronisasi sumber data).
   * WAJIB dipanggil di dalam withLock. Header tidak diubah.
   */
  function replaceAll(name, list) {
    if (_lockDepth < 1) throw new AppError('replaceAll harus dijalankan di dalam lock.', 'DB_LOCK');
    var sh = sheet(name);
    var headers = readAll(name).headers;
    var lr = sh.getLastRow();
    if (lr > 1) sh.getRange(2, 1, lr - 1, Math.max(sh.getLastColumn(), headers.length)).clearContent();
    if (list.length) {
      var values = list.map(function (o) { return headers.map(function (h) { return cellOut(o[h]); }); });
      sh.getRange(2, 1, values.length, headers.length).setValues(values);
    }
    invalidate(name);
  }

  /** Menambah baris log tanpa lock global (ID log berbasis waktu + acak, bukan sekuensial). */
  function appendLog(name, obj) {
    try {
      var sh = ss().getSheetByName(name);
      if (!sh) return;
      var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      sh.appendRow(headers.map(function (h) { return cellOut(obj[String(h).trim()]); }));
      invalidate(name);
    } catch (e) { /* logging tidak boleh menggagalkan transaksi utama */ }
  }

  return {
    ss: ss, sheet: sheet, readAll: readAll, rows: rows, findBy: findBy, invalidate: invalidate,
    withLock: withLock, nextId: nextId, insert: insert, updateById: updateById, replaceAll: replaceAll, appendLog: appendLog
  };
})();
