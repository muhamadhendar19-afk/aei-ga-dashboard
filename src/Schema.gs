/**
 * Schema.gs : struktur database AEI_DATABASE_GENERAL_AFFAIRS dan fungsi setup.
 *
 * Jalankan `setupDatabase()` SATU KALI dari editor Apps Script setelah project dibuat.
 * Fungsi ini aman dijalankan ulang: hanya menambah sheet/kolom yang belum ada,
 * tidak pernah menghapus data.
 */

var SYSTEM_COLUMNS = ['CREATED_AT', 'CREATED_BY', 'CREATED_BY_NAME', 'UPDATED_AT', 'UPDATED_BY', 'IS_ARCHIVED', 'ARCHIVED_AT', 'ARCHIVED_BY'];
var APPROVAL_COLUMNS = ['APPROVAL_STEPS', 'CURRENT_STEP', 'SUBMITTED_AT', 'SUBMITTED_BY', 'LAST_APPROVAL_NOTE'];

/** Sheet non-modul (kolom ditetapkan langsung). Sheet modul diambil dari definisi modul. */
var STATIC_SHEETS = {
  USERS: ['USER_ID', 'USERNAME', 'FULL_NAME', 'EMAIL', 'PHONE', 'ROLE', 'OUTLET_ID', 'PASSWORD_HASH',
    'MUST_CHANGE_PASSWORD', 'STATUS', 'FAILED_ATTEMPTS', 'LAST_LOGIN', 'PASSWORD_CHANGED_AT',
    'EXTRA_PERMISSIONS', 'CREATED_AT', 'CREATED_BY', 'UPDATED_AT', 'UPDATED_BY'],
  GA_ASSET_MUTATION: ['MUTATION_ID', 'ASSET_ID', 'MUTATION_TYPE', 'MUTATION_DATE', 'FROM_OUTLET', 'TO_OUTLET',
    'FROM_PIC', 'TO_PIC', 'FROM_STATUS', 'TO_STATUS', 'REASON', 'DOCUMENTS', 'CREATED_AT', 'CREATED_BY', 'CREATED_BY_NAME'],
  GA_APPROVAL: ['APPROVAL_ID', 'MODULE', 'REF_ID', 'STEP_INDEX', 'STEP_ROLE', 'APPROVER_ID', 'APPROVER_NAME',
    'APPROVER_ROLE', 'DECISION', 'NOTE', 'REQUESTED_AMOUNT', 'APPROVED_AMOUNT', 'DECIDED_AT'],
  GA_VENDOR: ['EVALUATION_ID', 'VENDOR_ID', 'EVALUATION_DATE', 'REF_MODULE', 'REF_ID', 'QUALITY_SCORE',
    'TIMELINESS_SCORE', 'PRICE_SCORE', 'SERVICE_SCORE', 'TOTAL_SCORE', 'NOTE', 'CREATED_AT', 'CREATED_BY', 'CREATED_BY_NAME'],
  GA_DOCUMENTS: ['DOC_ID', 'MODULE', 'REF_ID', 'FIELD', 'FILE_NAME', 'MIME_TYPE', 'SIZE_BYTES', 'DRIVE_FILE_ID',
    'UPLOADED_AT', 'UPLOADED_BY', 'IS_ARCHIVED'],
  AUDIT_LOG: ['LOG_ID', 'TIMESTAMP', 'USER_ID', 'USERNAME', 'ROLE', 'ACTION', 'MODULE', 'REF_ID', 'DETAIL'],
  ERROR_LOG: ['ERROR_ID', 'TIMESTAMP', 'USER_ID', 'USERNAME', 'ACTION', 'MESSAGE', 'STACK', 'PAYLOAD'],
  GA_SOURCE_DATA: ['RECORD_ID', 'SOURCE_ID', 'SOURCE_KEY', 'DATASET', 'OUTLET_ID', 'DATA_JSON', 'ROW_HASH',
    'FIRST_SYNC_AT', 'LAST_SYNC_AT', 'LAST_CHANGED_AT', 'IS_DELETED_AT_SOURCE'],
  SYNC_LOG: ['SYNC_ID', 'TIMESTAMP', 'PROCESS', 'STATUS', 'DETAIL', 'DURATION_MS', 'TRIGGERED_BY'],
  NOTIFICATION_LOG: ['NOTIF_ID', 'CREATED_AT', 'TARGET_USER_ID', 'TARGET_ROLE', 'TYPE', 'TITLE', 'MESSAGE',
    'MODULE', 'REF_ID', 'READ_BY', 'DEDUPE_KEY'],
  SYSTEM_SETTINGS: ['SETTING_KEY', 'SETTING_VALUE', 'DESCRIPTION', 'UPDATED_AT', 'UPDATED_BY']
};

