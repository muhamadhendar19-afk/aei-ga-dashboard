/**
 * Notification.gs : notifikasi di dalam dashboard (NOTIFICATION_LOG).
 * Target notifikasi: pengguna tertentu (TARGET_USER_ID), role (TARGET_ROLE), atau pemegang izin ("PERM:approval.finance").
 */
var Notification = (function () {
  /**
   * @param {{userId?:string, role?:string, type:string, title:string, message:string, module?:string, refId?:string, dedupeKey?:string}} n
   */
  function notify(n) {
    if (n.dedupeKey) {
      var exists = Db.rows('NOTIFICATION_LOG').some(function (r) { return r.DEDUPE_KEY === n.dedupeKey; });
      if (exists) return;
    }
    Db.appendLog('NOTIFICATION_LOG', {
      NOTIF_ID: AuditLog.logId('NTF'), CREATED_AT: Util.now(), TARGET_USER_ID: n.userId || '', TARGET_ROLE: n.role || '',
      TYPE: n.type, TITLE: n.title, MESSAGE: n.message, MODULE: n.module || '', REF_ID: n.refId || '',
      READ_BY: '', DEDUPE_KEY: n.dedupeKey || ''
    });
  }

  /** Notifikasi untuk approver sebuah tahap approval. */
  function notifyStep(step, n) {
    var copy = {};
    for (var k in n) copy[k] = n[k];
    copy.role = step === 'FINANCE' ? 'PERM:approval.finance' : step;
    notify(copy);
  }

  function isForUser(r, ctx) {
    var u = ctx.user;
    if (r.TARGET_USER_ID) return r.TARGET_USER_ID === u.USER_ID;
    var role = String(r.TARGET_ROLE || '');
    if (role.indexOf('PERM:') === 0) return Permissions.has(ctx, role.slice(5));
    return role === u.ROLE || role === 'ALL';
  }

  function listForUser(ctx, p) {
    var uid = ctx.user.USER_ID;
    var rows = Db.rows('NOTIFICATION_LOG').filter(function (r) { return isForUser(r, ctx); });
    rows.sort(function (a, b) { return String(b.CREATED_AT).localeCompare(String(a.CREATED_AT)); });
    var items = rows.slice(0, Math.min(Util.num(p.limit) || 30, 100)).map(function (r) {
      return {
        NOTIF_ID: r.NOTIF_ID, CREATED_AT: r.CREATED_AT, TYPE: r.TYPE, TITLE: r.TITLE, MESSAGE: r.MESSAGE,
        MODULE: r.MODULE, REF_ID: r.REF_ID, READ: String(r.READ_BY || '').split(',').indexOf(uid) > -1
      };
    });
    var unread = rows.filter(function (r) { return String(r.READ_BY || '').split(',').indexOf(uid) === -1; }).length;
    return { items: items, unread: unread };
  }

  function markRead(ctx, p) {
    var id = Util.str(p.id);
    Db.withLock(function () {
      var r = Db.findBy('NOTIFICATION_LOG', 'NOTIF_ID', id);
      if (!r || !isForUser(r, ctx)) throw new AppError('Notifikasi tidak ditemukan.', 'NOT_FOUND');
      var readers = String(r.READ_BY || '').split(',').filter(String);
      if (readers.indexOf(ctx.user.USER_ID) === -1) {
        readers.push(ctx.user.USER_ID);
        Db.updateById('NOTIFICATION_LOG', 'NOTIF_ID', id, { READ_BY: readers.join(',') });
      }
    });
    return true;
  }

  function markAllRead(ctx) {
    var uid = ctx.user.USER_ID;
    Db.withLock(function () {
      var data = Db.readAll('NOTIFICATION_LOG');
      var col = data.headers.indexOf('READ_BY') + 1;
      if (col < 1) return;
      var sh = Db.sheet('NOTIFICATION_LOG');
      data.rows.forEach(function (r) {
        if (!isForUser(r, ctx)) return;
        var readers = String(r.READ_BY || '').split(',').filter(String);
        if (readers.indexOf(uid) === -1) {
          readers.push(uid);
          sh.getRange(r._row, col).setValue(readers.join(','));
        }
      });
      Db.invalidate('NOTIFICATION_LOG');
    });
    return true;
  }

  return { notify: notify, notifyStep: notifyStep, listForUser: listForUser, markRead: markRead, markAllRead: markAllRead };
})();
