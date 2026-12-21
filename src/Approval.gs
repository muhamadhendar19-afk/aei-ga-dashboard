/**
 * Approval.gs : alur persetujuan berbasis Approval Matrix yang dapat dikonfigurasi.
 *
 * - Aturan dipilih dari MASTER_APPROVAL_MATRIX berdasarkan modul, kategori, dan nominal
 *   (aturan aktif dengan PRIORITY terkecil yang cocok). Tahap: FINANCE, HR, COO, GA (atau NONE).
 * - Tahap FINANCE dikerjakan pengguna yang memiliki izin tambahan "approval.finance".
 * - Pembuat/pengaju TIDAK BOLEH menyetujui pengajuannya sendiri, dan satu orang hanya boleh
 *   memutuskan satu tahap pada pengajuan yang sama.
 * - Setiap keputusan disimpan di GA_APPROVAL: approver, role, waktu, keputusan, catatan, nominal diajukan & disetujui.
 */
var Approval = (function () {
  var DECISIONS = { APPROVE: 'APPROVED', REJECT: 'REJECTED', REVISION: 'REVISION_REQUIRED' };

  function cfg(d) {
    if (!d.approval) throw new AppError('Modul ini tidak menggunakan alur persetujuan.', 'VALIDATION');
    return d.approval;
  }

  function findRule(moduleKey, category, amount) {
    var labels = Lookups.labels();
    var catLabel = String(labels[category] || category || '').toLowerCase();
    var cat = String(category || '').toLowerCase();
    var rules = Db.rows('MASTER_APPROVAL_MATRIX').filter(function (r) {
      if (Util.bool(r.IS_ARCHIVED) || r.ACTIVE !== 'Ya' || r.MODULE !== moduleKey) return false;
      var rc = Util.str(r.CATEGORY).toLowerCase();
      if (rc !== '*' && rc !== cat && rc !== catLabel) return false;
      if (amount < Util.num(r.MIN_AMOUNT)) return false;
      if (Util.str(r.MAX_AMOUNT) !== '' && amount > Util.num(r.MAX_AMOUNT)) return false;
      return true;
    });
    rules.sort(function (a, b) {
      var sa = Util.str(a.CATEGORY) === '*' ? 1 : 0, sb = Util.str(b.CATEGORY) === '*' ? 1 : 0;
      return (Util.num(a.PRIORITY) - Util.num(b.PRIORITY)) || (sa - sb);
    });
    return rules[0] || null;
  }

  function steps(rec) {
    var s = Util.str(rec.APPROVAL_STEPS);
    return s && s !== 'NONE' ? s.split('>') : [];
  }

  function canActOnStep(ctx, step) {
    if (step === 'FINANCE') return Permissions.has(ctx, 'approval.finance');
    return ctx.user.ROLE === step;
  }

  function record(ctx, d, rec, stepIndex, stepRole, decision, note, requested, approved) {
    Db.insert('GA_APPROVAL', {
      APPROVAL_ID: Db.nextId('GA_APPROVAL', 'APPROVAL_ID', 'GA-APV'), MODULE: d.key, REF_ID: rec[d.idField],
      STEP_INDEX: stepIndex, STEP_ROLE: stepRole, APPROVER_ID: ctx.user.USER_ID, APPROVER_NAME: ctx.user.FULL_NAME || ctx.user.USERNAME,
      APPROVER_ROLE: ctx.user.ROLE + (stepRole === 'FINANCE' ? ' (FINANCE)' : ''), DECISION: decision, NOTE: note,
      REQUESTED_AMOUNT: requested, APPROVED_AMOUNT: approved, DECIDED_AT: Util.now()
    });
  }

  function title(d, rec) { return rec[d.idField] + (d.titleField ? ' - ' + String(rec[d.titleField] || '').slice(0, 80) : ''); }

  /** GA mengirim pengajuan untuk diproses sesuai Approval Matrix. */
  function submit(ctx, p) {
    var d = ModuleEngine.def(p.module);
    var c = cfg(d);
    Permissions.require(ctx, d.perm + '.update');
    var note = Util.str(p.note).slice(0, 1000);
    var res = Db.withLock(function () {
      var rec = ModuleEngine.find(d, p.id);
      if (Util.bool(rec.IS_ARCHIVED)) throw new AppError('Data diarsipkan.', 'VALIDATION');
      if (c.submitStatuses.indexOf(rec[d.statusField]) === -1) throw new AppError('Pengajuan berstatus "' + rec[d.statusField] + '" tidak dapat dikirim.', 'VALIDATION');
      var amount = Util.num(rec[c.amountField]);
      var rule = findRule(d.key, rec[c.categoryField], amount);
      if (!rule) throw new AppError('Tidak ada aturan Approval Matrix yang cocok untuk modul ' + d.key + ', kategori dan nominal ini. Minta GA menambahkan aturan di Master Data > Approval Matrix.', 'NO_RULE');
      var st = Util.str(rule.STEPS) === 'NONE' ? [] : Util.str(rule.STEPS).split('>');
      var ch = { APPROVAL_STEPS: st.length ? st.join('>') : 'NONE', CURRENT_STEP: 0, SUBMITTED_AT: Util.now(), SUBMITTED_BY: ctx.user.USER_ID, LAST_APPROVAL_NOTE: note, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID };
      if (rec[d.statusField] === c.revisionStatus && c.trackApprovedAmount) ch.REVISION_COUNT = Util.num(rec.REVISION_COUNT) + 1;
      if (c.onSubmit) c.onSubmit(ctx, rec, ch);
      if (st.length) {
        ch[d.statusField] = c.waitingStatus(st[0]);
      } else {
        ch[d.statusField] = c.approvedStatus;
        if (c.trackApprovedAmount) ch.APPROVED_AMOUNT = amount;
        if (c.onApproved) c.onApproved(ctx, ch, rec);
      }
      record(ctx, d, rec, -1, 'SUBMIT', 'SUBMITTED', note + (st.length ? '' : ' [Otomatis disetujui: aturan ' + rule.RULE_ID + ' tanpa tahap persetujuan]'), amount, '');
      var saved = Db.updateById(d.sheet, d.idField, rec[d.idField], ch);
      return { rec: saved, steps: st, rule: rule };
    });
    AuditLog.write(ctx, 'SUBMIT_APPROVAL', d.perm, res.rec[d.idField], { rule: res.rule.RULE_ID, steps: res.steps, status: res.rec[d.statusField] });
    if (res.steps.length) {
      Notification.notifyStep(res.steps[0], { type: 'APPROVAL_WAITING', title: 'Pengajuan menunggu persetujuan Anda', message: d.label + ' ' + title(d, res.rec) + ' (Rp ' + Util.num(res.rec[c.amountField]).toLocaleString('id-ID') + ')', module: d.key, refId: res.rec[d.idField] });
      Notification.notify({ role: 'GA', type: 'APPROVAL_SUBMITTED', title: 'Pengajuan baru dikirim', message: d.label + ' ' + title(d, res.rec) + ' dikirim untuk persetujuan.', module: d.key, refId: res.rec[d.idField] });
    }
    return res.rec;
  }

  /** Keputusan approver: APPROVE, REJECT, atau REVISION. */
  function decide(ctx, p) {
    var d = ModuleEngine.def(p.module);
    var c = cfg(d);
    if (!Permissions.has(ctx, d.perm + '.approve') && !Permissions.has(ctx, 'approval.finance')) {
      Permissions.require(ctx, d.perm + '.approve', 'Anda tidak memiliki kewenangan persetujuan untuk modul ini.');
    }
    var decision = DECISIONS[Util.str(p.decision)];
    if (!decision) throw new AppError('Keputusan tidak valid.', 'VALIDATION');
    var note = Util.str(p.note).slice(0, 1000);
    if (decision !== 'APPROVED' && !note) throw new AppError('Catatan wajib diisi untuk penolakan atau permintaan revisi.', 'VALIDATION');

    var res = Db.withLock(function () {
      var rec = ModuleEngine.find(d, p.id);
      if (Util.bool(rec.IS_ARCHIVED)) throw new AppError('Data diarsipkan.', 'VALIDATION');
      var st = steps(rec);
      var idx = Util.num(rec.CURRENT_STEP);
      var step = st[idx];
      if (!step || rec[d.statusField] !== c.waitingStatus(step)) throw new AppError('Pengajuan ini tidak sedang menunggu persetujuan.', 'VALIDATION');
      if (!canActOnStep(ctx, step)) throw new AppError('Tahap saat ini menunggu persetujuan ' + step + '. Anda tidak berwenang pada tahap ini.', 'FORBIDDEN');
      // Tahap non-FINANCE wajib memiliki izin approve pada modul (Finance cukup dengan izin approval.finance).
      if (step !== 'FINANCE' && !Permissions.has(ctx, d.perm + '.approve')) throw new AppError('Anda tidak memiliki kewenangan persetujuan untuk modul ini.', 'FORBIDDEN');
      if (rec.CREATED_BY === ctx.user.USER_ID || rec.SUBMITTED_BY === ctx.user.USER_ID) {
        throw new AppError('Anda tidak boleh menyetujui atau memutuskan pengajuan milik Anda sendiri.', 'SELF_APPROVAL');
      }
      // Siklus persetujuan saat ini = keputusan setelah entri SUBMITTED terakhir (urutan baris append-only).
      var hist = Db.rows('GA_APPROVAL').filter(function (a) { return a.MODULE === d.key && a.REF_ID === rec[d.idField]; });
      var lastSubmit = -1;
      hist.forEach(function (a, i) { if (a.DECISION === 'SUBMITTED') lastSubmit = i; });
      var already = hist.slice(lastSubmit + 1).some(function (a) { return a.APPROVER_ID === ctx.user.USER_ID; });
      if (already) throw new AppError('Anda sudah memberikan keputusan pada tahap sebelumnya untuk pengajuan ini. Tahap berikutnya harus diputuskan pihak lain.', 'SEGREGATION');

      var requested = Util.num(rec[c.amountField]);
      var prevApproved = c.trackApprovedAmount && Util.str(rec.APPROVED_AMOUNT) !== '' ? Util.num(rec.APPROVED_AMOUNT) : requested;
      var approvedAmt = '';
      var ch = { LAST_APPROVAL_NOTE: note, UPDATED_AT: Util.now(), UPDATED_BY: ctx.user.USER_ID };
      if (decision === 'APPROVED') {
        approvedAmt = prevApproved;
        if (c.trackApprovedAmount && p.approvedAmount !== undefined && p.approvedAmount !== null && p.approvedAmount !== '') {
          approvedAmt = Util.num(p.approvedAmount);
          if (approvedAmt <= 0) throw new AppError('Nominal disetujui harus lebih dari 0.', 'VALIDATION');
          if (approvedAmt > prevApproved) throw new AppError('Nominal disetujui tidak boleh melebihi Rp ' + prevApproved.toLocaleString('id-ID') + '.', 'VALIDATION');
        }
        if (c.trackApprovedAmount) ch.APPROVED_AMOUNT = approvedAmt;
        if (idx + 1 < st.length) {
          ch.CURRENT_STEP = idx + 1;
          ch[d.statusField] = c.waitingStatus(st[idx + 1]);
        } else {
          ch.CURRENT_STEP = st.length;
          ch[d.statusField] = c.approvedStatus;
          if (c.onApproved) c.onApproved(ctx, ch, rec);
        }
      } else if (decision === 'REJECTED') {
        ch[d.statusField] = c.rejectedStatus;
      } else {
        ch[d.statusField] = c.revisionStatus;
        ch.CURRENT_STEP = 0;
      }
      record(ctx, d, rec, idx, step, decision, note, requested, approvedAmt);
      return { rec: Db.updateById(d.sheet, d.idField, rec[d.idField], ch), step: step, next: st[idx + 1] };
    });

    var rec = res.rec, id = rec[d.idField];
    AuditLog.write(ctx, 'APPROVAL_' + decision, d.perm, id, { step: res.step, status: rec[d.statusField], note: note, approvedAmount: rec.APPROVED_AMOUNT });
    var owner = rec.SUBMITTED_BY || rec.CREATED_BY;
    if (decision === 'APPROVED' && rec[d.statusField] !== c.approvedStatus && res.next) {
      Notification.notifyStep(res.next, { type: 'APPROVAL_WAITING', title: 'Pengajuan menunggu persetujuan Anda', message: d.label + ' ' + title(d, rec), module: d.key, refId: id });
    } else if (decision === 'APPROVED') {
      Notification.notify({ userId: owner, type: 'APPROVAL_APPROVED', title: 'Pengajuan disetujui', message: d.label + ' ' + title(d, rec) + ' telah disetujui.', module: d.key, refId: id });
    } else if (decision === 'REJECTED') {
      Notification.notify({ userId: owner, type: 'APPROVAL_REJECTED', title: 'Pengajuan ditolak', message: d.label + ' ' + title(d, rec) + ' ditolak oleh ' + ctx.user.ROLE + ': ' + note, module: d.key, refId: id });
    } else {
      Notification.notify({ userId: owner, type: 'APPROVAL_REVISION', title: 'Permintaan revisi', message: d.label + ' ' + title(d, rec) + ' perlu direvisi: ' + note, module: d.key, refId: id });
    }
    return rec;
  }

  /** Daftar pengajuan yang menunggu keputusan pengguna saat ini. */
  function pending(ctx, p) {
    var out = [];
    var all = ModuleEngine.defs();
    Object.keys(all).forEach(function (k) {
      var d = all[k];
      if (!d.approval) return;
      var canModule = Permissions.has(ctx, d.perm + '.approve'), canFinance = Permissions.has(ctx, 'approval.finance');
      if (!canModule && !canFinance) return;
      Db.rows(d.sheet).forEach(function (r) {
        if (Util.bool(r.IS_ARCHIVED)) return;
        var st = steps(r), idx = Util.num(r.CURRENT_STEP), step = st[idx];
        if (!step || r[d.statusField] !== d.approval.waitingStatus(step)) return;
        if (!canActOnStep(ctx, step)) return;
        if (step !== 'FINANCE' && !canModule) return;
        var mine = r.CREATED_BY === ctx.user.USER_ID || r.SUBMITTED_BY === ctx.user.USER_ID;
        out.push({
          module: k, moduleLabel: d.label, id: r[d.idField], title: d.titleField ? r[d.titleField] : '', amount: Util.num(r[d.approval.amountField]),
          approvedSoFar: d.approval.trackApprovedAmount ? r.APPROVED_AMOUNT : '', step: step, stepNo: idx + 1, totalSteps: st.length,
          status: r[d.statusField], submittedAt: r.SUBMITTED_AT, submittedBy: r.SUBMITTED_BY, outletId: r.OUTLET_ID || '', ownSubmission: mine
        });
      });
    });
    out.sort(function (a, b) { return String(a.submittedAt).localeCompare(String(b.submittedAt)); });
    return out;
  }

  function historyFor(moduleKey, refId) {
    return Db.rows('GA_APPROVAL').filter(function (a) { return a.MODULE === moduleKey && a.REF_ID === refId; })
      .sort(function (a, b) { return String(a.DECIDED_AT).localeCompare(String(b.DECIDED_AT)); });
  }

  function history(ctx, p) {
    var d = ModuleEngine.def(p.module);
    Permissions.require(ctx, d.perm + '.view');
    return historyFor(d.key, Util.str(p.id));
  }

  /** Jumlah seluruh pengajuan yang sedang menunggu persetujuan (untuk dashboard). */
  function countWaiting() {
    var n = 0, all = ModuleEngine.defs();
    Object.keys(all).forEach(function (k) {
      var d = all[k];
      if (!d.approval) return;
      Db.rows(d.sheet).forEach(function (r) {
        if (Util.bool(r.IS_ARCHIVED)) return;
        var st = steps(r), step = st[Util.num(r.CURRENT_STEP)];
        if (step && r[d.statusField] === d.approval.waitingStatus(step)) n++;
      });
    });
    return n;
  }

  return { submit: submit, decide: decide, pending: pending, history: history, historyFor: historyFor, findRule: findRule, countWaiting: countWaiting };
})();
