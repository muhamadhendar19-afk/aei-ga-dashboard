/**
 * Permissions.gs : Role-Based Access Control (RBAC).
 * Hak akses = matriks role (default di bawah, dapat diubah GA dan disimpan di SYSTEM_SETTINGS.ROLE_PERMISSIONS)
 *           + izin tambahan eksplisit per pengguna (kolom USERS.EXTRA_PERMISSIONS, contoh: "asset.create,approval.finance").
 * Semua pemeriksaan dilakukan di server. Hak melihat tidak otomatis memberi hak mengubah.
 */
var Permissions = (function () {
  var ROLES = ['COO', 'HR', 'ADMIN', 'GA'];
  var ACTIONS = ['view', 'create', 'update', 'archive', 'approve', 'export'];
  var MODULES = [
    { key: 'dashboard', label: 'Dashboard Overview' },
    { key: 'request', label: 'Permintaan GA' },
    { key: 'asset', label: 'Asset Management' },
    { key: 'maintenance', label: 'Maintenance Management' },
    { key: 'procurement', label: 'Procurement Management' },
    { key: 'budget', label: 'Budget Management' },
    { key: 'vendor', label: 'Vendor Management' },
    { key: 'expense', label: 'Expense Tracking' },
    { key: 'master', label: 'Master Data' },
    { key: 'source', label: 'Sumber Data Spreadsheet' },
    { key: 'report', label: 'Monitoring & Reporting' },
    { key: 'audit', label: 'Audit Log & System Log' },
    { key: 'users', label: 'User & Account Management' }
  ];
  /** Izin khusus di luar matriks modul. */
  var SPECIAL = [
    { key: 'approval.finance', label: 'Approver tahap FINANCE (pemeriksaan anggaran & ketersediaan dana)' }
  ];

  function defaults() {
    var m = {};
    var all = MODULES.map(function (x) { return x.key; });
    function set(role, mods, acts) { mods.forEach(function (k) { m[role][k] = acts.slice(); }); }
    ROLES.forEach(function (r) { m[r] = {}; });
    // GA: pengelola utama, seluruh modul. GA hanya dapat approve bila menjadi tahap pada Approval Matrix.
    set('GA', all, ACTIONS);
    // COO: lihat semua + audit log, approve sesuai matriks, export laporan.
    set('COO', all.filter(function (k) { return k !== 'users'; }), ['view', 'export']);
    ['budget', 'procurement', 'maintenance'].forEach(function (k) { m.COO[k].push('approve'); });
    // HR: lihat semua modul GA, approve sesuai matriks, export laporan (tanpa audit log & user management).
    set('HR', all.filter(function (k) { return k !== 'users' && k !== 'audit'; }), ['view', 'export']);
    ['budget', 'procurement', 'maintenance'].forEach(function (k) { m.HR[k].push('approve'); });
    // ADMIN: hanya melihat (tanpa ubah/hapus/approve) kecuali diberi izin tambahan eksplisit.
    set('ADMIN', all.filter(function (k) { return k !== 'users' && k !== 'audit'; }), ['view', 'export']);
    return m;
  }

  function matrix() {
    var m = defaults();
    var raw = Settings.get('ROLE_PERMISSIONS');
    if (raw) {
      try {
        var saved = JSON.parse(raw);
        ROLES.forEach(function (r) {
          if (!saved[r]) return;
          MODULES.forEach(function (mod) {
            if (Array.isArray(saved[r][mod.key])) {
              m[r][mod.key] = saved[r][mod.key].filter(function (a) { return ACTIONS.indexOf(a) > -1; });
            }
          });
        });
      } catch (e) { /* JSON rusak -> gunakan default */ }
    }
    // Pengaman: GA selalu memegang penuh User Management agar sistem tidak terkunci.
    m.GA.users = ACTIONS.slice();
    return m;
  }

  /** Daftar izin efektif pengguna dalam bentuk {"asset.view":true, ...}. */
  function forUser(u) {
    var m = matrix();
    var out = {};
    var rolePerms = m[u.ROLE] || {};
    Object.keys(rolePerms).forEach(function (mod) { rolePerms[mod].forEach(function (a) { out[mod + '.' + a] = true; }); });
    String(u.EXTRA_PERMISSIONS || '').split(',').forEach(function (p) {
      p = p.trim();
      if (/^[a-z]+\.[a-z]+$/.test(p)) out[p] = true;
    });
    return out;
  }

  function has(ctx, perm) { return !!(ctx && ctx.perms && ctx.perms[perm]); }

  function require(ctx, perm, msg) {
    if (!has(ctx, perm)) {
      AuditLog.write(ctx, 'ACCESS_DENIED', perm.split('.')[0], '', 'Ditolak: ' + perm);
      throw new AppError(msg || 'Anda tidak memiliki hak akses untuk tindakan ini.', 'FORBIDDEN');
    }
  }

  function getMatrix(ctx) {
    require(ctx, 'users.view');
    return { roles: ROLES, actions: ACTIONS, modules: MODULES, special: SPECIAL, matrix: matrix(), defaults: defaults() };
  }

  function saveMatrix(ctx, p) {
    require(ctx, 'users.update');
    var input = p.matrix || {};
    var clean = {};
    ROLES.forEach(function (r) {
      clean[r] = {};
      MODULES.forEach(function (mod) {
        var acts = (input[r] && Array.isArray(input[r][mod.key])) ? input[r][mod.key] : [];
        clean[r][mod.key] = acts.filter(function (a) { return ACTIONS.indexOf(a) > -1; });
      });
    });
    clean.GA.users = ACTIONS.slice();
    var before = Settings.get('ROLE_PERMISSIONS');
    Settings.setRaw('ROLE_PERMISSIONS', JSON.stringify(clean), ctx.user.USER_ID);
    AuditLog.write(ctx, 'UPDATE_ROLE_PERMISSIONS', 'users', 'ROLE_PERMISSIONS', { before: before ? 'custom' : 'default', after: clean });
    return matrix();
  }

  return { ROLES: ROLES, ACTIONS: ACTIONS, MODULES: MODULES, SPECIAL: SPECIAL, forUser: forUser, has: has, require: require, getMatrix: getMatrix, saveMatrix: saveMatrix, defaults: defaults };
})();