/** Urutan sheet di file database. */
var SHEET_ORDER = [
  'USERS', 'MASTER_OUTLET', 'MASTER_VENDOR', 'MASTER_ASSET_CATEGORY', 'MASTER_BUDGET_CATEGORY',
  'MASTER_EXPENSE_CATEGORY', 'MASTER_APPROVAL_MATRIX', 'MASTER_DATA_SOURCE',
  'GA_REQUEST', 'GA_ASSET', 'GA_ASSET_MUTATION', 'GA_MAINTENANCE', 'GA_PROCUREMENT', 'GA_BUDGET',
  'GA_APPROVAL', 'GA_EXPENSE', 'GA_VENDOR', 'GA_DOCUMENTS', 'GA_SOURCE_DATA',
  'AUDIT_LOG', 'ERROR_LOG', 'SYNC_LOG', 'NOTIFICATION_LOG', 'SYSTEM_SETTINGS'
];

/** Pengaturan sistem default (konfigurasi, bukan data operasional). */
var DEFAULT_SETTINGS = [
  ['BUDGET_WARNING_PERCENT', '90', 'Persentase realisasi anggaran untuk notifikasi "mendekati batas".'],
  ['ALLOW_OVER_BUDGET', 'FALSE', 'TRUE = biaya boleh melebihi sisa anggaran (tetap dinotifikasi). FALSE = ditolak sistem.'],
  ['DRIVE_FOLDER_ID', '', 'ID folder Google Drive untuk penyimpanan foto & dokumen. Dibuat otomatis oleh setupDatabase().'],
  ['BACKUP_FOLDER_ID', '', 'ID folder Google Drive untuk backup database. Dibuat otomatis oleh setupDatabase().'],
  ['BACKUP_KEEP', '30', 'Jumlah file backup terakhir yang disimpan.'],
  ['ROLE_PERMISSIONS', '', 'Matriks hak akses per role (JSON). Dikelola dari menu Pengguna > Hak Akses.']
];

/** Aturan Approval Matrix awal. Dapat diubah GA dari menu Master Data > Approval Matrix. */
var DEFAULT_APPROVAL_RULES = [
  { MODULE: 'BUDGET', CATEGORY: '*', MIN_AMOUNT: 0, MAX_AMOUNT: '', STEPS: 'FINANCE>HR>COO', PRIORITY: 100, DESCRIPTION: 'Aturan default anggaran: Finance, HR, lalu COO.' },
  { MODULE: 'PROCUREMENT', CATEGORY: '*', MIN_AMOUNT: 0, MAX_AMOUNT: '', STEPS: 'HR>COO', PRIORITY: 100, DESCRIPTION: 'Aturan default procurement: HR lalu COO.' },
  { MODULE: 'MAINTENANCE', CATEGORY: '*', MIN_AMOUNT: 0, MAX_AMOUNT: '', STEPS: 'HR', PRIORITY: 100, DESCRIPTION: 'Aturan default maintenance: HR.' }
];

function Schema_moduleSheets() {
  var out = {};
  var defs = ModuleEngine.defs();
  Object.keys(defs).forEach(function (k) { out[defs[k].sheet] = ModuleEngine.headersFor(defs[k]); });
  return out;
}

