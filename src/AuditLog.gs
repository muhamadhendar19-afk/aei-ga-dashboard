/**
 * AuditLog.gs : AUDIT_LOG, ERROR_LOG, dan SYNC_LOG.
 * Log bersifat append-only; tidak ada fungsi untuk mengubah atau menghapus log dari aplikasi.
 */
var AuditLog = (function () {
  function logId(prefix) {
    return prefix + '-' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMddHHmmss') + '-' + Util.uuid().slice(0, 6).toUpperCase();
  }

  function write(ctx, action, module, refId, detail) {
    var u = ctx && ctx.user ? ctx.user : {};
    Db.appendLog('AUDIT_LOG', {
      LOG_ID: logId('AUD'), TIMESTAMP: Util.now(), USER_ID: u.USER_ID || '', USERNAME: u.USERNAME || '',
      ROLE: u.ROLE || '', ACTION: action, MODULE: module || '', REF_ID: refId || '',
      DETAIL: typeof detail === 'string' ? detail : JSON.stringify(detail || '').slice(0, 45000)
    });
  }

  function error(ctx, action, err, payload) {
    var id = logId('ERR');
    var u = ctx && ctx.user ? ctx.user : {};
    var safePayload = '';
    try {
      var p = JSON.parse(JSON.stringify(payload || {}));
      ['password', 'oldPassword', 'newPassword', 'confirmPassword', 'files'].forEach(function (k) { if (p[k]) p[k] = '***'; });
      if (p.data && p.data._files) p.data._files = '***';
      safePayload = JSON.stringify(p).slice(0, 5000);
    } catch (e) { safePayload = '(tidak dapat dibaca)'; }
    Db.appendLog('ERROR_LOG', {
      ERROR_ID: id, TIMESTAMP: Util.now(), USER_ID: u.USER_ID || '', USERNAME: u.USERNAME || '', ACTION: action,
      MESSAGE: String(err && err.message ? err.message : err).slice(0, 2000),
      STACK: String(err && err.stack ? err.stack : '').slice(0, 5000), PAYLOAD: safePayload
    });
    return id;
  }

  function sync(process, status, detail, durationMs, by) {
    Db.appendLog('SYNC_LOG', {
      SYNC_ID: logId('SYN'), TIMESTAMP: Util.now(), PROCESS: process, STATUS: status,
      DETAIL: String(detail || '').slice(0, 45000), DURATION_MS: durationMs || 0, TRIGGERED_BY: by || 'SYSTEM'
    });
  }

  function paged(rows, p, searchFields) {
    var q = Util.str(p.search).toLowerCase();
    var from = Util.str(p.dateFrom), to = Util.str(p.dateTo);
    var out = rows.filter(function (r) {
      var ts = String(r.TIMESTAMP || '').slice(0, 10);
      if (from && ts < from) return false;
      if (to && ts > to) return false;
      if (p.action && String(r.ACTION) !== String(p.action)) return false;
      if (p.module && String(r.MODULE) !== String(p.module)) return false;
      if (p.refId && String(r.REF_ID) !== String(p.refId)) return false;
      if (!q) return true;
      return searchFields.some(function (f) { return String(r[f] || '').toLowerCase().indexOf(q) > -1; });
    });
    out.sort(function (a, b) { return String(b.TIMESTAMP).localeCompare(String(a.TIMESTAMP)); });
    var size = Math.min(Math.max(Util.num(p.pageSize) || 50, 1), 500);
    var page = Math.max(Util.num(p.page) || 1, 1);
    return { total: out.length, page: page, pageSize: size, rows: out.slice((page - 1) * size, page * size) };
  }

  function list(ctx, p) {
    Permissions.require(ctx, 'audit.view');
    return paged(Db.rows('AUDIT_LOG'), p, ['USERNAME', 'ACTION', 'MODULE', 'REF_ID', 'DETAIL']);
  }
  function listErrors(ctx, p) {
    Permissions.require(ctx, 'audit.view');
    return paged(Db.rows('ERROR_LOG'), p, ['ERROR_ID', 'USERNAME', 'ACTION', 'MESSAGE']);
  }
  function listSync(ctx, p) {
    Permissions.require(ctx, 'audit.view');
    return paged(Db.rows('SYNC_LOG'), p, ['PROCESS', 'STATUS', 'DETAIL']);
  }

  return { write: write, error: error, sync: sync, list: list, listErrors: listErrors, listSync: listSync, logId: logId };
})();
