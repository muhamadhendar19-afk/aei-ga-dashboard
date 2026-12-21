/**
 * Simulator minimal layanan Google Apps Script untuk pengujian lokal backend.
 * Meniru perilaku penting Google Sheets: konversi otomatis angka/tanggal dan prefiks apostrof.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function toSigned(buf) { return Array.from(buf).map(b => (b > 127 ? b - 256 : b)); }
function toBuf(v) {
  if (typeof v === 'string') return Buffer.from(v, 'utf8');
  return Buffer.from(v.map(b => (b < 0 ? b + 256 : b)));
}

function sheetCoerce(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith('=')) return '#FORMULA:' + v;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(v)) return new Date(v.replace(' ', 'T') + '+07:00');
  if (/^\+\d+$/.test(v)) return Number(v);
  return v;
}

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr: nr || 1, nc: nc || 1 }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const rr = this.sheet.data[this.r - 1 + i] || [];
        const v = rr[this.c - 1 + j];
        row.push(v === undefined ? '' : v);
      }
      out.push(row);
    }
    return out;
  }
  setValues(vals) {
    vals.forEach((row, i) => row.forEach((v, j) => this.sheet.set(this.r + i, this.c + j, sheetCoerce(v))));
    return this;
  }
  setValue(v) { this.sheet.set(this.r, this.c, sheetCoerce(v)); return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) { const rr = this.sheet.data[this.r - 1 + i]; if (rr && rr.length >= this.c + j) rr[this.c - 1 + j] = ''; } return this; }
  setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; }
}

class Sheet {
  constructor(name) { this.name = name; this.data = []; }
  set(r, c, v) { while (this.data.length < r) this.data.push([]); const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getName() { return this.name; }
  getLastRow() { for (let i = this.data.length; i > 0; i--) if (this.data[i - 1].some(v => v !== '' && v !== undefined)) return i; return 0; }
  getLastColumn() { return this.data.reduce((m, r) => { let l = 0; r.forEach((v, i) => { if (v !== '' && v !== undefined) l = i + 1; }); return Math.max(m, l); }, 0); }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((v, j) => this.set(r, j + 1, sheetCoerce(v))); }
  setFrozenRows() {}
  getSheetId() { if (!this.id) this.id = Math.floor(Math.random() * 1e9); return this.id; }
  clear() { this.data = []; return this; }
}

class Spreadsheet {
  constructor(name) { this.name = name; this.sheets = [new Sheet('Sheet1')]; }
  getName() { return this.name; } rename(n) { this.name = n; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n, idx) { const s = new Sheet(n); this.sheets.splice(idx === undefined ? this.sheets.length : idx, 0, s); return s; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
}

function makeBlob(bytes, mime, name) {
  const buf = typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : toBuf(bytes);
  return { getBytes: () => toSigned(buf), getContentType: () => mime, getName: () => name, _buf: buf };
}

function createGlobals(state) {
  const files = {};
  let fileSeq = 0;
  function folder(name) {
    const id = 'FOLDER' + (++fileSeq);
    const f = {
      id, name, children: [], files: [],
      getId: () => id, getName: () => name,
      createFolder: (n) => { const c = folder(n); f.children.push(c); return c; },
      getFoldersByName: (n) => { const list = f.children.filter(c => c.name === n); let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; },
      createFile: (blob) => { const fid = 'FILE' + (++fileSeq); const file = { getId: () => fid, getName: () => blob.getName(), getBlob: () => blob, getDateCreated: () => new Date(), setTrashed() {} }; files[fid] = file; f.files.push(file); return file; },
      getFiles: () => { let i = 0; return { hasNext: () => i < f.files.length, next: () => f.files[i++] }; }
    };
    files[id] = f;
    return f;
  }
  const cache = new Map();
  const logs = [];
  const tz = 7 * 3600000;
  return {
    console,
    SpreadsheetApp: {
      // Master database = state.ss. Spreadsheet sumber didaftarkan uji lewat state.external[id].
      openById: (id) => {
        if (state.external && state.external[id]) return state.external[id];
        if (!state.masterId || id === state.masterId) return state.ss;
        throw new Error('Exception: You do not have permission to access the requested document.');
      },
      flush() {}
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    Logger: { log: (m) => logs.push(String(m)) },
    _logs: logs, _cache: cache, _files: files,
    DriveApp: {
      createFolder: (n) => folder(n),
      getFolderById: (id) => { if (!files[id]) throw new Error('not found'); return files[id]; },
      getFileById: (id) => files[id] || { makeCopy: (n, f) => f.createFile(makeBlob('backup', 'application/x', n)), getId: () => id }
    },
    ScriptApp: {
      getProjectTriggers: () => [], deleteTrigger() {},
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }),
      getScriptId: () => 'SCRIPTTEST',
      newTrigger: () => { const c = { timeBased: () => c, everyDays: () => c, atHour: () => c, inTimezone: () => c, create: () => ({}) }; return c; }
    },
    HtmlService: { createTemplateFromFile: () => ({ evaluate: () => ({}) }), createHtmlOutputFromFile: () => ({ getContent: () => '' }), XFrameOptionsMode: {} },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      formatDate: (d, z, fmt) => {
        const t = new Date(d.getTime() + tz);
        const p = n => String(n).padStart(2, '0');
        return fmt.replace('yyyy', t.getUTCFullYear()).replace('MM', p(t.getUTCMonth() + 1)).replace('dd', p(t.getUTCDate()))
          .replace('HH', p(t.getUTCHours())).replace('mm', p(t.getUTCMinutes())).replace('ss', p(t.getUTCSeconds()));
      },
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (value, key) => toSigned(crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest()),
      computeDigest: (alg, value) => toSigned(crypto.createHash('sha256').update(toBuf(value)).digest()),
      base64Encode: (b) => toBuf(b).toString('base64'),
      base64EncodeWebSafe: (b) => toBuf(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: (s) => toSigned(Buffer.from(s, 'base64')),
      newBlob: (bytes, mime, name) => makeBlob(bytes, mime, name)
    }
  };
}

/** Memuat seluruh file .gs ke satu konteks global (seperti runtime Apps Script). */
function loadBackend(srcDir) {
  const state = { ss: new Spreadsheet('Master Database  GA') };
  const g = createGlobals(state);
  const ctx = vm.createContext(g);
  fs.readdirSync(srcDir).filter(f => f.endsWith('.gs')).sort().forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(srcDir, f), 'utf8'), ctx, { filename: f });
  });
  ctx._state = state;
  state.masterId = vm.runInContext('CONFIG.SPREADSHEET_ID', ctx);
  state.external = {};
  return ctx;
}

module.exports = { loadBackend, Spreadsheet };