function Schema_allSheets() {
  var all = {};
  var mod = Schema_moduleSheets();
  Object.keys(STATIC_SHEETS).forEach(function (k) { all[k] = STATIC_SHEETS[k]; });
  Object.keys(mod).forEach(function (k) { all[k] = mod[k]; });
  return all;
}

/**
 * Membuat/menyelaraskan seluruh sheet dan header, folder Drive, pengaturan default,
 * aturan approval default, akun GA pertama, serta trigger harian.
 * Jalankan dari editor Apps Script: pilih fungsi setupDatabase lalu klik Run.
 */
function setupDatabase() {
  var started = Date.now();
  var ss = Db.ss();
  var all = Schema_allSheets();
  var report = [];

  if (ss.getName() !== CONFIG.DATABASE_NAME) {
    ss.rename(CONFIG.DATABASE_NAME);
    report.push('File database diberi nama ' + CONFIG.DATABASE_NAME);
  }

  SHEET_ORDER.forEach(function (name, idx) {
    var headers = all[name];
    if (!headers) return;
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name, Math.min(idx, ss.getSheets().length));
      report.push('Sheet dibuat: ' + name);
    }
    var lc = sh.getLastColumn();
    var existing = lc > 0 ? sh.getRange(1, 1, 1, lc).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    var missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
    if (existing.filter(String).length === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else if (missing.length) {
      sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
      report.push('Kolom ditambahkan pada ' + name + ': ' + missing.join(', '));
    }
    var total = Math.max(sh.getLastColumn(), 1);
    sh.getRange(1, 1, 1, total).setFontWeight('bold').setBackground('#00183F').setFontColor('#E3C66F');
    sh.setFrozenRows(1);
  });

  // Hapus "Sheet1" bawaan hanya jika kosong.
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) { ss.deleteSheet(s1); report.push('Sheet1 kosong dihapus'); }
  Db.invalidate();

  // Pengaturan default
  var settingsRows = Db.rows('SYSTEM_SETTINGS');
  DEFAULT_SETTINGS.forEach(function (s) {
    if (!settingsRows.some(function (r) { return r.SETTING_KEY === s[0]; })) {
      Db.insert('SYSTEM_SETTINGS', { SETTING_KEY: s[0], SETTING_VALUE: s[1], DESCRIPTION: s[2], UPDATED_AT: Util.now(), UPDATED_BY: 'SETUP' });
    }
  });
  Db.invalidate();

  // Folder Drive
  ['DRIVE_FOLDER_ID', 'BACKUP_FOLDER_ID'].forEach(function (key) {
    var id = Settings.get(key);
    var ok = false;
    if (id) { try { DriveApp.getFolderById(id); ok = true; } catch (e) { ok = false; } }
    if (!ok) {
      var name = key === 'DRIVE_FOLDER_ID' ? 'AEI_GA_FILES' : 'AEI_GA_BACKUP';
      var folder = DriveApp.createFolder(name);
      Settings.setRaw(key, folder.getId(), 'SETUP');
      report.push('Folder Drive dibuat: ' + name + ' (' + folder.getId() + ')');
    }
  });

  // Approval matrix default (hanya jika masih kosong)
  if (Db.rows('MASTER_APPROVAL_MATRIX').length === 0) {
    Db.withLock(function () {
      DEFAULT_APPROVAL_RULES.forEach(function (r) {
        var rec = {};
        for (var k in r) rec[k] = r[k];
        rec.RULE_ID = Db.nextId('MASTER_APPROVAL_MATRIX', 'RULE_ID', 'MST-APM');
        rec.ACTIVE = 'Ya';
        rec.CREATED_AT = Util.now(); rec.CREATED_BY = 'SETUP'; rec.CREATED_BY_NAME = 'Setup Sistem'; rec.IS_ARCHIVED = false;
        Db.insert('MASTER_APPROVAL_MATRIX', rec);
      });
    });
    report.push('Aturan Approval Matrix default dibuat (dapat diubah oleh GA).');
  }

  // Akun GA pertama
  var users = Db.rows('USERS');
  if (users.length === 0) {
    var tempPass = Auth.generateTempPassword();
    Db.withLock(function () {
      Db.insert('USERS', {
        USER_ID: Db.nextId('USERS', 'USER_ID', 'USR'),
        USERNAME: 'ga.admin',
        FULL_NAME: 'Administrator GA',
        ROLE: 'GA',
        PASSWORD_HASH: Auth.hashPassword(tempPass),
        MUST_CHANGE_PASSWORD: true,
        STATUS: 'Active',
        FAILED_ATTEMPTS: 0,
        CREATED_AT: Util.now(),
        CREATED_BY: 'SETUP'
      });
    });
    report.push('AKUN GA PERTAMA -> username: ga.admin | password sementara: ' + tempPass + ' (wajib diganti saat login pertama)');
  }

  Triggers.install();
  report.push('Trigger harian (pengecekan & backup) terpasang.');

  refreshDaftarLink();
  report.push('Sheet ' + LINK_SHEET + ' (daftar link database, folder, dan Web App) diperbarui.');

  AuditLog.sync('SETUP_DATABASE', 'SUCCESS', report.join(' | '), Date.now() - started, 'SETUP');
  report.forEach(function (l) { Logger.log(l); });
  Logger.log('Setup selesai. Deploy sebagai Web App: Deploy > New deployment > Web app.');
  return report;
}

