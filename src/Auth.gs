/**
 * Auth.gs : autentikasi server-side.
 * - Password di-hash dengan PBKDF2-HMAC-SHA256 + salt acak per pengguna (format pbkdf2$iterasi$salt$hash).
 * - Password tidak pernah disimpan sebagai teks biasa dan hash tidak pernah dikirim ke browser.
 * - Sesi berupa token acak di CacheService dengan timeout karena tidak ada aktivitas.
 * - Akun terkunci otomatis setelah CONFIG.MAX_FAILED_LOGIN kali gagal login.
 */
var Auth = (function () {

  // Hash tiruan agar waktu respons username tidak terdaftar setara dengan yang terdaftar.
  // (dibuat saat dipanggil: file .gs lain seperti CONFIG belum tentu termuat saat file ini dievaluasi)
  function dummyHash() { return 'pbkdf2$' + CONFIG.PBKDF2_ITERATIONS + '$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='; }

  function bytes(str) { return Utilities.newBlob(String(str)).getBytes(); }

  function pbkdf2(passwordBytes, saltBytes, iterations) {
    var block = saltBytes.concat([0, 0, 0, 1]);
    var u = Utilities.computeHmacSha256Signature(block, passwordBytes);
    var out = u.slice();
    for (var i = 1; i < iterations; i++) {
      u = Utilities.computeHmacSha256Signature(u, passwordBytes);
      for (var j = 0; j < out.length; j++) out[j] = out[j] ^ u[j];
    }
    return out;
  }

  function hashPassword(password, iterations) {
    iterations = iterations || CONFIG.PBKDF2_ITERATIONS;
    var salt = Utilities.base64EncodeWebSafe(bytes(Utilities.getUuid() + Utilities.getUuid())).slice(0, 32);
    var hash = Utilities.base64Encode(pbkdf2(bytes(password), bytes(salt), iterations));
    return 'pbkdf2$' + iterations + '$' + salt + '$' + hash;
  }

  function verifyPassword(password, stored) {
    var parts = String(stored || '').split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    var calc = Utilities.base64Encode(pbkdf2(bytes(password), bytes(parts[2]), parseInt(parts[1], 10)));
    if (calc.length !== parts[3].length) return false;
    var diff = 0;
    for (var i = 0; i < calc.length; i++) diff |= calc.charCodeAt(i) ^ parts[3].charCodeAt(i);
    return diff === 0;
  }

  function validatePasswordStrength(pw) {
    pw = String(pw || '');
    if (pw.length < CONFIG.PASSWORD_MIN_LENGTH) throw new AppError('Password minimal ' + CONFIG.PASSWORD_MIN_LENGTH + ' karakter.', 'WEAK_PASSWORD');
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) throw new AppError('Password harus mengandung huruf dan angka.', 'WEAK_PASSWORD');
    if (pw.length > 128) throw new AppError('Password terlalu panjang.', 'WEAK_PASSWORD');
  }

  function generateTempPassword() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now());
    var s = '';
    for (var i = 0; i < 10; i++) s += chars.charAt((raw[i] + 256) % chars.length);
    return s + (2 + ((raw[11] + 256) % 8)); // pastikan ada angka
  }

  function cache() { return CacheService.getScriptCache(); }

  function publicUser(u) {
    return {
      USER_ID: u.USER_ID, USERNAME: u.USERNAME, FULL_NAME: u.FULL_NAME, EMAIL: u.EMAIL, PHONE: u.PHONE,
      ROLE: u.ROLE, OUTLET_ID: u.OUTLET_ID, STATUS: u.STATUS, LAST_LOGIN: u.LAST_LOGIN,
      MUST_CHANGE_PASSWORD: Util.bool(u.MUST_CHANGE_PASSWORD), EXTRA_PERMISSIONS: u.EXTRA_PERMISSIONS || ''
    };
  }

  function login(p) {
    var username = Util.str(p.username).toLowerCase();
    var password = String(p.password || '');
    if (!username || !password) throw new AppError('Username dan password wajib diisi.', 'LOGIN_FAILED');
    if (username.length > 60 || password.length > 128) throw new AppError('Username atau password salah.', 'LOGIN_FAILED');

    // Verifikasi hash dilakukan di luar lock agar login bersamaan tidak saling menunggu.
    var found = Db.findBy('USERS', 'USERNAME', username);
    var pwOk = found ? verifyPassword(password, found.PASSWORD_HASH) : (verifyPassword(password, dummyHash()), false);

    var result = Db.withLock(function () {
      var u = Db.findBy('USERS', 'USERNAME', username);
      if (!u) {
        AuditLog.write(null, 'LOGIN_FAILED', 'auth', '', 'Username tidak terdaftar: ' + username);
        return { error: 'Username atau password salah.' };
      }
      if (u.STATUS === 'Locked') {
        AuditLog.write({ user: u }, 'LOGIN_BLOCKED', 'auth', u.USER_ID, 'Akun terkunci');
        return { error: 'Akun Anda terkunci karena terlalu banyak percobaan login gagal. Hubungi GA untuk membuka akun.' };
      }
      if (!pwOk || u.PASSWORD_HASH !== found.PASSWORD_HASH) {
        var fails = Util.num(u.FAILED_ATTEMPTS) + 1;
        var ch = { FAILED_ATTEMPTS: fails };
        if (fails >= CONFIG.MAX_FAILED_LOGIN) ch.STATUS = 'Locked';
        Db.updateById('USERS', 'USER_ID', u.USER_ID, ch);
        AuditLog.write({ user: u }, ch.STATUS ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED', 'auth', u.USER_ID, 'Percobaan gagal ke-' + fails);
        if (ch.STATUS) {
          Notification.notify({ role: 'GA', type: 'ACCOUNT_LOCKED', title: 'Akun terkunci', message: 'Akun ' + u.USERNAME + ' terkunci setelah ' + fails + ' kali gagal login.', module: 'users', refId: u.USER_ID });
          return { error: 'Akun Anda terkunci karena ' + fails + ' kali gagal login. Hubungi GA.' };
        }
        return { error: 'Username atau password salah. Sisa percobaan: ' + (CONFIG.MAX_FAILED_LOGIN - fails) + '.' };
      }
      if (u.STATUS !== 'Active') {
        AuditLog.write({ user: u }, 'LOGIN_BLOCKED', 'auth', u.USER_ID, 'Akun tidak aktif');
        return { error: 'Akun Anda tidak aktif. Hubungi GA.' };
      }
      var updated = Db.updateById('USERS', 'USER_ID', u.USER_ID, { FAILED_ATTEMPTS: 0, LAST_LOGIN: Util.now() });
      return { user: updated };
    });
    if (result.error) throw new AppError(result.error, 'LOGIN_FAILED');

    var token = Util.uuid() + Util.uuid();
    var sess = { uid: result.user.USER_ID, created: Date.now() };
    cache().put('sess_' + token, JSON.stringify(sess), CONFIG.SESSION_TIMEOUT_MINUTES * 60);
    AuditLog.write({ user: result.user }, 'LOGIN', 'auth', result.user.USER_ID, 'Login berhasil');
    return { token: token, user: publicUser(result.user), mustChangePassword: Util.bool(result.user.MUST_CHANGE_PASSWORD) };
  }

  /** Validasi token, status akun, dan memuat hak akses terkini. Memperpanjang sesi (sliding timeout). */
  function requireSession(token) {
    token = String(token || '');
    if (!/^[a-f0-9]{64}$/.test(token)) throw new AppError('Sesi tidak valid. Silakan login kembali.', 'AUTH_REQUIRED');
    var raw = cache().get('sess_' + token);
    if (!raw) throw new AppError('Sesi Anda telah berakhir. Silakan login kembali.', 'AUTH_REQUIRED');
    var sess = JSON.parse(raw);
    if (Date.now() - sess.created > CONFIG.SESSION_MAX_HOURS * 3600000) {
      cache().remove('sess_' + token);
      throw new AppError('Sesi Anda telah berakhir. Silakan login kembali.', 'AUTH_REQUIRED');
    }
    var u = Db.findBy('USERS', 'USER_ID', sess.uid);
    if (!u || u.STATUS !== 'Active') {
      cache().remove('sess_' + token);
      throw new AppError('Akun Anda tidak aktif atau terkunci. Hubungi GA.', 'AUTH_REQUIRED');
    }
    cache().put('sess_' + token, raw, CONFIG.SESSION_TIMEOUT_MINUTES * 60);
    u.MUST_CHANGE_PASSWORD = Util.bool(u.MUST_CHANGE_PASSWORD);
    return { user: u, token: token, perms: Permissions.forUser(u) };
  }

  function logout(ctx) {
    cache().remove('sess_' + ctx.token);
    AuditLog.write(ctx, 'LOGOUT', 'auth', ctx.user.USER_ID, 'Logout');
    return true;
  }

  function changePassword(ctx, p) {
    var oldPw = String(p.oldPassword || ''), newPw = String(p.newPassword || '');
    if (newPw !== String(p.confirmPassword || '')) throw new AppError('Konfirmasi password baru tidak sama.', 'VALIDATION');
    validatePasswordStrength(newPw);
    if (!verifyPassword(oldPw, ctx.user.PASSWORD_HASH)) throw new AppError('Password lama salah.', 'VALIDATION');
    if (oldPw === newPw) throw new AppError('Password baru harus berbeda dari password lama.', 'VALIDATION');
    Db.withLock(function () {
      Db.updateById('USERS', 'USER_ID', ctx.user.USER_ID, {
        PASSWORD_HASH: hashPassword(newPw), MUST_CHANGE_PASSWORD: false, PASSWORD_CHANGED_AT: Util.now(),
        UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID
      });
    });
    AuditLog.write(ctx, 'CHANGE_PASSWORD', 'auth', ctx.user.USER_ID, 'Pengguna mengganti password');
    return true;
  }

  function me(ctx) { return { user: publicUser(ctx.user), permissions: ctx.perms }; }

  return {
    hashPassword: hashPassword, verifyPassword: verifyPassword, validatePasswordStrength: validatePasswordStrength,
    generateTempPassword: generateTempPassword, login: login, logout: logout, requireSession: requireSession,
    changePassword: changePassword, me: me, publicUser: publicUser, _pbkdf2: pbkdf2
  };
})();
