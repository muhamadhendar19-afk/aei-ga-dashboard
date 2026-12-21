/**
 * Uji UI end-to-end di Chromium (Playwright) terhadap backend simulator.
 * Jalankan: node tests/ui.test.js   (screenshot disimpan ke tests/screenshots/)
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
process.env.PORT = 8799;
const { G, TEMP } = require('./ui-server');
const { Spreadsheet } = require('./gas-mock');
// Spreadsheet sumber khusus pengujian (hanya ada di memori simulator)
const SRC_ID = '1TestSumberDataCabangBandung0123456789ab';
(function () {
  const f = new Spreadsheet('Data Aset Cabang (uji)');
  const sh = f.getSheets()[0]; sh.name = 'Data Aset';
  sh.data = [['Kode Aset', 'Nama Aset', 'Lokasi', 'Tanggal Beli', 'Harga'],
    ['BDG-001', 'AC Split 1 PK', 'Cabang Bandung', new Date('2026-02-10T00:00:00+07:00'), 4250000],
    ['BDG-002', 'Brankas', 'Cabang Bandung', new Date('2026-04-01T00:00:00+07:00'), 18500000],
    ['', 'Baris tanpa kode', 'Cabang Bandung', '', 100000]];
  G._state.external[SRC_ID] = f;
})();
const URL = 'http://localhost:8799/';
const SHOTS = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const errors = [];
function watch(page, tag) {
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); });
}
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); }
async function toastText(page) { await page.waitForSelector('.toast', { timeout: 8000 }); const t = await page.locator('.toast').last().innerText(); return t; }
async function clearToasts(page) { await page.evaluate(() => { document.getElementById('toast-root').innerHTML = ''; }); }
function call(token, action, payload) { G.Db.invalidate(); const r = G.api({ token, action, payload }); if (!r.ok) throw new Error(action + ': ' + r.error); return r.data; }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page, 'desktop');
  let step = '';
  try {
    step = 'login page';
    await page.goto(URL);
    await page.waitForSelector('#login-form');
    assert(await page.locator('#screen-login img[data-logo]').evaluate(i => i.complete && i.naturalWidth > 1000), 'logo tidak termuat');
    assert((await page.locator('#screen-login').innerText()).includes('DASHBOARD GENERAL AFFAIRS'));
    await shot(page, '01-login');

    step = 'login salah';
    await page.fill('#login-username', 'ga.admin'); await page.fill('#login-password', 'salah123');
    await page.click('#login-submit');
    await page.waitForSelector('#login-error:not(.hidden)');
    assert((await page.innerText('#login-error')).includes('salah'));

    step = 'toggle password';
    await page.fill('#login-password', TEMP);
    await page.click('[data-pw-toggle=login-password]');
    assert.strictEqual(await page.getAttribute('#login-password', 'type'), 'text');

    step = 'login & wajib ganti password';
    await page.click('#login-submit');
    await page.waitForSelector('#screen-change-password:not(.hidden)');
    await shot(page, '02-wajib-ganti-password');
    await page.fill('#fp-old', TEMP); await page.fill('#fp-new', 'GaAman2026'); await page.fill('#fp-confirm', 'GaAman2026');
    await page.click('#force-pw-form button[type=submit]');
    await page.waitForSelector('#screen-app:not(.hidden)');
    await page.waitForSelector('.kpi');

    step = 'master data via UI';
    await page.click('[data-page=master]');
    await page.waitForSelector('[data-add]');
    const addOutlet = async (code, name, type, city) => {
      await page.click('[data-add]');
      await page.waitForSelector('.modal form');
      await page.fill('#f_OUTLET_CODE', code); await page.fill('#f_OUTLET_NAME', name);
      await page.selectOption('#f_OUTLET_TYPE', type); await page.fill('#f_CITY', city);
      await page.click('.modal-foot .btn-primary');
      assert((await toastText(page)).includes('berhasil'));
      await clearToasts(page);
    };
    await addOutlet('HO', 'Head Office Jakarta', 'Head Office', 'Jakarta');
    await addOutlet('BDG01', 'Cabang Bandung', 'Cabang', 'Bandung');
    await addOutlet('SBY01', 'Cabang Surabaya', 'Cabang', 'Surabaya');
    await page.waitForSelector('tbody tr');
    assert.strictEqual(await page.locator('[data-tab-body] tbody tr').count(), 3);
    await shot(page, '03-master-outlet');
    await page.click('[data-tab=ASSET_CATEGORY]');
    await page.waitForSelector('[data-tab-body] [data-add]');
    await page.click('[data-tab-body] [data-add]'); await page.fill('#f_CATEGORY_NAME', 'Peralatan Keamanan'); await page.click('.modal-foot .btn-primary'); await toastText(page); await clearToasts(page);

    step = 'validasi form kosong';
    await page.click('[data-page="module:ASSET"]');
    await page.waitForSelector('[data-add]');
    await page.click('[data-add]');
    await page.waitForSelector('#f_ASSET_NAME');
    await page.click('.modal-foot .btn-primary');
    assert((await toastText(page)).includes('Lengkapi'));
    await clearToasts(page);

    step = 'input aset via UI';
    const lk = call(null, 'auth.login', { username: 'ga.admin', password: 'GaAman2026' });
    const gaTok = lk.token;
    const L = call(gaTok, 'app.lookups', {});
    await page.fill('#f_ASSET_NAME', 'Brankas Tahan Api 200kg');
    await page.selectOption('#f_CATEGORY', { label: 'Peralatan Keamanan' });
    await page.fill('#f_BRAND', 'Chubb'); await page.fill('#f_PURCHASE_DATE', '2026-11-03'); await page.fill('#f_PURCHASE_PRICE', '28500000');
    await page.selectOption('#f_OUTLET_ID', { label: 'BDG01 - Cabang Bandung' }); await page.fill('#f_PIC_NAME', 'Kepala Cabang Bandung');
    await page.selectOption('#f_CONDITION', 'Baik'); await page.selectOption('#f_STATUS', 'Digunakan');
    await page.setInputFiles('input[data-field=PHOTO]', { name: 'brankas.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') });
    await page.click('.modal-foot .btn-primary');
    assert((await toastText(page)).includes('GA-AST-'));
    await clearToasts(page);
    await page.waitForSelector('[data-table] tbody tr');
    await shot(page, '04-asset-list');
    await page.click('[data-table] tbody tr');
    await page.waitForSelector('.modal .doc-chip');
    await shot(page, '05-asset-detail');
    await page.click('.modal [data-close]');

    step = 'buat akun HR via UI';
    await page.click('[data-page=users]');
    await page.waitForSelector('[data-add]');
    await page.click('[data-add]');
    await page.waitForSelector('[data-k=USERNAME]');
    await page.fill('[data-k=USERNAME]', 'hr.aei'); await page.fill('[data-k=FULL_NAME]', 'Rina Wulandari'); await page.selectOption('[data-k=ROLE]', 'HR');
    await page.click('.modal-foot .btn-primary');
    await page.waitForSelector('.temp-pass');
    const hrTemp = (await page.innerText('.temp-pass')).trim();
    await shot(page, '06-temp-password');
    await page.click('.modal-foot .btn-primary');

    step = 'seed data uji via API (simulasi transaksi)';
    const outs = call(gaTok, 'app.lookups', {}).outlet;
    const ho = outs.find(o => o.label.startsWith('HO')).id, bdg = outs.find(o => o.label.startsWith('BDG')).id, sby = outs.find(o => o.label.startsWith('SBY')).id;
    const mk = (u, r, extra) => { const d = call(gaTok, 'users.create', { USERNAME: u, FULL_NAME: u, ROLE: r, EXTRA_PERMISSIONS: extra || '' }); const t = call(null, 'auth.login', { username: u, password: d.tempPassword }).token; call(t, 'auth.changePassword', { oldPassword: d.tempPassword, newPassword: 'Rahasia2026', confirmPassword: 'Rahasia2026' }); return t; };
    const cooT = mk('coo.aei', 'COO'), finT = mk('finance.aei', 'ADMIN', 'approval.finance');
    const hrLogin = call(null, 'auth.login', { username: 'hr.aei', password: hrTemp }).token;
    call(hrLogin, 'auth.changePassword', { oldPassword: hrTemp, newPassword: 'Rahasia2026', confirmPassword: 'Rahasia2026' });
    const bc = call(gaTok, 'module.create', { module: 'BUDGET_CATEGORY', data: { CATEGORY_NAME: 'Pemeliharaan Fasilitas' } }).CATEGORY_ID;
    const ec = call(gaTok, 'module.create', { module: 'EXPENSE_CATEGORY', data: { CATEGORY_NAME: 'Perbaikan & Perawatan' } }).CATEGORY_ID;
    const ven = call(gaTok, 'module.create', { module: 'VENDOR', data: { VENDOR_NAME: 'CV Teknik Mandiri', PIC_NAME: 'Agus', PHONE: '081234567890', CATEGORY: 'Elektrikal', PRODUCTS: 'Instalasi listrik', PARTNERSHIP_STATUS: 'Aktif' } }).VENDOR_ID;
    const budgets = [];
    [[bdg, '10', 12000000], [sby, '11', 9000000], [ho, '12', 15000000], [bdg, '12', 8000000]].forEach(([o, mth, amt]) => {
      const b = call(gaTok, 'module.create', { module: 'BUDGET', data: { TITLE: 'Pemeliharaan ' + mth, CATEGORY: bc, SCOPE: o === ho ? 'Head Office' : 'Cabang', OUTLET_ID: o, PERIOD_TYPE: 'Bulanan', PERIOD_YEAR: 2026, PERIOD_MONTH: mth, ESTIMATED_COST: amt, REQUESTED_AMOUNT: amt, DESCRIPTION: 'Pemeliharaan rutin' } }).BUDGET_ID;
      call(gaTok, 'approval.submit', { module: 'BUDGET', id: b });
      budgets.push(b);
    });
    budgets.slice(0, 3).forEach(b => { call(finT, 'approval.decide', { module: 'BUDGET', id: b, decision: 'APPROVE' }); call(hrLogin, 'approval.decide', { module: 'BUDGET', id: b, decision: 'APPROVE' }); call(cooT, 'approval.decide', { module: 'BUDGET', id: b, decision: 'APPROVE', note: 'OK' }); });
    call(finT, 'approval.decide', { module: 'BUDGET', id: budgets[3], decision: 'APPROVE', note: 'Dana tersedia' });
    const rec = { RECEIPT: [{ name: 'nota.jpg', mimeType: 'image/jpeg', data: '/9j/4AAQ' }] };
    [[budgets[0], bdg, '2026-10-12', 6500000], [budgets[0], bdg, '2026-10-25', 4300000], [budgets[1], sby, '2026-11-14', 5200000], [budgets[2], ho, '2026-12-05', 7400000]].forEach(([b, o, dt, a]) =>
      call(gaTok, 'module.create', { module: 'EXPENSE', data: { TRANSACTION_DATE: dt, OUTLET_ID: o, CATEGORY: ec, DESCRIPTION: 'Perbaikan', AMOUNT: a, BUDGET_REF: b, PAYMENT_STATUS: 'Lunas', VENDOR_ID: ven }, files: rec }));
    [['Critical', 'Listrik', bdg, '2026-12-10'], ['High', 'AC & Pendingin', sby, '2026-12-28'], ['Medium', 'Bangunan', ho, '']].forEach(([p, c, o, s], i) => {
      const t = call(gaTok, 'module.create', { module: 'MAINTENANCE', data: { REPORT_DATE: '2026-12-0' + (i + 1), OUTLET_ID: o, REPORTER_NAME: 'Staf', DAMAGE_CATEGORY: c, DESCRIPTION: 'Kerusakan ' + c, PRIORITY: p, ESTIMATED_COST: 1500000, SCHEDULED_DATE: s, VENDOR_ID: ven } }).TICKET_ID;
      if (i === 0) { call(gaTok, 'approval.submit', { module: 'MAINTENANCE', id: t }); call(hrLogin, 'approval.decide', { module: 'MAINTENANCE', id: t, decision: 'APPROVE' }); call(gaTok, 'maintenance.progress', { id: t, progress: 60 }); }
    });
    call(gaTok, 'module.create', { module: 'PROCUREMENT', data: { REQUEST_DATE: '2026-12-15', OUTLET_ID: ho, REQUESTER_NAME: 'Rina', ITEM_NAME: 'Kursi kerja ergonomis', PROCUREMENT_CATEGORY: 'Furnitur', QUANTITY: 6, ESTIMATED_PRICE: 1250000, VENDOR_QUOTES: [{ vendor: 'PT Mebel A', price: 1250000 }, { vendor: 'CV Kursi B', price: 1390000 }] } });
    call(gaTok, 'module.create', { module: 'REQUEST', data: { REQUEST_DATE: '2026-12-20', OUTLET_ID: sby, REQUESTER_NAME: 'Kepala Cabang', REQUEST_TYPE: 'ATK & Perlengkapan', TITLE: 'Kertas struk thermal', DESCRIPTION: 'Stok habis', PRIORITY: 'Medium' } });
    call(gaTok, 'dailyJob' in G ? 'notif.list' : 'notif.list', {});
    G.dailyJob();

    step = 'dashboard dengan data';
    await page.click('[data-page=dashboard]');
    await page.waitForSelector('#ch-budget');
    await page.waitForTimeout(800);
    const kpiTxt = await page.locator('.kpi-grid').innerText();
    assert(kpiTxt.includes('Total Aset Perusahaan'));
    await shot(page, '07-dashboard');
    await page.screenshot({ path: path.join(SHOTS, '07b-dashboard-full.png'), fullPage: true });

    step = 'notifikasi';
    await page.evaluate(() => window.AEI.refreshNotifications());
    await page.waitForTimeout(400);
    await page.click('#notif-btn');
    await page.waitForSelector('.notif-item');
    await shot(page, '08-notifikasi');
    await page.click('#notif-btn');

    step = 'filter & pencarian budget + summary';
    await page.click('[data-page="module:BUDGET"]');
    await page.waitForSelector('[data-table] tbody tr');
    await page.selectOption('[data-filter=STATUS]', 'Approved');
    await page.waitForTimeout(500);
    assert.strictEqual(await page.locator('[data-table] tbody tr').count(), 3);
    await shot(page, '09-budget-list');

    step = 'approval COO via UI';
    await page.evaluate(() => { sessionStorage.clear(); });
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx2.newPage(); watch(p2, 'hr');
    await p2.goto(URL);
    await p2.fill('#login-username', 'hr.aei'); await p2.fill('#login-password', 'Rahasia2026'); await p2.click('#login-submit');
    await p2.waitForSelector('#screen-app:not(.hidden)');
    assert.strictEqual(await p2.locator('[data-page=users]').count(), 0, 'HR tidak boleh melihat menu User Management');
    await p2.click('[data-page=approvals]');
    await p2.waitForSelector('[data-open]');
    await shot(p2, '10-approvals-hr');
    await p2.click('[data-open]');
    await p2.waitForSelector('.modal .btn-success');
    await shot(p2, '11-approval-detail');
    await p2.click('.modal .btn-success');
    await p2.waitForSelector('[data-amount]');
    await p2.fill('[data-amount]', '7000000'); await p2.fill('.modal:last-child [data-note]', 'Disesuaikan dengan prioritas');
    await p2.locator('.modal-overlay').last().locator('.modal-foot .btn-success').click();
    assert((await toastText(p2)).includes('Waiting COO'));
    await ctx2.close();

    step = 'laporan & ekspor';
    await page.reload();
    await page.waitForSelector('#login-form');
    await page.fill('#login-username', 'ga.admin'); await page.fill('#login-password', 'GaAman2026'); await page.click('#login-submit');
    await page.waitForSelector('#screen-app:not(.hidden)');
    await page.click('[data-page=reports]');
    await page.waitForSelector('[data-tab=rep]');
    await shot(page, '12-monitoring');
    await page.click('[data-tab=rep]');
    await page.click('[data-run]');
    await page.waitForSelector('[data-pdf]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pdf]')]);
    const pdfPath = path.join(SHOTS, 'laporan.pdf'); await dl.saveAs(pdfPath);
    assert(fs.statSync(pdfPath).size > 20000, 'PDF terlalu kecil (logo?)');
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-xls]')]);
    await dl2.saveAs(path.join(SHOTS, 'laporan.xlsx'));
    await shot(page, '13-laporan');

    step = 'sumber data';
    await page.click('[data-page=sources]');
    await page.waitForSelector('[data-list] [data-add]');
    await page.click('[data-list] [data-add]');
    await page.fill('#f_SOURCE_NAME', 'Aset Cabang Bandung');
    await page.fill('#f_SPREADSHEET_URL', 'https://docs.google.com/spreadsheets/d/' + SRC_ID + '/edit');
    await page.fill('#f_SHEET_NAME', 'Data Aset');
    await page.selectOption('#f_DATASET', 'Aset');
    await page.fill('#f_KEY_COLUMN', 'Kode Aset');
    await page.click('.modal-foot .btn-primary');
    await toastText(page); await clearToasts(page);
    await page.waitForSelector('[data-list] [data-table] tbody tr');
    await page.click('[data-list] [data-table] tbody tr');
    await page.waitForSelector('.modal-foot >> text=Tes Koneksi');
    await page.click('.modal-foot >> text=Tes Koneksi');
    await page.waitForSelector('.modal >> text=Contoh 5 baris pertama');
    assert((await page.locator('.modal').last().innerText()).includes('1 akan ditolak'));
    await shot(page, '18-sumber-tes-koneksi');
    await page.locator('.modal').last().locator('.modal-foot .btn-primary').click();
    await page.click('.modal-foot >> text=Sinkronkan Sekarang');
    await page.waitForSelector('.modal >> text=Hasil Sinkronisasi');
    const syncTxt = await page.locator('.modal').last().innerText();
    assert(syncTxt.includes('PARTIAL') && syncTxt.includes('Baru 2'), syncTxt);
    await shot(page, '19-sumber-hasil-sinkron');
    await page.locator('.modal').last().locator('.modal-foot .btn-primary').click();
    await page.waitForSelector('[data-sum] .badge');
    await shot(page, '20-sumber-daftar');
    await page.click('[data-tab=data]');
    await page.waitForSelector('[data-body] [data-table] tbody tr');
    assert.strictEqual(await page.locator('[data-body] [data-table] tbody tr').count(), 2);
    assert((await page.locator('[data-body] [data-table]').innerText()).includes('Brankas'));
    await shot(page, '21-sumber-data');
    const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-body] [data-xls]')]);
    await dl3.saveAs(path.join(SHOTS, 'sumber-data.xlsx'));
    await page.click('[data-page=dashboard]');
    await page.waitForSelector('[data-src-body] li');
    await page.locator('#db-sources').scrollIntoViewIfNeeded();
    await shot(page, '22-dashboard-sumber');
    const daftar = JSON.stringify(G._state.ss.getSheetByName('DAFTAR_LINK').data);
    assert(daftar.includes(SRC_ID), 'link sumber belum masuk DAFTAR_LINK');

    step = 'audit log';
    await page.click('[data-page=audit]');
    await page.waitForSelector('[data-tb] tbody tr');
    await shot(page, '14-audit');

    step = 'mobile';
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const mp = await m.newPage(); watch(mp, 'mobile');
    await mp.goto(URL);
    await mp.waitForSelector('#login-form');
    await shot(mp, '15-mobile-login');
    await mp.fill('#login-username', 'ga.admin'); await mp.fill('#login-password', 'GaAman2026'); await mp.click('#login-submit');
    await mp.waitForSelector('.kpi');
    await mp.waitForTimeout(600);
    await shot(mp, '16-mobile-dashboard');
    await mp.click('#menu-btn');
    await mp.waitForTimeout(300);
    await shot(mp, '17-mobile-menu');
    await m.close();

    step = 'logout';
    await page.click('#user-btn'); await page.click('#user-dd [data-action=logout]');
    await page.click('.modal-foot .btn-primary');
    await page.waitForSelector('#screen-login:not(.hidden)');
  } catch (e) {
    console.log('GAGAL pada langkah: ' + step + '\n' + e.stack);
    await shot(page, 'zz-error').catch(() => {});
    process.exitCode = 1;
  }
  const real = errors.filter(e => !/favicon/.test(e));
  if (real.length) { console.log('Error di browser:\n' + real.join('\n')); process.exitCode = 1; }
  console.log(process.exitCode ? 'UI TEST GAGAL' : 'UI test lulus. Screenshot: ' + SHOTS);
  await browser.close();
  process.exit(process.exitCode || 0);
})();
