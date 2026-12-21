/**
 * UserManagement.gs : pengelolaan akun (khusus GA) - create user, role, reset password, status akun, aktivitas.
 * Semua aktivitas dicatat ke AUDIT_LOG.
 */
var UserManagement = (function () {
  var STATUSES = ['Active', 'Inactive', 'Locked'];

  function validExtra(str) {
    var valid = {};
    Permissions.MODULES.forEach(function (m) { Permissions.ACTIONS.forEach(function (a) { valid[m.key + '.' + a] = true; }); });
    Permissions.SPECIAL.forEach(function (s) { valid[s.key] = true; });
    var list = (Array.isArray(str) ? str : String(str || '').split(',')).map(function (x) { return Util.str(x); }).filter(String);
    list.forEach(function (x) { if (!valid[x]) throw new AppError('Izin tambahan tidak dikenal: ' + x, 'VALIDATION'); });
    return list.filter(function (v, i) { return list.indexOf(v) === i; }).join(',');
  }

  function list(ctx, p) {
    Permissions.require(ctx, 'users.view');
    var q = Util.str(p.search).toLowerCase();
    return Db.rows('USERS').filter(function (u) {
      if (p.role && u.ROLE !== p.role) return false;
      if (p.status && u.STATUS !== p.status) return false;
      if (!q) return true;
      return [u.USERNAME, u.FULL_NAME, u.EMAIL, u.USER_ID].some(function (v) { return String(v || '').toLowerCase().indexOf(q) > -1; });
    }).map(Auth.publicUser);
  }

  function validateProfile(p) {
    var o = {
      FULL_NAME: Util.str(p.FULL_NAME), EMAIL: Util.str(p.EMAIL), PHONE: Util.str(p.PHONE),
      ROLE: Util.str(p.ROLE), OUTLET_ID: Util.str(p.OUTLET_ID)
    };
    if (!o.FULL_NAME || o.FULL_NAME.length > 100) throw new AppError('Nama lengkap wajib diisi (maks. 100 karakter).', 'VALIDATION');
    if (Permissions.ROLES.indexOf(o.ROLE) === -1) throw new AppError('Role tidak valid.', 'VALIDATION');
    if (o.EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.EMAIL)) throw new AppError('Email tidak valid.', 'VALIDATION');
    if (o.PHONE && !/^[0-9+\-() ]{6,20}$/.test(o.PHONE)) throw new AppError('Nomor telepon tidak valid.', 'VALIDATION');
    if (o.OUTLET_ID && !Lookups.raw().outlet.some(function (x) { return x.id === o.OUTLET_ID; })) throw new AppError('Outlet tidak valid.', 'VALIDATION');
    return o;
  }

  function create(ctx, p) {
    Permissions.require(ctx, 'users.create');
    var username = Util.str(p.USERNAME).toLowerCase();
    if (!/^[a-z0-9._-]{4,40}$/.test(username)) throw new AppError('Username 4-40 karakter: huruf kecil, angka, titik, garis bawah, atau strip.', 'VALIDATION');
    var prof = validateProfile(p);
    var extra = validExtra(p.EXTRA_PERMISSIONS);
    var temp = Auth.generateTempPassword();
    var rec = Db.withLock(function () {
      if (Db.findBy('USERS', 'USERNAME', username)) throw new AppError('Username sudah digunakan.', 'VALIDATION');
      var u = {
        USER_ID: Db.nextId('USERS', 'USER_ID', 'USR'), USERNAME: username, FULL_NAME: prof.FULL_NAME, EMAIL: prof.EMAIL, PHONE: prof.PHONE,
        ROLE: prof.ROLE, OUTLET_ID: prof.OUTLET_ID, PASSWORD_HASH: Auth.hashPassword(temp), MUST_CHANGE_PASSWORD: true,
        STATUS: 'Active', FAILED_ATTEMPTS: 0, EXTRA_PERMISSIONS: extra, CREATED_AT: Util.now(), CREATED_BY: ctx.user.USER_ID
      };
      Db.insert('USERS', u);
      return u;
    });
    AuditLog.write(ctx, 'CREATE_USER', 'users', rec.USER_ID, { username: username, role: rec.ROLE, extra: extra });
    return { user: Auth.publicUser(rec), tempPassword: temp };
  }

  function update(ctx, p) {
    Permissions.require(ctx, 'users.update');
    var prof = validateProfile(p);
    var extra = validExtra(p.EXTRA_PERMISSIONS);
    var res = Db.withLock(function () {
      var u = Db.findBy('USERS', 'USER_ID', Util.str(p.USER_ID));
      if (!u) throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND');
      if (u.USER_ID === ctx.user.USER_ID && prof.ROLE !== 'GA') throw new AppError('Anda tidak dapat menurunkan role akun Anda sendiri.', 'VALIDATION');
      if (u.ROLE === 'GA' && prof.ROLE !== 'GA') ensureAnotherActiveGa(u.USER_ID);
      var ch = { FULL_NAME: prof.FULL_NAME, EMAIL: prof.EMAIL, PHONE: prof.PHONE, ROLE: prof.ROLE, OUTLET_ID: prof.OUTLET_ID, EXTRA_PERMISSIONS: extra, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID };
      return { old: u, rec: Db.updateById('USERS', 'USER_ID', u.USER_ID, ch) };
    });
    if (res.old.ROLE !== res.rec.ROLE) AuditLog.write(ctx, 'CHANGE_ROLE', 'users', res.rec.USER_ID, { from: res.old.ROLE, to: res.rec.ROLE });
    if (String(res.old.EXTRA_PERMISSIONS || '') !== String(res.rec.EXTRA_PERMISSIONS || '')) AuditLog.write(ctx, 'CHANGE_PERMISSIONS', 'users', res.rec.USER_ID, { from: res.old.EXTRA_PERMISSIONS, to: res.rec.EXTRA_PERMISSIONS });
    AuditLog.write(ctx, 'UPDATE_USER', 'users', res.rec.USER_ID, { name: res.rec.FULL_NAME, email: res.rec.EMAIL, outlet: res.rec.OUTLET_ID });
    return Auth.publicUser(res.rec);
  }

  function ensureAnotherActiveGa(exceptId) {
    var others = Db.rows('USERS').filter(function (x) { return x.ROLE === 'GA' && x.STATUS === 'Active' && x.USER_ID !== exceptId; });
    if (!others.length) throw new AppError('Harus ada minimal satu akun GA aktif lainnya.', 'VALIDATION');
  }

  function resetPassword(ctx, p) {
    Permissions.require(ctx, 'users.update');
    var temp = Auth.generateTempPassword();
    var u = Db.withLock(function () {
      var x = Db.findBy('USERS', 'USER_ID', Util.str(p.USER_ID));
      if (!x) throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND');
      return Db.updateById('USERS', 'USER_ID', x.USER_ID, { PASSWORD_HASH: Auth.hashPassword(temp), MUST_CHANGE_PASSWORD: true, FAILED_ATTEMPTS: 0, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID });
    });
    AuditLog.write(ctx, 'RESET_PASSWORD', 'users', u.USER_ID, 'Password direset; wajib ganti saat login berikutnya');
    return { user: Auth.publicUser(u), tempPassword: temp };
  }

  function setStatus(ctx, p) {
    Permissions.require(ctx, 'users.update');
    var status = Util.str(p.STATUS);
    if (STATUSES.indexOf(status) === -1) throw new AppError('Status tidak valid.', 'VALIDATION');
    var res = Db.withLock(function () {
      var x = Db.findBy('USERS', 'USER_ID', Util.str(p.USER_ID));
      if (!x) throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND');
      if (x.USER_ID === ctx.user.USER_ID && status !== 'Active') throw new AppError('Anda tidak dapat menonaktifkan akun Anda sendiri.', 'VALIDATION');
      if (x.ROLE === 'GA' && status !== 'Active') ensureAnotherActiveGa(x.USER_ID);
      var ch = { STATUS: status, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID };
      if (status === 'Active') ch.FAILED_ATTEMPTS = 0;
      return { old: x, rec: Db.updateById('USERS', 'USER_ID', x.USER_ID, ch) };
    });
    var action = status === 'Active' ? (res.old.STATUS === 'Locked' ? 'UNLOCK_ACCOUNT' : 'ACTIVATE_ACCOUNT') : (status === 'Locked' ? 'LOCK_ACCOUNT' : 'DEACTIVATE_ACCOUNT');
    AuditLog.write(ctx, action, 'users', res.rec.USER_ID, { from: res.old.STATUS, to: status, reason: Util.str(p.reason).slice(0, 500) });
    if (status === 'Inactive') {
      Notification.notify({ role: 'GA', type: 'ACCOUNT_DEACTIVATED', title: 'Akun dinonaktifkan', message: 'Akun ' + res.rec.USERNAME + ' (' + res.rec.ROLE + ') dinonaktifkan oleh ' + ctx.user.USERNAME + '.', module: 'users', refId: res.rec.USER_ID });
    }
    return Auth.publicUser(res.rec);
  }

  /** Riwayat aktivitas akun: login, perubahan role, reset password, aktivasi/nonaktivasi. */
  function activity(ctx, p) {
    Permissions.require(ctx, 'users.view');
    var id = Util.str(p.USER_ID);
    var u = Db.findBy('USERS', 'USER_ID', id);
    if (!u) throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND');
    var rows = Db.rows('AUDIT_LOG').filter(function (r) { return r.REF_ID === id || r.USER_ID === id; })
      .sort(function (a, b) { return String(b.TIMESTAMP).localeCompare(String(a.TIMESTAMP)); }).slice(0, 300);
    return { user: Auth.publicUser(u), lastLogin: u.LAST_LOGIN, passwordChangedAt: u.PASSWORD_CHANGED_AT, logs: rows };
  }

  return { list: list, create: create, update: update, resetPassword: resetPassword, setStatus: setStatus, activity: activity };
})();
