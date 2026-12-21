/**
 * Triggers.gs : tugas terjadwal harian (pengecekan maintenance terlambat, sinkronisasi anggaran, backup database).
 */
var Triggers = (function () {
  function install() {
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyJob') ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(5).inTimezone(CONFIG.TIMEZONE).create();
  }

  function backup(by) {
    var started = Date.now();
    try {
      var folderId = Settings.get('BACKUP_FOLDER_ID');
      if (!folderId) throw new Error('BACKUP_FOLDER_ID belum diatur');
      var folder = DriveApp.getFolderById(folderId);
      var name = CONFIG.DATABASE_NAME + '_BACKUP_' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMdd_HHmm');
      var copy = DriveApp.getFileById(CONFIG.SPREADSHEET_ID).makeCopy(name, folder);
      var keep = Util.num(Settings.get('BACKUP_KEEP')) || 30;
      var files = [], it = folder.getFiles();
      while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf(CONFIG.DATABASE_NAME + '_BACKUP_') === 0) files.push(f); }
      files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
      var removed = 0;
      files.slice(keep).forEach(function (f) { f.setTrashed(true); removed++; });
      AuditLog.sync('BACKUP_DATABASE', 'SUCCESS', name + ' (' + copy.getId() + '); backup lama dibuang: ' + removed, Date.now() - started, by);
      return { name: name, fileId: copy.getId() };
    } catch (e) {
      AuditLog.sync('BACKUP_DATABASE', 'FAILED', String(e.message || e), Date.now() - started, by);
      throw e;
    }
  }

  function backupNow(ctx) {
    Permissions.require(ctx, 'users.update', 'Hanya GA yang dapat menjalankan backup.');
    try {
      var r = backup(ctx.user.USERNAME);
      AuditLog.write(ctx, 'BACKUP_DATABASE', 'system', r.fileId, r.name);
      return r;
    } catch (e) {
      throw new AppError('Backup gagal: ' + (e.message || e), 'BACKUP_FAILED');
    }
  }

  function syncBudgets() {
    var n = 0;
    Db.rows('GA_BUDGET').forEach(function (b) {
      if (!Util.bool(b.IS_ARCHIVED) && (b.STATUS === 'Approved' || b.STATUS === 'Completed')) { BudgetManagement.recalc(null, b.BUDGET_ID); n++; }
    });
    return n;
  }

  return { install: install, backup: backup, backupNow: backupNow, syncBudgets: syncBudgets };
})();

/** Handler trigger harian. */
function dailyJob() {
  var started = Date.now();
  try {
    var overdue = Maintenance.checkOverdue();
    var budgets = Triggers.syncBudgets();
    AuditLog.sync('DAILY_CHECK', 'SUCCESS', 'Maintenance terlambat: ' + overdue + '; anggaran disinkronkan: ' + budgets, Date.now() - started, 'TRIGGER');
  } catch (e) {
    AuditLog.sync('DAILY_CHECK', 'FAILED', String(e.message || e), Date.now() - started, 'TRIGGER');
    AuditLog.error(null, 'dailyJob', e, {});
  }
  try {
    var src = DataSource.syncAllInternal(null, 'TRIGGER');
    AuditLog.sync('SYNC_ALL_SOURCES', src.failed ? 'PARTIAL' : 'SUCCESS', 'Sumber data diproses ' + src.processed + '/' + src.total + ', gagal ' + src.failed, Date.now() - started, 'TRIGGER');
  } catch (e4) { AuditLog.error(null, 'syncAllSources', e4, {}); }
  try { Triggers.backup('TRIGGER'); } catch (e2) { AuditLog.error(null, 'backup', e2, {}); }
  try { refreshDaftarLink(); } catch (e3) { AuditLog.error(null, 'refreshDaftarLink', e3, {}); }
}
