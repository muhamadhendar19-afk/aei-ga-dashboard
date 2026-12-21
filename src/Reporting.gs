/**
 * Reporting.gs : Monitoring & Reporting. Data laporan disiapkan server (dengan pemeriksaan hak akses),
 * lalu diekspor ke Excel/PDF di browser (dengan kop logo resmi GA AEI).
 */
var Reporting = (function () {
  var REPORTS = {
    asset: { module: 'ASSET', title: 'Laporan Aset' },
    maintenance: { module: 'MAINTENANCE', title: 'Laporan Maintenance' },
    procurement: { module: 'PROCUREMENT', title: 'Laporan Procurement' },
    budget: { module: 'BUDGET', title: 'Laporan Anggaran & Realisasi' },
    expense: { module: 'EXPENSE', title: 'Laporan Biaya Operasional' },
    request: { module: 'REQUEST', title: 'Laporan Permintaan GA' },
    outlet: { module: null, title: 'Laporan Ringkasan per Cabang' }
  };
  var MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  function generate(ctx, p) {
    Permissions.require(ctx, 'report.view');
    var type = Util.str(p.type);
    var conf = REPORTS[type];
    if (!conf) throw new AppError('Jenis laporan tidak dikenal.', 'VALIDATION');
    var year = Util.str(p.year) || Util.today().slice(0, 4);
    var month = Util.str(p.month);
    var scope = Util.str(p.scope) || 'ALL';
    var outlet = Util.str(p.outlet);
    var labels = Lookups.labels();
    var outletType = {};
    Db.rows('MASTER_OUTLET').forEach(function (o) { outletType[o.OUTLET_ID] = o.OUTLET_TYPE; });
    var period = month ? MONTH_NAMES[Number(month) - 1] + ' ' + year : 'Tahun ' + year;
    var scopeLabel = outlet ? (labels[outlet] || outlet) : (scope === 'HO' ? 'Head Office' : scope === 'CABANG' ? 'Seluruh Cabang' : 'HO & Seluruh Cabang');

    function scopeOk(r) {
      if (outlet) return r.OUTLET_ID === outlet;
      if (scope === 'ALL') return true;
      var t = r.SCOPE || outletType[r.OUTLET_ID] || '';
      if (scope === 'HO') return t === 'Head Office';
      return t === 'Cabang';
    }

    if (type === 'outlet') return outletSummary(ctx, year, month, labels, period);

    var d = ModuleEngine.def(conf.module);
    Permissions.require(ctx, d.perm + '.view');
    var dateField = d.dateField || 'CREATED_AT';
    var rows = Db.rows(d.sheet).filter(function (r) {
      if (Util.bool(r.IS_ARCHIVED)) return false;
      if (!scopeOk(r)) return false;
      if (type === 'asset') return true; // laporan aset = posisi aset saat ini
      if (type === 'budget') {
        if (String(r.PERIOD_YEAR) !== year) return false;
        return !month || r.PERIOD_TYPE === 'Tahunan' || String(r.PERIOD_MONTH) === month;
      }
      var dv = String(r[dateField] || '');
      if (dv.slice(0, 4) !== year) return false;
      return !month || dv.slice(5, 7) === month;
    });
    var cols = d.listColumns.map(function (name) {
      var f = d.fields.filter(function (x) { return x.name === name; })[0];
      var type = f ? f.type : 'text';
      if (name === 'PERIOD_YEAR' || name === 'PERIOD_MONTH') type = 'text';
      return { key: name, label: f ? f.label : (name === d.idField ? 'ID' : name), type: type };
    });
    var out = rows.map(function (r) {
      var o = {};
      cols.forEach(function (c) { o[c.key] = (c.type === 'select' && labels[r[c.key]]) ? labels[r[c.key]] : r[c.key]; });
      return o;
    });
    var totals = {};
    cols.forEach(function (c) { if (c.type === 'currency') totals[c.key] = Util.sum(rows, c.key); });
    AuditLog.write(ctx, 'GENERATE_REPORT', 'report', type, { period: period, scope: scopeLabel, rows: out.length });
    return { title: conf.title, period: type === 'asset' ? 'Posisi per ' + Util.today() : period, scope: scopeLabel, columns: cols, rows: out, totals: totals, generatedAt: Util.now(), generatedBy: ctx.user.FULL_NAME || ctx.user.USERNAME };
  }

  function outletSummary(ctx, year, month, labels, period) {
    ['asset', 'maintenance', 'procurement', 'expense', 'budget'].forEach(function (k) { Permissions.require(ctx, k + '.view'); });
    function inP(v) { v = String(v || ''); return v.slice(0, 4) === year && (!month || v.slice(5, 7) === month); }
    var res = {};
    Db.rows('MASTER_OUTLET').filter(function (o) { return !Util.bool(o.IS_ARCHIVED); }).forEach(function (o) {
      res[o.OUTLET_ID] = { OUTLET: labels[o.OUTLET_ID], TYPE: o.OUTLET_TYPE, ASSETS: 0, ASSET_VALUE: 0, MAINTENANCE: 0, MAINTENANCE_COST: 0, PROCUREMENT: 0, PROCUREMENT_VALUE: 0, BUDGET_APPROVED: 0, EXPENSE: 0 };
    });
    function acc(id) { return res[id] || null; }
    Db.rows('GA_ASSET').forEach(function (r) { var a = acc(r.OUTLET_ID); if (a && !Util.bool(r.IS_ARCHIVED) && r.STATUS !== 'Dihapuskan') { a.ASSETS++; a.ASSET_VALUE += Util.num(r.PURCHASE_PRICE); } });
    Db.rows('GA_MAINTENANCE').forEach(function (r) { var a = acc(r.OUTLET_ID); if (a && !Util.bool(r.IS_ARCHIVED) && inP(r.REPORT_DATE)) { a.MAINTENANCE++; a.MAINTENANCE_COST += Util.num(r.ACTUAL_COST); } });
    Db.rows('GA_PROCUREMENT').forEach(function (r) { var a = acc(r.OUTLET_ID); if (a && !Util.bool(r.IS_ARCHIVED) && inP(r.REQUEST_DATE)) { a.PROCUREMENT++; a.PROCUREMENT_VALUE += Util.num(r.TOTAL_AMOUNT); } });
    Db.rows('GA_EXPENSE').forEach(function (r) { var a = acc(r.OUTLET_ID); if (a && !Util.bool(r.IS_ARCHIVED) && inP(r.TRANSACTION_DATE)) a.EXPENSE += Util.num(r.AMOUNT); });
    Db.rows('GA_BUDGET').forEach(function (r) {
      var a = acc(r.OUTLET_ID);
      if (a && !Util.bool(r.IS_ARCHIVED) && String(r.PERIOD_YEAR) === year && (r.STATUS === 'Approved' || r.STATUS === 'Completed') && (!month || r.PERIOD_TYPE === 'Tahunan' || String(r.PERIOD_MONTH) === month)) a.BUDGET_APPROVED += Util.num(r.APPROVED_AMOUNT);
    });
    var cols = [
      { key: 'OUTLET', label: 'Outlet / Lokasi', type: 'text' }, { key: 'TYPE', label: 'Tipe', type: 'text' },
      { key: 'ASSETS', label: 'Jumlah Aset', type: 'number' }, { key: 'ASSET_VALUE', label: 'Nilai Aset', type: 'currency' },
      { key: 'MAINTENANCE', label: 'Tiket Maintenance', type: 'number' }, { key: 'MAINTENANCE_COST', label: 'Biaya Maintenance', type: 'currency' },
      { key: 'PROCUREMENT', label: 'Procurement', type: 'number' }, { key: 'PROCUREMENT_VALUE', label: 'Nilai Procurement', type: 'currency' },
      { key: 'BUDGET_APPROVED', label: 'Anggaran Disetujui', type: 'currency' }, { key: 'EXPENSE', label: 'Biaya Operasional', type: 'currency' }
    ];
    var rows = Object.keys(res).map(function (k) { return res[k]; });
    var totals = {};
    cols.forEach(function (c) { if (c.type !== 'text') totals[c.key] = Util.sum(rows, c.key); });
    AuditLog.write(ctx, 'GENERATE_REPORT', 'report', 'outlet', { period: period });
    return { title: REPORTS.outlet.title, period: period, scope: 'HO & Seluruh Cabang', columns: cols, rows: rows, totals: totals, generatedAt: Util.now(), generatedBy: ctx.user.FULL_NAME || ctx.user.USERNAME };
  }

  function monitoring(ctx, p) {
    Permissions.require(ctx, 'report.view');
    var today = Util.today();
    var live = function (s) { return Db.rows(s).filter(function (r) { return !Util.bool(r.IS_ARCHIVED); }); };
    var out = {};
    if (Permissions.has(ctx, 'maintenance.view')) {
      out.maintenance = live('GA_MAINTENANCE').filter(function (r) { return Maintenance.CLOSED.indexOf(r.STATUS) === -1; }).map(function (r) {
        return { id: r.TICKET_ID, outlet: r.OUTLET_ID, category: r.DAMAGE_CATEGORY, priority: r.PRIORITY, status: r.STATUS, progress: Util.num(r.PROGRESS), scheduled: r.SCHEDULED_DATE, overdue: !!(r.SCHEDULED_DATE && String(r.SCHEDULED_DATE).slice(0, 10) < today) };
      });
    }
    if (Permissions.has(ctx, 'procurement.view')) {
      out.procurement = live('GA_PROCUREMENT').filter(function (r) { return ['Completed', 'Rejected'].indexOf(r.STATUS) === -1; }).map(function (r) {
        return { id: r.PROCUREMENT_ID, outlet: r.OUTLET_ID, item: r.ITEM_NAME, total: Util.num(r.TOTAL_AMOUNT), status: r.STATUS };
      });
    }
    if (Permissions.has(ctx, 'request.view')) {
      out.requests = live('GA_REQUEST').filter(function (r) { return ['Open', 'In Progress', 'Pending'].indexOf(r.STATUS) > -1; }).map(function (r) {
        return { id: r.REQUEST_ID, outlet: r.OUTLET_ID, title: r.TITLE, priority: r.PRIORITY, status: r.STATUS, needed: r.NEEDED_DATE };
      });
    }
    if (Permissions.has(ctx, 'budget.view')) {
      out.budgets = live('GA_BUDGET').filter(function (r) { return r.STATUS === 'Approved'; }).map(function (r) {
        var ap = Util.num(r.APPROVED_AMOUNT), re = Util.num(r.REALIZED_AMOUNT);
        return { id: r.BUDGET_ID, title: r.TITLE, outlet: r.OUTLET_ID, approved: ap, realized: re, remaining: ap - re, percent: ap ? Math.round(re / ap * 1000) / 10 : 0 };
      });
      out.approvals = [];
      var all = ModuleEngine.defs();
      Object.keys(all).forEach(function (k) {
        var d = all[k];
        if (!d.approval || !Permissions.has(ctx, d.perm + '.view')) return;
        live(d.sheet).forEach(function (r) {
          var st = Util.str(r.APPROVAL_STEPS) && r.APPROVAL_STEPS !== 'NONE' ? String(r.APPROVAL_STEPS).split('>') : [];
          var step = st[Util.num(r.CURRENT_STEP)];
          if (step && r[d.statusField] === d.approval.waitingStatus(step)) {
            out.approvals.push({ module: d.label, id: r[d.idField], title: r[d.titleField] || '', amount: Util.num(r[d.approval.amountField]), step: step, status: r[d.statusField], submittedAt: r.SUBMITTED_AT });
          }
        });
      });
    }
    return out;
  }

  return { generate: generate, monitoring: monitoring };
})();