/** Sheet navigasi berisi link. Bukan tabel data: isinya dibuat ulang setiap refresh. */
var LINK_SHEET = 'DAFTAR_LINK';

var SHEET_INFO = {
  USERS: 'Akun pengguna (password tersimpan sebagai hash)',
  MASTER_OUTLET: 'Master Head Office & cabang',
  MASTER_VENDOR: 'Master vendor',
  MASTER_ASSET_CATEGORY: 'Master kategori aset',
  MASTER_BUDGET_CATEGORY: 'Master kategori anggaran',
  MASTER_EXPENSE_CATEGORY: 'Master kategori biaya',
  MASTER_APPROVAL_MATRIX: 'Aturan urutan persetujuan',
  MASTER_DATA_SOURCE: 'Daftar link spreadsheet sumber data',
  GA_REQUEST: 'Permintaan GA',
  GA_ASSET: 'Data aset',
  GA_ASSET_MUTATION: 'Riwayat mutasi aset',
  GA_MAINTENANCE: 'Maintenance & perbaikan',
  GA_PROCUREMENT: 'Pengadaan',
  GA_BUDGET: 'Pengajuan & realisasi anggaran',
  GA_APPROVAL: 'Riwayat persetujuan',
  GA_EXPENSE: 'Biaya operasional GA',
  GA_VENDOR: 'Evaluasi vendor',
  GA_DOCUMENTS: 'Daftar dokumen/lampiran di Google Drive',
  GA_SOURCE_DATA: 'Data hasil sinkronisasi dari spreadsheet sumber',
  AUDIT_LOG: 'Log aktivitas pengguna',
  ERROR_LOG: 'Log error sistem',
  SYNC_LOG: 'Log sinkronisasi, backup, dan pekerjaan terjadwal',
  NOTIFICATION_LOG: 'Notifikasi',
  SYSTEM_SETTINGS: 'Pengaturan sistem'
};

function linkFormula_(url, label) {
  return '=HYPERLINK("' + String(url).replace(/"/g, '""') + '","' + String(label).replace(/"/g, '""') + '")';
}

/**
 * Membuat/memperbarui sheet DAFTAR_LINK: link ke setiap sheet database, folder Drive,
 * file backup terbaru, editor Apps Script, dan URL Web App (setelah deploy).
 * Aman dijalankan kapan saja dari editor; juga dijalankan oleh setupDatabase() dan job harian.
 */
