/**
 * DASHBOARD GENERAL AFFAIRS - AMANI EMAS INDONESIA
 * Code.gs : konfigurasi, entry point Web App, dan router API.
 *
 * Seluruh permintaan dari browser masuk melalui satu fungsi `api()`.
 * Setiap aksi divalidasi di server: sesi, status akun, dan hak akses (RBAC).
 * Browser tidak pernah mengakses Google Sheets secara langsung.
 */

var CONFIG = {
  APP_NAME: 'DASHBOARD GENERAL AFFAIRS',
  COMPANY_NAME: 'AMANI EMAS INDONESIA',
  // Spreadsheet master database GA (AEI_DATABASE_GENERAL_AFFAIRS).
  SPREADSHEET_ID: '1frM45BkIUU8PXFXiGM3VNOvT_ob18GzkZ1E9Mcw20yM',
  DATABASE_NAME: 'AEI_DATABASE_GENERAL_AFFAIRS',
  TIMEZONE: 'Asia/Jakarta',
  SESSION_TIMEOUT_MINUTES: 30,      // timeout karena tidak ada aktivitas
  SESSION_MAX_HOURS: 12,            // batas maksimal satu sesi
  MAX_FAILED_LOGIN: 5,              // akun terkunci setelah N kali gagal
  PASSWORD_MIN_LENGTH: 8,
  PBKDF2_ITERATIONS: 5000,
  MAX_UPLOAD_MB: 5,
  LOCK_TIMEOUT_MS: 20000
};

