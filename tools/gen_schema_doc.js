/**
 * Membuat docs/STRUKTUR_DATABASE.md langsung dari definisi di src/ (Schema.gs + definisi modul),
 * sehingga dokumentasi selalu sama dengan kolom yang dibuat setupDatabase().
 * Jalankan: node tools/gen_schema_doc.js
 */
const path = require('path');
const fs = require('fs');
const { loadBackend } = require('../tests/gas-mock');
const G = loadBackend(path.join(__dirname, '..', 'src'));
const defs = G.ModuleEngine.defs();
const bySheet = {};
Object.keys(defs).forEach(k => { bySheet[defs[k].sheet] = defs[k]; });
const all = G.Schema_allSheets();
const SYS = new Set(G.SYSTEM_COLUMNS);
const APR = new Set(G.APPROVAL_COLUMNS);
let md = '# Struktur Database – AEI_DATABASE_GENERAL_AFFAIRS\n\n' +
  '> Dokumen ini dibuat otomatis oleh `node tools/gen_schema_doc.js` dari kode di `src/`. Jangan diedit manual.\n\n' +
  'Satu file Google Sheets (master database) berisi sheet di bawah ini. Baris 1 setiap sheet adalah header; ' +
  'aplikasi membaca kolom **berdasarkan nama header**, bukan posisi, dan setiap data diidentifikasi oleh kolom ID unik (bukan nomor baris).\n\n' +
  '**Kolom sistem** (ada di setiap sheet modul): `' + G.SYSTEM_COLUMNS.join('`, `') + '`.  \n' +
  '**Kolom persetujuan** (modul dengan approval): `' + G.APPROVAL_COLUMNS.join('`, `') + '`.\n\n' +
  '`DAFTAR_LINK` (tab pertama) adalah halaman navigasi berisi link, dibuat ulang otomatis; bukan tabel data.\n\n## Daftar sheet\n\n| Sheet | Isi | Format ID |\n|---|---|---|\n';
G.SHEET_ORDER.forEach(n => {
  const d = bySheet[n];
  md += '| [`' + n + '`](#' + n.toLowerCase() + ') | ' + (G.SHEET_INFO[n] || '') + ' | ' + (d ? '`' + d.prefix + '-YYYYMM-NNNN`' : '-') + ' |\n';
});
G.SHEET_ORDER.forEach(n => {
  const d = bySheet[n];
  md += '\n## ' + n + '\n\n' + (G.SHEET_INFO[n] || '') + '.' + (d ? ' Dikelola modul **' + d.label + '** (izin `' + d.perm + '.*`).' : '') + '\n\n| Kolom | Keterangan | Tipe | Wajib |\n|---|---|---|:-:|\n';
  const fields = {};
  if (d) d.fields.forEach(f => { fields[f.name] = f; });
  all[n].forEach(c => {
    const f = fields[c];
    let ket = '', tipe = '', wajib = '';
    if (d && c === d.idField) { ket = 'ID unik, dibuat sistem'; tipe = 'teks'; }
    else if (f) {
      ket = f.label + (f.options ? ' (' + f.options.join(' / ') + ')' : '') + (f.source ? ' (ID dari master ' + f.source + ')' : '') + (f.form === false ? ' – diisi sistem' : '');
      tipe = f.type === 'file' || f.type === 'image' ? f.type + ' (disimpan di Drive, tercatat di GA_DOCUMENTS)' : f.type;
      wajib = f.required ? '✔' : '';
    } else if (SYS.has(c)) { ket = 'Kolom sistem'; tipe = 'sistem'; }
    else if (APR.has(c)) { ket = 'Kolom persetujuan'; tipe = 'sistem'; }
    md += '| `' + c + '` | ' + ket + ' | ' + tipe + ' | ' + wajib + ' |\n';
  });
});
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'STRUKTUR_DATABASE.md'), md);
console.log('docs/STRUKTUR_DATABASE.md ditulis (' + G.SHEET_ORDER.length + ' sheet).');