function refreshDaftarLink() {
  var ss = Db.ss();
  var base = 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit#gid=';
  var rows = [];
  var webUrl = '';
  try { webUrl = ScriptApp.getService().getUrl() || ''; } catch (e) { webUrl = ''; }
  rows.push(['APLIKASI', 'Dashboard GA (Web App)', webUrl ? 'Link untuk pengguna dashboard' : 'Belum ada: deploy Web App lalu jalankan refreshDaftarLink()', webUrl ? linkFormula_(webUrl, 'Buka dashboard') : '-']);
  var scriptId = '';
  try { scriptId = ScriptApp.getScriptId(); } catch (e) { scriptId = ''; }
  if (scriptId) rows.push(['APLIKASI', 'Editor Apps Script', 'Kode backend (khusus pemilik script)', linkFormula_('https://script.google.com/d/' + scriptId + '/edit', 'Buka editor')]);

  [['DRIVE_FOLDER_ID', 'Folder dokumen GA', 'Lampiran, foto, nota, dan bukti dari dashboard'],
   ['BACKUP_FOLDER_ID', 'Folder backup', 'Salinan harian database']].forEach(function (f) {
    var id = Settings.get(f[0]);
    rows.push(['GOOGLE DRIVE', f[1], f[2], id ? linkFormula_('https://drive.google.com/drive/folders/' + id, 'Buka folder') : '-']);
  });
  var backupId = Settings.get('BACKUP_FOLDER_ID');
  if (backupId) {
    try {
      var latest = null, it = DriveApp.getFolderById(backupId).getFiles();
      while (it.hasNext()) { var f = it.next(); if (!latest || f.getDateCreated() > latest.getDateCreated()) latest = f; }
      if (latest) rows.push(['GOOGLE DRIVE', 'Backup terbaru', latest.getName(), linkFormula_('https://docs.google.com/spreadsheets/d/' + latest.getId() + '/edit', 'Buka backup')]);
    } catch (e) { /* folder tidak dapat dibaca: lewati */ }
  }

  DataSource.linkRows().forEach(function (s) {
    rows.push(['SUMBER DATA', s.name, s.info, linkFormula_(s.url, 'Buka spreadsheet sumber')]);
  });

  SHEET_ORDER.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    var count = Math.max(sh.getLastRow() - 1, 0);
    rows.push(['DATABASE', name, (SHEET_INFO[name] || '') + ' – ' + count + ' baris', linkFormula_(base + sh.getSheetId(), 'Buka sheet')]);
  });

  var sheet = ss.getSheetByName(LINK_SHEET);
  if (!sheet) sheet = ss.insertSheet(LINK_SHEET, 0);
  sheet.clear();
  var header = [['KATEGORI', 'NAMA', 'KETERANGAN', 'LINK']];
  sheet.getRange(1, 1, 1, 4).setValues(header).setFontWeight('bold').setBackground('#00183F').setFontColor('#E3C66F');
  sheet.getRange(2, 1, rows.length, 4).setValues(rows);
  sheet.getRange(rows.length + 3, 1).setValue('Diperbarui: ' + Util.now() + ' WIB. Sheet ini dibuat otomatis; perubahan manual akan tertimpa.');
  sheet.setFrozenRows(1);
  return rows.length;
}

/**
 * Darurat: membuat ulang password sementara untuk akun GA tertentu (dijalankan dari editor oleh pemilik script).
 * Contoh: resetGaPasswordFromEditor('ga.admin')
 */
function resetGaPasswordFromEditor(username) {
  var u = Db.findBy('USERS', 'USERNAME', String(username || 'ga.admin').toLowerCase());
  if (!u) throw new Error('Username tidak ditemukan.');
  var temp = Auth.generateTempPassword();
  Db.withLock(function () {
    Db.updateById('USERS', 'USER_ID', u.USER_ID, {
      PASSWORD_HASH: Auth.hashPassword(temp), MUST_CHANGE_PASSWORD: true, STATUS: 'Active', FAILED_ATTEMPTS: 0,
      UPDATED_AT: Util.now(), UPDATED_BY: 'SCRIPT_OWNER'
    });
  });
  AuditLog.write(null, 'RESET_PASSWORD_EDITOR', 'users', u.USER_ID, 'Reset password oleh pemilik script dari editor');
  Logger.log('Password sementara untuk ' + u.USERNAME + ': ' + temp);
}