/** Entry point Web App. */
function doGet(e) {
  var t = HtmlService.createTemplateFromFile('Index');
  t.appName = CONFIG.APP_NAME;
  t.companyName = CONFIG.COMPANY_NAME;
  return t.evaluate()
    .setTitle('Dashboard General Affairs - Amani Emas Indonesia')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Menyisipkan file HTML parsial ke dalam template. */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Error yang aman ditampilkan ke pengguna. */
function AppError(message, code) {
  this.name = 'AppError';
  this.message = message;
  this.code = code || 'APP_ERROR';
}
AppError.prototype = Object.create(Error.prototype);

/**
 * Daftar aksi API. `auth: false` berarti boleh tanpa sesi.
 * `allowMustChange: true` berarti boleh dipanggil saat pengguna wajib ganti password.
 * Pemeriksaan hak akses spesifik dilakukan di dalam masing-masing handler.
 */
var API_ACTIONS = {
  'auth.login':            { auth: false, fn: function (c, p) { return Auth.login(p); } },
  'auth.logout':           { allowMustChange: true, fn: function (c, p) { return Auth.logout(c); } },
  'auth.changePassword':   { allowMustChange: true, fn: function (c, p) { return Auth.changePassword(c, p); } },
  'auth.me':               { allowMustChange: true, fn: function (c, p) { return Auth.me(c); } },
  'app.bootstrap':         { fn: function (c, p) { return App_bootstrap(c); } },
  'app.lookups':           { fn: function (c, p) { return Lookups.getAll(c); } },

  'module.list':           { fn: function (c, p) { return ModuleEngine.list(c, p); } },
  'module.get':            { fn: function (c, p) { return ModuleEngine.get(c, p); } },
  'module.create':         { fn: function (c, p) { return ModuleEngine.create(c, p); } },
  'module.update':         { fn: function (c, p) { return ModuleEngine.update(c, p); } },
  'module.archive':        { fn: function (c, p) { return ModuleEngine.archive(c, p); } },
  'module.restore':        { fn: function (c, p) { return ModuleEngine.restore(c, p); } },
  'module.setStatus':      { fn: function (c, p) { return ModuleEngine.setStatus(c, p); } },

  'asset.mutate':          { fn: function (c, p) { return AssetManagement.mutate(c, p); } },
  'asset.history':         { fn: function (c, p) { return AssetManagement.history(c, p); } },
  'maintenance.progress':  { fn: function (c, p) { return Maintenance.updateProgress(c, p); } },
  'procurement.receive':   { fn: function (c, p) { return Procurement.receive(c, p); } },
  'budget.summary':        { fn: function (c, p) { return BudgetManagement.summary(c, p); } },
  'budget.history':        { fn: function (c, p) { return BudgetManagement.history(c, p); } },
  'vendor.detail':         { fn: function (c, p) { return VendorManagement.detail(c, p); } },
  'vendor.evaluate':       { fn: function (c, p) { return VendorManagement.evaluate(c, p); } },
  'expense.report':        { fn: function (c, p) { return ExpenseTracking.report(c, p); } },

  'approval.submit':       { fn: function (c, p) { return Approval.submit(c, p); } },
  'approval.decide':       { fn: function (c, p) { return Approval.decide(c, p); } },
  'approval.pending':      { fn: function (c, p) { return Approval.pending(c, p); } },
  'approval.history':      { fn: function (c, p) { return Approval.history(c, p); } },

  'source.test':           { fn: function (c, p) { return DataSource.testConnection(c, p); } },
  'source.sync':           { fn: function (c, p) { return DataSource.sync(c, p); } },
  'source.syncAll':        { fn: function (c, p) { return DataSource.syncAll(c, p); } },
  'source.data':           { fn: function (c, p) { return DataSource.data(c, p); } },
  'source.summary':        { fn: function (c, p) { return DataSource.summary(c, p); } },
  'dashboard.overview':    { fn: function (c, p) { return Dashboard.overview(c, p); } },
  'report.generate':       { fn: function (c, p) { return Reporting.generate(c, p); } },
  'report.monitoring':     { fn: function (c, p) { return Reporting.monitoring(c, p); } },

  'doc.get':               { fn: function (c, p) { return Documents.get(c, p); } },

  'notif.list':            { allowMustChange: true, fn: function (c, p) { return Notification.listForUser(c, p); } },
  'notif.read':            { fn: function (c, p) { return Notification.markRead(c, p); } },
  'notif.readAll':         { fn: function (c, p) { return Notification.markAllRead(c, p); } },

  'audit.list':            { fn: function (c, p) { return AuditLog.list(c, p); } },
  'errorlog.list':         { fn: function (c, p) { return AuditLog.listErrors(c, p); } },
  'synclog.list':          { fn: function (c, p) { return AuditLog.listSync(c, p); } },

  'users.list':            { fn: function (c, p) { return UserManagement.list(c, p); } },
  'users.create':          { fn: function (c, p) { return UserManagement.create(c, p); } },
  'users.update':          { fn: function (c, p) { return UserManagement.update(c, p); } },
  'users.resetPassword':   { fn: function (c, p) { return UserManagement.resetPassword(c, p); } },
  'users.setStatus':       { fn: function (c, p) { return UserManagement.setStatus(c, p); } },
  'users.activity':        { fn: function (c, p) { return UserManagement.activity(c, p); } },
  'perm.get':              { fn: function (c, p) { return Permissions.getMatrix(c); } },
  'perm.save':             { fn: function (c, p) { return Permissions.saveMatrix(c, p); } },

  'system.settings':       { fn: function (c, p) { return Settings.list(c); } },
  'system.saveSetting':    { fn: function (c, p) { return Settings.save(c, p); } },
  'system.backup':         { fn: function (c, p) { return Triggers.backupNow(c); } }
};

/**
 * Router API tunggal yang dipanggil dari browser melalui google.script.run.
 * @param {{token:string, action:string, payload:Object}} req
 * @return {{ok:boolean, data?:*, error?:string, code?:string}}
 */
function api(req) {
  req = req || {};
  var action = String(req.action || '');
  var def = API_ACTIONS[action];
  var ctx = null;
  try {
    if (!def) throw new AppError('Aksi tidak dikenal.', 'BAD_ACTION');
    if (def.auth !== false) {
      ctx = Auth.requireSession(req.token);
      if (ctx.user.MUST_CHANGE_PASSWORD === true && !def.allowMustChange) {
        throw new AppError('Anda wajib mengganti password terlebih dahulu.', 'MUST_CHANGE_PASSWORD');
      }
    }
    var payload = req.payload && typeof req.payload === 'object' ? req.payload : {};
    var data = def.fn(ctx, payload);
    return { ok: true, data: Util.toClient(data) };
  } catch (err) {
    if (err && err.name === 'AppError') {
      return { ok: false, error: err.message, code: err.code };
    }
    var errorId = AuditLog.error(ctx, action, err, req.payload);
    return {
      ok: false,
      code: 'SERVER_ERROR',
      error: 'Terjadi kesalahan sistem. Silakan coba lagi atau hubungi GA. (Kode error: ' + errorId + ')'
    };
  }
}

/** Data awal setelah login: profil, hak akses, menu, skema modul, lookup, pengaturan tampilan. */
function App_bootstrap(ctx) {
  return {
    appName: CONFIG.APP_NAME,
    companyName: CONFIG.COMPANY_NAME,
    user: Auth.publicUser(ctx.user),
    permissions: ctx.perms,
    modules: ModuleEngine.schemas(ctx),
    lookups: Lookups.getAll(ctx),
    sessionTimeoutMinutes: CONFIG.SESSION_TIMEOUT_MINUTES
  };
}