/** Pengaturan sistem (SYSTEM_SETTINGS). */
var Settings = (function () {
  var EDITABLE = ['BUDGET_WARNING_PERCENT', 'ALLOW_OVER_BUDGET', 'DRIVE_FOLDER_ID', 'BACKUP_FOLDER_ID', 'BACKUP_KEEP'];
  function get(key) {
    var r = Db.findBy('SYSTEM_SETTINGS', 'SETTING_KEY', key);
    return r ? Util.str(r.SETTING_VALUE) : '';
  }
  function setRaw(key, value, by) {
    return Db.withLock(function () {
      var r = Db.findBy('SYSTEM_SETTINGS', 'SETTING_KEY', key);
      if (r) return Db.updateById('SYSTEM_SETTINGS', 'SETTING_KEY', key, { SETTING_VALUE: value, UPDATED_AT: Util.now(), UPDATED_BY: by });
      return Db.insert('SYSTEM_SETTINGS', { SETTING_KEY: key, SETTING_VALUE: value, UPDATED_AT: Util.now(), UPDATED_BY: by });
    });
  }
  function list(ctx) {
    Permissions.require(ctx, 'users.view');
    return Db.rows('SYSTEM_SETTINGS').filter(function (r) { return EDITABLE.indexOf(r.SETTING_KEY) > -1; });
  }
  function save(ctx, p) {
    Permissions.require(ctx, 'users.update');
    var key = Util.str(p.key), value = Util.str(p.value);
    if (EDITABLE.indexOf(key) === -1) throw new AppError('Pengaturan tidak dapat diubah.', 'VALIDATION');
    if (key === 'BUDGET_WARNING_PERCENT' && !(Util.num(value) > 0 && Util.num(value) <= 100)) throw new AppError('Persentase harus 1-100.', 'VALIDATION');
    if (key === 'ALLOW_OVER_BUDGET' && ['TRUE', 'FALSE'].indexOf(value.toUpperCase()) === -1) throw new AppError('Nilai harus TRUE atau FALSE.', 'VALIDATION');
    if (key === 'BACKUP_KEEP' && !(Util.num(value) >= 1)) throw new AppError('Minimal 1.', 'VALIDATION');
    var before = get(key);
    setRaw(key, key === 'ALLOW_OVER_BUDGET' ? value.toUpperCase() : value, ctx.user.USER_ID);
    AuditLog.write(ctx, 'UPDATE_SETTING', 'system', key, { before: before, after: value });
    return list(ctx);
  }
  return { get: get, setRaw: setRaw, list: list, save: save };
})();
