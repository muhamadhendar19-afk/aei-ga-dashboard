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
  SYNC_LOG: ['SYNC_ID', 'TIMESTAMP', 'PROCESS', 'STATUS', 'DETAIL', 'DURATION_MS', 'TRIGGERED_BY'],
  NOTIFICATION_LOG: ['NOTIF_ID', 'CREATED_AT', 'TARGET_USER_ID', 'TARGET_ROLE', 'TYPE', 'TITLE', 'MESSAGE',
    'MODULE', 'REF_ID', 'READ_BY', 'DEDUPE_KEY'],
  SYSTEM_SETTINGS: ['SETTING_KEY', 'SETTING_VALUE', 'DESCRIPTION', 'UPDATED_AT', 'UPDATED_BY']
};

/** Urutan sheet di file database. */
var SHEET_ORDER = [
  'USERS', 'MASTER_OUTLET', 'MASTER_VENDOR', 'MASTER_ASSET_CATEGORY', 'MASTER_BUDGET_CATEGORY',
  'MASTER_EXPENSE_CATEGORY', 'MASTER_APPROVAL_MATRIX',
  'GA_REQUEST', 'GA_ASSET', 'GA_ASSET_MUTATION', 'GA_MAINTENANCE', 'GA_PROCUREMENT', 'GA_BUDGET',
  'GA_APPROVAL', 'GA_EXPENSE', 'GA_VENDOR', 'GA_DOCUMENTS',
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

  AuditLog.sync('SETUP_DATABASE', 'SUCCESS', report.join(' | '), Date.now() - started, 'SETUP');
  report.forEach(function (l) { Logger.log(l); });
  Logger.log('Setup selesai. Deploy sebagai Web App: Deploy > New deployment > Web app.');
  return report;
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
