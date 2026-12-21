/**
 * Dashboard.gs : ringkasan Dashboard Overview & data grafik (seluruhnya dihitung dari Google Sheets).
 */
var Dashboard = (function () {
  function live(rows) { return rows.filter(function (r) { return !Util.bool(r.IS_ARCHIVED); }); }

  function overview(ctx, p) {
    Permissions.require(ctx, 'dashboard.view');
    var year = Util.str(p.year) || Util.today().slice(0, 4);
    var outlet = Util.str(p.outlet);
    var labels = Lookups.labels();
    function byOutlet(r) { return !outlet || r.OUTLET_ID === outlet; }
    function inYear(field) { return function (r) { return String(r[field] || '').slice(0, 4) === year; }; }

    var assets = live(Db.rows('GA_ASSET')).filter(byOutlet).filter(function (r) { return r.STATUS !== 'Dihapuskan'; });
    var outlets = live(Db.rows('MASTER_OUTLET')).filter(function (r) { return r.STATUS !== 'Tidak Aktif'; });
    var requests = live(Db.rows('GA_REQUEST')).filter(byOutlet).filter(inYear('REQUEST_DATE'));
    var mtn = live(Db.rows('GA_MAINTENANCE')).filter(byOutlet).filter(inYear('REPORT_DATE'));
    var prc = live(Db.rows('GA_PROCUREMENT')).filter(byOutlet).filter(inYear('REQUEST_DATE'));
    var budgets = live(Db.rows('GA_BUDGET')).filter(byOutlet).filter(function (r) { return String(r.PERIOD_YEAR) === year; });
    var expenses = live(Db.rows('GA_EXPENSE')).filter(byOutlet).filter(inYear('TRANSACTION_DATE'));

    var submitted = budgets.filter(function (r) { return r.STATUS !== 'Draft'; });
    var approvedB = budgets.filter(function (r) { return r.STATUS === 'Approved' || r.STATUS === 'Completed'; });
    var today = Util.today();
    var overdue = mtn.filter(function (r) { return Maintenance.CLOSED.indexOf(r.STATUS) === -1 && r.SCHEDULED_DATE && String(r.SCHEDULED_DATE).slice(0, 10) < today; });

    var approvedTotal = Util.sum(approvedB, 'APPROVED_AMOUNT');
    var realizedTotal = Util.sum(approvedB, 'REALIZED_AMOUNT');

    var months = [];
    for (var m = 1; m <= 12; m++) months.push((m < 10 ? '0' : '') + m);
    var monthlyBudget = months.map(function (mm) {
      return {
        month: mm,
        approved: Util.sum(approvedB.filter(function (r) { return r.PERIOD_TYPE === 'Bulanan' && String(r.PERIOD_MONTH) === mm; }), 'APPROVED_AMOUNT'),
        realized: Util.sum(expenses.filter(function (r) { return String(r.TRANSACTION_DATE).slice(5, 7) === mm; }), 'AMOUNT')
      };
    });
    var costByOutlet = {};
    expenses.forEach(function (r) { var k = labels[r.OUTLET_ID] || r.OUTLET_ID || '-'; costByOutlet[k] = (costByOutlet[k] || 0) + Util.num(r.AMOUNT); });

    var waiting = Approval.countWaiting();
    var completed = requests.filter(function (r) { return r.STATUS === 'Completed'; }).length +
      mtn.filter(function (r) { return r.STATUS === 'Completed'; }).length +
      prc.filter(function (r) { return r.STATUS === 'Completed'; }).length;

    return {
      year: year, outlet: outlet,
      kpi: {
        totalAssets: assets.length, totalAssetValue: Util.sum(assets, 'PURCHASE_PRICE'), totalOutlets: outlets.length,
        totalRequests: requests.length, totalMaintenance: mtn.length, totalProcurement: prc.length,
        budgetRequested: Util.sum(submitted, 'REQUESTED_AMOUNT'), budgetApproved: approvedTotal,
        budgetRealized: realizedTotal, budgetRemaining: approvedTotal - realizedTotal,
        waitingApproval: waiting, completed: completed,
        pending: requests.filter(function (r) { return r.STATUS === 'Pending'; }).length + overdue.length,
        pendingRequests: requests.filter(function (r) { return r.STATUS === 'Pending'; }).length, overdueMaintenance: overdue.length,
        totalExpense: Util.sum(expenses, 'AMOUNT')
      },
      charts: {
        monthlyBudget: monthlyBudget,
        costByOutlet: costByOutlet,
        requestStatus: Util.groupCount(requests, 'STATUS'),
        maintenanceStatus: Util.groupCount(mtn, 'STATUS'),
        maintenancePriority: Util.groupCount(mtn, 'PRIORITY'),
        procurementStatus: Util.groupCount(prc, 'STATUS')
      },
      myApprovals: Approval.pending(ctx, {}).filter(function (a) { return !a.ownSubmission; }).slice(0, 8),
      recentActivity: Permissions.has(ctx, 'audit.view') ?
        Db.rows('AUDIT_LOG').slice(-12).reverse().map(function (r) { return { TIMESTAMP: r.TIMESTAMP, USERNAME: r.USERNAME, ACTION: r.ACTION, MODULE: r.MODULE, REF_ID: r.REF_ID }; }) : []
    };
  }

  return { overview: overview };
})();
