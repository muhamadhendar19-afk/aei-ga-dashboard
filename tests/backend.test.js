/**
 * Pengujian end-to-end backend dengan simulator Apps Script.
 * Jalankan: node tests/backend.test.js
 */
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { loadBackend } = require('./gas-mock');

const G = loadBackend(path.join(__dirname, '..', 'src'));
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.log('  ✗ ' + name + '\n    ' + (e.stack || e).split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; }
}
function call(token, action, payload) { G.Db.invalidate(); return G.api({ token, action, payload: payload || {} }); }
function ok(res) { if (!res.ok) throw new Error('API gagal: ' + res.code + ' ' + res.error); return res.data; }
function fail(res, code) { assert.strictEqual(res.ok, false, 'seharusnya gagal'); if (code) assert.strictEqual(res.code, code, res.error); return res; }

console.log('Setup');
let tempPass;
test('setupDatabase membuat seluruh sheet & akun GA pertama', () => {
  G.setupDatabase();
  const names = G._state.ss.getSheets().map(s => s.getName());
  G.SHEET_ORDER.forEach(n => assert(names.includes(n), 'sheet hilang: ' + n));
  assert(!names.includes('Sheet1'));
  assert.strictEqual(G._state.ss.getName(), 'AEI_DATABASE_GENERAL_AFFAIRS');
  const line = G._logs.find(l => l.includes('password sementara'));
  tempPass = line.match(/password sementara: (\S+)/)[1];
  assert(tempPass.length >= 10);
});
test('setupDatabase aman dijalankan ulang (tidak menggandakan data)', () => {
  G.setupDatabase();
  G.Db.invalidate();
  assert.strictEqual(G.Db.rows('USERS').length, 1);
  assert.strictEqual(G.Db.rows('MASTER_APPROVAL_MATRIX').length, 3);
});
test('DAFTAR_LINK berisi link Web App, folder Drive, dan setiap sheet database', () => {
  const sh = G._state.ss.getSheetByName('DAFTAR_LINK');
  assert(sh, 'sheet DAFTAR_LINK tidak ada');
  assert.strictEqual(G._state.ss.getSheets()[0].getName(), 'DAFTAR_LINK');
  const flat = JSON.stringify(sh.data);
  assert(flat.includes('script.google.com/macros/s/TEST/exec'));
  assert(flat.includes('drive.google.com/drive/folders/'));
  G.SHEET_ORDER.forEach(n => assert(flat.includes('"' + n + '"'), 'link sheet hilang: ' + n));
  const usersRow = sh.data.find(r => r[1] === 'USERS');
  assert(String(usersRow[3]).includes('/edit#gid=' + G._state.ss.getSheetByName('USERS').getSheetId()));
  assert(String(usersRow[2]).includes('1 baris'));
  const before = sh.data.length;
  G.refreshDaftarLink();
  assert.strictEqual(sh.data.length, before, 'refresh tidak boleh menggandakan baris');
  assert(G.Db.rows('USERS').length === 1, 'DAFTAR_LINK tidak boleh mengganggu tabel data');
});
test('password tersimpan sebagai hash PBKDF2 (sesuai standar), bukan teks biasa', () => {
  const u = G.Db.rows('USERS')[0];
  assert(!JSON.stringify(G._state.ss.getSheetByName('USERS').data).includes(tempPass));
  const [alg, it, salt, hash] = u.PASSWORD_HASH.split('$');
  assert.strictEqual(alg, 'pbkdf2');
  const ref = crypto.pbkdf2Sync(tempPass, salt, Number(it), 32, 'sha256').toString('base64');
  assert.strictEqual(hash, ref);
});

console.log('Autentikasi');
let gaToken;
test('login gagal dengan password salah', () => { fail(call(null, 'auth.login', { username: 'ga.admin', password: 'salah123' }), 'LOGIN_FAILED'); });
test('login berhasil, wajib ganti password', () => {
  const d = ok(call(null, 'auth.login', { username: 'ga.admin', password: tempPass }));
  assert(d.mustChangePassword); gaToken = d.token;
  assert(!('PASSWORD_HASH' in d.user));
});
test('akses modul ditolak sebelum ganti password', () => { fail(call(gaToken, 'app.bootstrap'), 'MUST_CHANGE_PASSWORD'); });
test('password lemah ditolak', () => { fail(call(gaToken, 'auth.changePassword', { oldPassword: tempPass, newPassword: 'abc', confirmPassword: 'abc' }), 'WEAK_PASSWORD'); });
test('ganti password berhasil', () => { ok(call(gaToken, 'auth.changePassword', { oldPassword: tempPass, newPassword: 'GaAman2026', confirmPassword: 'GaAman2026' })); });
test('bootstrap berhasil setelah ganti password', () => {
  const d = ok(call(gaToken, 'app.bootstrap'));
  assert(d.permissions['users.create']); assert(d.modules.ASSET); assert(d.modules.BUDGET.approval);
});
test('token palsu ditolak', () => { fail(call('a'.repeat(64), 'app.bootstrap'), 'AUTH_REQUIRED'); });

console.log('User Management');
const accounts = {};
function mkUser(username, role, extra) {
  const d = ok(call(gaToken, 'users.create', { USERNAME: username, FULL_NAME: username.toUpperCase(), ROLE: role, EXTRA_PERMISSIONS: extra || '' }));
  const l = ok(call(null, 'auth.login', { username, password: d.tempPassword }));
  ok(call(l.token, 'auth.changePassword', { oldPassword: d.tempPassword, newPassword: 'Rahasia2026', confirmPassword: 'Rahasia2026' }));
  accounts[username] = { token: l.token, id: d.user.USER_ID };
  return d;
}
test('GA membuat akun COO, HR, ADMIN, GA kedua, dan Finance approver', () => {
  mkUser('coo.aei', 'COO'); mkUser('hr.aei', 'HR'); mkUser('admin.aei', 'ADMIN'); mkUser('ga.staff', 'GA');
  mkUser('finance.aei', 'ADMIN', 'approval.finance');
  assert.strictEqual(G.Db.rows('USERS').length, 6);
});
test('username duplikat ditolak', () => { fail(call(gaToken, 'users.create', { USERNAME: 'hr.aei', FULL_NAME: 'X', ROLE: 'HR' }), 'VALIDATION'); });
test('non-GA tidak bisa membuat akun', () => { fail(call(accounts['hr.aei'].token, 'users.create', { USERNAME: 'zzzz', FULL_NAME: 'Z', ROLE: 'HR' }), 'FORBIDDEN'); });
test('akun terkunci setelah 5x gagal, GA dapat membuka kembali', () => {
  for (let i = 0; i < 5; i++) call(null, 'auth.login', { username: 'admin.aei', password: 'salah0000' });
  const r = fail(call(null, 'auth.login', { username: 'admin.aei', password: 'Rahasia2026' }), 'LOGIN_FAILED');
  assert(/terkunci/.test(r.error));
  ok(call(gaToken, 'users.setStatus', { USER_ID: accounts['admin.aei'].id, STATUS: 'Active' }));
  accounts['admin.aei'].token = ok(call(null, 'auth.login', { username: 'admin.aei', password: 'Rahasia2026' })).token;
});
test('reset password memaksa ganti password', () => {
  const d = ok(call(gaToken, 'users.resetPassword', { USER_ID: accounts['coo.aei'].id }));
  const l = ok(call(null, 'auth.login', { username: 'coo.aei', password: d.tempPassword }));
  assert(l.mustChangePassword);
  ok(call(l.token, 'auth.changePassword', { oldPassword: d.tempPassword, newPassword: 'Rahasia2026', confirmPassword: 'Rahasia2026' }));
  accounts['coo.aei'].token = l.token;
});
test('akun nonaktif langsung kehilangan sesi', () => {
  const t = accounts['ga.staff'].token;
  ok(call(gaToken, 'users.setStatus', { USER_ID: accounts['ga.staff'].id, STATUS: 'Inactive' }));
  fail(call(t, 'app.bootstrap'), 'AUTH_REQUIRED');
  ok(call(gaToken, 'users.setStatus', { USER_ID: accounts['ga.staff'].id, STATUS: 'Active' }));
  accounts['ga.staff'].token = ok(call(null, 'auth.login', { username: 'ga.staff', password: 'Rahasia2026' })).token;
});
test('GA tidak bisa menonaktifkan diri sendiri', () => { fail(call(gaToken, 'users.setStatus', { USER_ID: G.Db.rows('USERS')[0].USER_ID, STATUS: 'Inactive' }), 'VALIDATION'); });

console.log('Master Data & Asset');
let outletHO, outletCab, assetCat, budgetCat, expCat, vendorId, assetId;
test('GA membuat master data', () => {
  outletHO = ok(call(gaToken, 'module.create', { module: 'OUTLET', data: { OUTLET_CODE: 'HO', OUTLET_NAME: 'Head Office', OUTLET_TYPE: 'Head Office', STATUS: 'Aktif', PHONE: '0215551234' } })).OUTLET_ID;
  outletCab = ok(call(gaToken, 'module.create', { module: 'OUTLET', data: { OUTLET_CODE: '001', OUTLET_NAME: 'Cabang Uji', OUTLET_TYPE: 'Cabang', STATUS: 'Aktif' } })).OUTLET_ID;
  assetCat = ok(call(gaToken, 'module.create', { module: 'ASSET_CATEGORY', data: { CATEGORY_NAME: 'Elektronik' } })).CATEGORY_ID;
  budgetCat = ok(call(gaToken, 'module.create', { module: 'BUDGET_CATEGORY', data: { CATEGORY_NAME: 'Pemeliharaan Gedung' } })).CATEGORY_ID;
  expCat = ok(call(gaToken, 'module.create', { module: 'EXPENSE_CATEGORY', data: { CATEGORY_NAME: 'Perbaikan' } })).CATEGORY_ID;
  vendorId = ok(call(gaToken, 'module.create', { module: 'VENDOR', data: { VENDOR_NAME: 'Vendor Uji', PIC_NAME: 'PIC', PHONE: '+62811111', CATEGORY: 'Elektrikal', PRODUCTS: 'Jasa listrik', PARTNERSHIP_STATUS: 'Aktif' } })).VENDOR_ID;
  assert(/^MST-OTL-\d{6}-0001$/.test(outletHO));
  const v = G.Db.findBy('MASTER_VENDOR', 'VENDOR_ID', vendorId);
  assert.strictEqual(v.PHONE, '+62811111', 'nomor telepon harus tetap teks');
  assert.strictEqual(G.Db.findBy('MASTER_OUTLET', 'OUTLET_ID', outletHO).PHONE, '0215551234', 'angka 0 di depan harus tetap');
  assert.strictEqual(G.Db.findBy('MASTER_OUTLET', 'OUTLET_ID', outletCab).OUTLET_CODE, '001');
});
test('validasi server menolak data tidak lengkap', () => {
  const r = fail(call(gaToken, 'module.create', { module: 'ASSET', data: { ASSET_NAME: '' } }), 'VALIDATION');
  assert(/wajib diisi/.test(r.error));
});
test('formula injection dinetralkan', () => {
  const id = ok(call(gaToken, 'module.create', { module: 'ASSET_CATEGORY', data: { CATEGORY_NAME: '=HYPERLINK("x")' } })).CATEGORY_ID;
  assert.strictEqual(G.Db.findBy('MASTER_ASSET_CATEGORY', 'CATEGORY_ID', id).CATEGORY_NAME, '=HYPERLINK("x")');
});
test('input aset dengan ID otomatis + foto', () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  const a = ok(call(gaToken, 'module.create', {
    module: 'ASSET',
    data: { ASSET_NAME: 'Laptop', CATEGORY: assetCat, PURCHASE_DATE: '2026-12-01', PURCHASE_PRICE: 15000000, OUTLET_ID: outletHO, PIC_NAME: 'Budi', CONDITION: 'Baik', STATUS: 'Digunakan' },
    files: { PHOTO: [{ name: 'laptop.png', mimeType: 'image/png', data: png }] }
  }));
  assetId = a.ASSET_ID;
  assert(/^GA-AST-\d{6}-0001$/.test(assetId));
  assert(/^GA-DOC-/.test(a.PHOTO));
  const det = ok(call(gaToken, 'module.get', { module: 'ASSET', id: assetId }));
  assert.strictEqual(det.documents.length, 1);
  const doc = ok(call(accounts['admin.aei'].token, 'doc.get', { docId: a.PHOTO }));
  assert.strictEqual(doc.data, png);
  assert.strictEqual(det.record.PURCHASE_DATE, '2026-12-01');
});
test('file berbahaya ditolak', () => {
  fail(call(gaToken, 'module.create', { module: 'ASSET', data: { ASSET_NAME: 'X', CATEGORY: assetCat, PURCHASE_DATE: '2026-12-01', PURCHASE_PRICE: 1, OUTLET_ID: outletHO, PIC_NAME: 'B', CONDITION: 'Baik', STATUS: 'Aktif' }, files: { PHOTO: [{ name: 'x.html', mimeType: 'text/html', data: 'PGgxPg==' }] } }), 'VALIDATION');
});
test('ADMIN hanya bisa melihat, tidak bisa mengubah/menghapus', () => {
  const t = accounts['admin.aei'].token;
  ok(call(t, 'module.list', { module: 'ASSET' }));
  fail(call(t, 'module.update', { module: 'ASSET', id: assetId, data: {} }), 'FORBIDDEN');
  fail(call(t, 'module.archive', { module: 'ASSET', id: assetId, reason: 'x' }), 'FORBIDDEN');
  fail(call(t, 'audit.list', {}), 'FORBIDDEN');
});
test('pencarian & filter aset', () => {
  const r = ok(call(gaToken, 'module.list', { module: 'ASSET', search: 'lapt', filters: { OUTLET_ID: outletHO, STATUS: 'Digunakan' } }));
  assert.strictEqual(r.total, 1);
  assert.strictEqual(ok(call(gaToken, 'module.list', { module: 'ASSET', filters: { STATUS: 'Rusak' } })).total, 0);
});
test('mutasi lokasi aset tercatat dan lokasi tidak bisa diubah lewat edit', () => {
  ok(call(gaToken, 'module.update', { module: 'ASSET', id: assetId, data: { ASSET_NAME: 'Laptop Kantor', CATEGORY: assetCat, PURCHASE_DATE: '2026-12-01', PURCHASE_PRICE: 15000000, OUTLET_ID: outletCab, PIC_NAME: 'Siapa', CONDITION: 'Baik', STATUS: 'Digunakan' } }));
  let a = G.Db.findBy('GA_ASSET', 'ASSET_ID', assetId);
  assert.strictEqual(a.OUTLET_ID, outletHO); assert.strictEqual(a.ASSET_NAME, 'Laptop Kantor');
  ok(call(gaToken, 'asset.mutate', { id: assetId, type: 'Mutasi Lokasi', toOutlet: outletCab, toPic: 'Sari', reason: 'Dipindah ke cabang' }));
  G.Db.invalidate(); a = G.Db.findBy('GA_ASSET', 'ASSET_ID', assetId);
  assert.strictEqual(a.OUTLET_ID, outletCab); assert.strictEqual(a.PIC_NAME, 'Sari');
  const h = ok(call(gaToken, 'asset.history', { id: assetId }));
  assert.strictEqual(h.mutations.length, 1);
});

console.log('Maintenance');
let ticket;
test('tiket maintenance -> approval HR -> progress -> selesai', () => {
  ticket = ok(call(gaToken, 'module.create', { module: 'MAINTENANCE', data: { REPORT_DATE: '2026-12-20', OUTLET_ID: outletCab, ASSET_ID: assetId, REPORTER_NAME: 'Andi', DAMAGE_CATEGORY: 'Listrik', DESCRIPTION: 'Lampu mati', PRIORITY: 'High', ESTIMATED_COST: 500000, VENDOR_ID: vendorId, SCHEDULED_DATE: '2026-12-01' } })).TICKET_ID;
  assert(/^GA-MTN-/.test(ticket));
  ok(call(gaToken, 'module.setStatus', { module: 'MAINTENANCE', id: ticket, status: 'Under Review' }));
  let r = ok(call(gaToken, 'approval.submit', { module: 'MAINTENANCE', id: ticket }));
  assert.strictEqual(r.STATUS, 'Waiting Approval');
  fail(call(accounts['coo.aei'].token, 'approval.decide', { module: 'MAINTENANCE', id: ticket, decision: 'APPROVE' }), 'FORBIDDEN');
  r = ok(call(accounts['hr.aei'].token, 'approval.decide', { module: 'MAINTENANCE', id: ticket, decision: 'APPROVE', note: 'OK' }));
  assert.strictEqual(r.STATUS, 'In Progress');
  ok(call(gaToken, 'maintenance.progress', { id: ticket, progress: 50, note: 'Sedang dikerjakan' }));
  fail(call(gaToken, 'maintenance.progress', { id: ticket, progress: 100, complete: true, actualCost: 450000 }), 'VALIDATION');
  r = ok(call(gaToken, 'maintenance.progress', { id: ticket, progress: 100, complete: true, actualCost: 450000, files: { COMPLETION_PROOF: [{ name: 'bukti.pdf', mimeType: 'application/pdf', data: 'JVBERi0=' }] } }));
  assert.strictEqual(r.STATUS, 'Completed');
});
test('pengecekan maintenance terlambat membuat notifikasi', () => {
  const t2 = ok(call(gaToken, 'module.create', { module: 'MAINTENANCE', data: { REPORT_DATE: '2026-12-01', OUTLET_ID: outletCab, REPORTER_NAME: 'Andi', DAMAGE_CATEGORY: 'Bangunan', DESCRIPTION: 'Atap bocor', PRIORITY: 'Medium', ESTIMATED_COST: 0, SCHEDULED_DATE: '2026-12-02' } })).TICKET_ID;
  G.dailyJob();
  G.Db.invalidate();
  assert(G.Db.rows('NOTIFICATION_LOG').some(n => n.TYPE === 'MAINTENANCE_OVERDUE' && n.REF_ID === t2));
  G.dailyJob(); G.Db.invalidate();
  assert.strictEqual(G.Db.rows('NOTIFICATION_LOG').filter(n => n.TYPE === 'MAINTENANCE_OVERDUE' && n.REF_ID === t2).length, 1, 'tidak duplikat');
});

console.log('Budget & Approval Matrix');
let budgetId;
const bData = () => ({ TITLE: 'Renovasi Cabang', CATEGORY: budgetCat, SCOPE: 'Cabang', OUTLET_ID: outletCab, PERIOD_TYPE: 'Bulanan', PERIOD_YEAR: 2026, PERIOD_MONTH: '12', ESTIMATED_COST: 10000000, REQUESTED_AMOUNT: 10000000, DESCRIPTION: 'Perbaikan fasad' });
test('validasi anggaran cabang wajib outlet', () => {
  const d = bData(); d.OUTLET_ID = '';
  fail(call(gaToken, 'module.create', { module: 'BUDGET', data: d }), 'VALIDATION');
});
test('GA mengajukan anggaran -> Waiting Finance', () => {
  budgetId = ok(call(gaToken, 'module.create', { module: 'BUDGET', data: bData() })).BUDGET_ID;
  assert(/^GA-BDG-\d{6}-0001$/.test(budgetId));
  const r = ok(call(gaToken, 'approval.submit', { module: 'BUDGET', id: budgetId }));
  assert.strictEqual(r.STATUS, 'Waiting Finance');
  fail(call(gaToken, 'module.update', { module: 'BUDGET', id: budgetId, data: bData() }), 'VALIDATION');
});
test('HR tidak bisa melompati tahap Finance', () => {
  fail(call(accounts['hr.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE' }), 'FORBIDDEN');
});
test('ADMIN biasa tanpa kewenangan tidak bisa approve', () => {
  fail(call(accounts['admin.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE' }), 'FORBIDDEN');
});
test('revisi wajib catatan; Finance minta revisi; GA revisi & kirim ulang', () => {
  fail(call(accounts['finance.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'REVISION' }), 'VALIDATION');
  const r = ok(call(accounts['finance.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'REVISION', note: 'Lampirkan RAB' }));
  assert.strictEqual(r.STATUS, 'Revision Required');
  const d = bData(); d.REQUESTED_AMOUNT = 9000000;
  ok(call(gaToken, 'module.update', { module: 'BUDGET', id: budgetId, data: d }));
  assert.strictEqual(ok(call(gaToken, 'approval.submit', { module: 'BUDGET', id: budgetId })).STATUS, 'Waiting Finance');
});
test('Finance -> HR (memangkas nominal) -> COO -> Approved', () => {
  ok(call(accounts['finance.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE', note: 'Dana tersedia' }));
  fail(call(accounts['finance.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE' }), 'FORBIDDEN');
  fail(call(accounts['hr.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE', approvedAmount: 99999999 }), 'VALIDATION');
  let r = ok(call(accounts['hr.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE', approvedAmount: 8000000, note: 'Disesuaikan' }));
  assert.strictEqual(r.STATUS, 'Waiting COO');
  const pend = ok(call(accounts['coo.aei'].token, 'approval.pending'));
  assert(pend.some(p => p.id === budgetId));
  r = ok(call(accounts['coo.aei'].token, 'approval.decide', { module: 'BUDGET', id: budgetId, decision: 'APPROVE', note: 'Setuju' }));
  assert.strictEqual(r.STATUS, 'Approved');
  assert.strictEqual(Number(r.APPROVED_AMOUNT), 8000000);
  assert.strictEqual(Number(r.REMAINING_AMOUNT), 8000000);
  const hist = ok(call(gaToken, 'approval.history', { module: 'BUDGET', id: budgetId }));
  const coo = hist.find(h => h.STEP_ROLE === 'COO');
  assert(coo.APPROVER_NAME && coo.APPROVER_ROLE === 'COO' && coo.DECIDED_AT && coo.NOTE === 'Setuju' && Number(coo.REQUESTED_AMOUNT) === 9000000 && Number(coo.APPROVED_AMOUNT) === 8000000);
});
test('GA tidak boleh menyetujui pengajuan miliknya sendiri', () => {
  ok(call(gaToken, 'module.create', { module: 'APPROVAL_MATRIX', data: { MODULE: 'BUDGET', CATEGORY: 'Pemeliharaan Gedung', MIN_AMOUNT: 0, MAX_AMOUNT: 1000000, STEPS: 'ga', PRIORITY: 10, ACTIVE: 'Ya' } }));
  const d = bData(); d.REQUESTED_AMOUNT = 500000; d.ESTIMATED_COST = 500000;
  const id = ok(call(gaToken, 'module.create', { module: 'BUDGET', data: d })).BUDGET_ID;
  assert.strictEqual(ok(call(gaToken, 'approval.submit', { module: 'BUDGET', id })).STATUS, 'Under Review');
  fail(call(gaToken, 'approval.decide', { module: 'BUDGET', id, decision: 'APPROVE' }), 'SELF_APPROVAL');
  assert.strictEqual(ok(call(accounts['ga.staff'].token, 'approval.decide', { module: 'BUDGET', id, decision: 'APPROVE' })).STATUS, 'Approved');
});
test('aturan matriks tidak valid ditolak', () => {
  fail(call(gaToken, 'module.create', { module: 'APPROVAL_MATRIX', data: { MODULE: 'BUDGET', CATEGORY: '*', MIN_AMOUNT: 0, STEPS: 'HR>BOS', PRIORITY: 5, ACTIVE: 'Ya' } }), 'VALIDATION');
});

console.log('Expense & kontrol anggaran');
const receipt = { RECEIPT: [{ name: 'nota.jpg', mimeType: 'image/jpeg', data: '/9j/4AAQ' }] };
test('biaya wajib bukti transaksi', () => {
  fail(call(gaToken, 'module.create', { module: 'EXPENSE', data: { TRANSACTION_DATE: '2026-12-10', OUTLET_ID: outletCab, CATEGORY: expCat, DESCRIPTION: 'Cat', AMOUNT: 1000, PAYMENT_STATUS: 'Lunas' } }), 'VALIDATION');
});
test('realisasi mengurangi sisa anggaran dan notifikasi mendekati batas', () => {
  const e = ok(call(gaToken, 'module.create', { module: 'EXPENSE', data: { TRANSACTION_DATE: '2026-12-10', OUTLET_ID: outletCab, CATEGORY: expCat, DESCRIPTION: 'Cat & material', AMOUNT: 7500000, BUDGET_REF: budgetId, PAYMENT_STATUS: 'Lunas', VENDOR_ID: vendorId }, files: receipt }));
  assert(/^GA-EXP-/.test(e.EXPENSE_ID));
  G.Db.invalidate();
  const b = G.Db.findBy('GA_BUDGET', 'BUDGET_ID', budgetId);
  assert.strictEqual(b.REALIZED_AMOUNT, 7500000); assert.strictEqual(b.REMAINING_AMOUNT, 500000);
  assert(G.Db.rows('NOTIFICATION_LOG').some(n => n.TYPE === 'BUDGET_WARNING' && n.REF_ID === budgetId));
});
test('biaya melebihi sisa anggaran ditolak', () => {
  fail(call(gaToken, 'module.create', { module: 'EXPENSE', data: { TRANSACTION_DATE: '2026-12-11', OUTLET_ID: outletCab, CATEGORY: expCat, DESCRIPTION: 'Tambahan', AMOUNT: 600000, BUDGET_REF: budgetId, PAYMENT_STATUS: 'Lunas' }, files: receipt }), 'BUDGET_EXCEEDED');
});
test('laporan biaya per periode/kategori/cabang', () => {
  const r = ok(call(accounts['coo.aei'].token, 'expense.report', { dateFrom: '2026-12-01', dateTo: '2026-12-31' }));
  assert.strictEqual(r.total, 7500000);
  assert.strictEqual(r.byOutlet['001 - Cabang Uji'], 7500000);
});

console.log('Procurement');
test('procurement Draft -> Submitted -> approval HR>COO -> Ordered -> Received -> Completed', () => {
  const p = ok(call(gaToken, 'module.create', { module: 'PROCUREMENT', data: { REQUEST_DATE: '2026-12-15', OUTLET_ID: outletHO, REQUESTER_NAME: 'Rina', ITEM_NAME: 'Kursi', PROCUREMENT_CATEGORY: 'Furnitur', QUANTITY: 4, ESTIMATED_PRICE: 750000, VENDOR_QUOTES: [{ vendor: 'A', price: 750000 }, { vendor: 'B', price: 800000 }] } }));
  assert.strictEqual(Number(p.TOTAL_AMOUNT), 3000000);
  const id = p.PROCUREMENT_ID;
  ok(call(gaToken, 'module.setStatus', { module: 'PROCUREMENT', id, status: 'Submitted' }));
  assert.strictEqual(ok(call(gaToken, 'approval.submit', { module: 'PROCUREMENT', id })).STATUS, 'Waiting Approval');
  ok(call(accounts['hr.aei'].token, 'approval.decide', { module: 'PROCUREMENT', id, decision: 'APPROVE' }));
  assert.strictEqual(ok(call(accounts['coo.aei'].token, 'approval.decide', { module: 'PROCUREMENT', id, decision: 'APPROVE' })).STATUS, 'Approved');
  fail(call(gaToken, 'module.setStatus', { module: 'PROCUREMENT', id, status: 'Ordered' }), 'VALIDATION');
  ok(call(gaToken, 'module.setStatus', { module: 'PROCUREMENT', id, status: 'Ordered', files: { PURCHASE_PROOF: [{ name: 'po.pdf', mimeType: 'application/pdf', data: 'JVBERi0=' }] } }));
  ok(call(gaToken, 'procurement.receive', { id, receiverName: 'Satpam HO', receivedDate: '2026-12-20', files: { RECEIPT_PROOF: [{ name: 'terima.jpg', mimeType: 'image/jpeg', data: '/9j/4AAQ' }] } }));
  const done = ok(call(gaToken, 'module.setStatus', { module: 'PROCUREMENT', id, status: 'Completed', files: { PAYMENT_PROOF: [{ name: 'bayar.pdf', mimeType: 'application/pdf', data: 'JVBERi0=' }] } }));
  assert.strictEqual(done.STATUS, 'Completed');
  G.Db.invalidate();
  assert(G.Db.rows('NOTIFICATION_LOG').some(n => n.TYPE === 'PROCUREMENT_DONE'));
});
test('procurement ditolak COO', () => {
  const id = ok(call(gaToken, 'module.create', { module: 'PROCUREMENT', data: { REQUEST_DATE: '2026-12-15', OUTLET_ID: outletHO, REQUESTER_NAME: 'Rina', ITEM_NAME: 'Meja', PROCUREMENT_CATEGORY: 'Furnitur', QUANTITY: 1, ESTIMATED_PRICE: 100000, VENDOR_ID: vendorId } })).PROCUREMENT_ID;
  ok(call(gaToken, 'approval.submit', { module: 'PROCUREMENT', id }));
  ok(call(accounts['hr.aei'].token, 'approval.decide', { module: 'PROCUREMENT', id, decision: 'APPROVE' }));
  assert.strictEqual(ok(call(accounts['coo.aei'].token, 'approval.decide', { module: 'PROCUREMENT', id, decision: 'REJECT', note: 'Belum prioritas' })).STATUS, 'Rejected');
});

console.log('Vendor, Request, Dashboard, Report, Log, Notifikasi');
test('evaluasi & riwayat vendor', () => {
  ok(call(gaToken, 'vendor.evaluate', { id: vendorId, quality: 5, timeliness: 4, price: 4, service: 5, note: 'Baik' }));
  fail(call(gaToken, 'vendor.evaluate', { id: vendorId, quality: 9, timeliness: 4, price: 4, service: 5 }), 'VALIDATION');
  const d = ok(call(accounts['hr.aei'].token, 'vendor.detail', { id: vendorId }));
  assert.strictEqual(d.averageScore, 4.5); assert(d.maintenance.length >= 1); assert(d.expenses.length === 1);
});
test('permintaan GA dan alur status', () => {
  const id = ok(call(gaToken, 'module.create', { module: 'REQUEST', data: { REQUEST_DATE: '2026-12-21', OUTLET_ID: outletCab, REQUESTER_NAME: 'Kepala Cabang', REQUEST_TYPE: 'Kebersihan', TITLE: 'Jasa kebersihan', DESCRIPTION: 'Butuh cleaning service', PRIORITY: 'Low' } })).REQUEST_ID;
  assert(/^GA-REQ-\d{6}-0001$/.test(id));
  fail(call(gaToken, 'module.setStatus', { module: 'REQUEST', id, status: 'Completed' }), 'VALIDATION');
  fail(call(gaToken, 'module.setStatus', { module: 'REQUEST', id, status: 'Pending' }), 'VALIDATION');
  ok(call(gaToken, 'module.setStatus', { module: 'REQUEST', id, status: 'Pending', note: 'Menunggu vendor' }));
});
test('dashboard overview menghitung data dari sheet', () => {
  const d = ok(call(accounts['coo.aei'].token, 'dashboard.overview', { year: '2026' }));
  assert.strictEqual(d.kpi.totalAssets, 1); assert.strictEqual(d.kpi.totalOutlets, 2);
  assert.strictEqual(d.kpi.totalMaintenance, 2); assert.strictEqual(d.kpi.totalProcurement, 2);
  assert.strictEqual(d.kpi.budgetApproved, 8500000); assert.strictEqual(d.kpi.budgetRealized, 7500000);
  assert.strictEqual(d.kpi.pendingRequests, 1);
  assert.strictEqual(d.charts.monthlyBudget[11].realized, 7500000);
  assert(d.recentActivity.length > 0);
});
test('laporan per modul & per cabang', () => {
  const r = ok(call(accounts['hr.aei'].token, 'report.generate', { type: 'budget', year: '2026', scope: 'CABANG' }));
  assert.strictEqual(r.rows.length, 2); assert.strictEqual(r.totals.APPROVED_AMOUNT, 8500000);
  assert.strictEqual(r.rows[0].CATEGORY, 'Pemeliharaan Gedung');
  const o = ok(call(accounts['hr.aei'].token, 'report.generate', { type: 'outlet', year: '2026' }));
  assert.strictEqual(o.rows.length, 2);
  const m = ok(call(accounts['hr.aei'].token, 'report.monitoring', {}));
  assert(m.budgets.length === 2 && Array.isArray(m.approvals));
});
test('arsip (bukan hapus) + wajib alasan + pulihkan', () => {
  fail(call(gaToken, 'module.archive', { module: 'VENDOR', id: vendorId }), 'VALIDATION');
  ok(call(gaToken, 'module.archive', { module: 'VENDOR', id: vendorId, reason: 'Tidak dipakai' }));
  assert.strictEqual(ok(call(gaToken, 'module.list', { module: 'VENDOR' })).total, 0);
  assert.strictEqual(ok(call(gaToken, 'module.list', { module: 'VENDOR', onlyArchived: true })).total, 1);
  ok(call(gaToken, 'module.restore', { module: 'VENDOR', id: vendorId }));
  fail(call(gaToken, 'module.archive', { module: 'BUDGET', id: budgetId, reason: 'x' }), 'VALIDATION');
});
test('audit log mencatat login, akun, role, approval', () => {
  const r = ok(call(accounts['coo.aei'].token, 'audit.list', { pageSize: 500 }));
  const acts = new Set(r.rows.map(x => x.ACTION));
  ['LOGIN', 'LOGIN_FAILED', 'ACCOUNT_LOCKED', 'CREATE_USER', 'RESET_PASSWORD', 'CREATE', 'UPDATE', 'ARCHIVE', 'SUBMIT_APPROVAL', 'APPROVAL_APPROVED', 'APPROVAL_REJECTED', 'APPROVAL_REVISION_REQUIRED', 'STATUS_CHANGE', 'ASSET_MUTATION', 'ACCESS_DENIED'].forEach(a => assert(acts.has(a), 'tidak tercatat: ' + a));
  const sync = ok(call(gaToken, 'synclog.list', {}));
  assert(sync.rows.some(s => s.PROCESS === 'SETUP_DATABASE'));
});
test('perubahan role tercatat & matriks hak akses dapat diatur', () => {
  ok(call(gaToken, 'users.update', { USER_ID: accounts['admin.aei'].id, FULL_NAME: 'Admin', ROLE: 'HR' }));
  ok(call(gaToken, 'users.update', { USER_ID: accounts['admin.aei'].id, FULL_NAME: 'Admin', ROLE: 'ADMIN' }));
  const act = ok(call(gaToken, 'users.activity', { USER_ID: accounts['admin.aei'].id }));
  assert(act.logs.some(l => l.ACTION === 'CHANGE_ROLE'));
  const m = ok(call(gaToken, 'perm.get'));
  m.matrix.ADMIN.asset = ['view', 'export', 'create'];
  ok(call(gaToken, 'perm.save', { matrix: m.matrix }));
  const boot = ok(call(accounts['admin.aei'].token, 'app.bootstrap'));
  assert(boot.permissions['asset.create']);
});
test('error tak terduga dicatat di ERROR_LOG dengan kode', () => {
  const orig = G.Dashboard.overview;
  G.Dashboard.overview = () => { throw new Error('boom'); };
  const r = fail(call(gaToken, 'dashboard.overview', {}), 'SERVER_ERROR');
  G.Dashboard.overview = orig;
  assert(/ERR-/.test(r.error));
  assert(ok(call(gaToken, 'errorlog.list', {})).rows.some(e => e.MESSAGE === 'boom'));
});
test('notifikasi per pengguna & tandai dibaca', () => {
  const n = ok(call(gaToken, 'notif.list', {}));
  assert(n.unread > 0);
  ok(call(gaToken, 'notif.readAll'));
  assert.strictEqual(ok(call(gaToken, 'notif.list', {})).unread, 0);
  const hr = ok(call(accounts['hr.aei'].token, 'notif.list', {}));
  assert(hr.items.some(i => i.TYPE === 'APPROVAL_WAITING'));
});

console.log('Sumber Data Spreadsheet (link di master database)');
const { Spreadsheet } = require('./gas-mock');
const SRC_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd';
const srcUrl = 'https://docs.google.com/spreadsheets/d/' + SRC_ID + '/edit#gid=0';
function makeSource(rows) {
  const f = new Spreadsheet('Data Aset Cabang (uji)');
  const sh = f.getSheets()[0]; sh.name = 'Data Aset';
  sh.data = rows.map(r => r.slice());
  G._state.external[SRC_ID] = f;
  return sh;
}
let sourceId;
const srcData = (extra) => Object.assign({ SOURCE_NAME: 'Aset Cabang Bandung', SPREADSHEET_URL: srcUrl, SHEET_NAME: 'Data Aset', DATASET: 'Aset', HEADER_ROW: 1, KEY_COLUMN: 'Kode Aset', ACTIVE: 'Ya' }, extra || {});
test('validasi link: bukan Google Sheets ditolak, master database ditolak', () => {
  fail(call(gaToken, 'module.create', { module: 'DATA_SOURCE', data: srcData({ SPREADSHEET_URL: 'https://contoh.com/file.xlsx' }) }), 'VALIDATION');
  fail(call(gaToken, 'module.create', { module: 'DATA_SOURCE', data: srcData({ SPREADSHEET_URL: 'https://docs.google.com/spreadsheets/d/' + G.CONFIG.SPREADSHEET_ID + '/edit' }) }), 'VALIDATION');
  fail(call(gaToken, 'module.create', { module: 'DATA_SOURCE', data: srcData({ SHEET_NAME: '' }) }), 'VALIDATION');
});
test('hak akses: HR/COO/ADMIN hanya melihat, tidak bisa menambah atau sinkron', () => {
  fail(call(accounts['coo.aei'].token, 'module.create', { module: 'DATA_SOURCE', data: srcData() }), 'FORBIDDEN');
  fail(call(accounts['admin.aei'].token, 'module.create', { module: 'DATA_SOURCE', data: srcData() }), 'FORBIDDEN');
  ok(call(accounts['coo.aei'].token, 'source.summary'));
  ok(call(accounts['hr.aei'].token, 'source.data', {}));
});
test('GA menambah sumber; ID spreadsheet diambil dari link; muncul di DAFTAR_LINK', () => {
  makeSource([['Kode Aset', 'Nama Aset', 'Tanggal Beli', 'Harga'], ['AST-001', 'AC Daikin', new Date('2026-03-05T00:00:00+07:00'), 4500000], ['AST-002', 'Genset', '', 12000000]]);
  const r = ok(call(gaToken, 'module.create', { module: 'DATA_SOURCE', data: srcData() }));
  sourceId = r.SOURCE_ID;
  assert(/^MST-SRC-\d{6}-0001$/.test(sourceId));
  assert.strictEqual(r.SPREADSHEET_ID, SRC_ID);
  assert.strictEqual(r.LAST_SYNC_STATUS, 'Belum disinkronkan');
  const flat = JSON.stringify(G._state.ss.getSheetByName('DAFTAR_LINK').data);
  assert(flat.includes('SUMBER DATA') && flat.includes(SRC_ID) && flat.includes('Aset Cabang Bandung'));
  fail(call(gaToken, 'module.create', { module: 'DATA_SOURCE', data: srcData({ SOURCE_NAME: 'Duplikat' }) }), 'VALIDATION');
});
test('tes koneksi membaca header & contoh baris tanpa menyimpan data', () => {
  const t = ok(call(gaToken, 'source.test', { id: sourceId }));
  assert.strictEqual(JSON.stringify(t.headers), JSON.stringify(['Kode Aset', 'Nama Aset', 'Tanggal Beli', 'Harga']));
  assert.strictEqual(t.validRows, 2);
  assert.strictEqual(t.sample[0]['Tanggal Beli'], '2026-03-05');
  assert.strictEqual(G.Db.rows('GA_SOURCE_DATA').length, 0);
  fail(call(accounts['hr.aei'].token, 'source.test', { id: sourceId }), 'FORBIDDEN');
});
test('sinkronisasi menarik data, kunci = kolom ID sumber, dicatat di SYNC_LOG', () => {
  const r = ok(call(gaToken, 'source.sync', { id: sourceId }));
  assert.strictEqual(r.status, 'SUCCESS'); assert.strictEqual(r.added, 2);
  const rows = G.Db.rows('GA_SOURCE_DATA');
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].RECORD_ID, sourceId + '-AST-001');
  assert(ok(call(gaToken, 'synclog.list', {})).rows.some(l => l.PROCESS === 'SYNC_SOURCE' && l.STATUS === 'SUCCESS' && l.DETAIL.includes(sourceId)));
  const d = ok(call(accounts['hr.aei'].token, 'source.data', { sourceId }));
  assert.strictEqual(d.total, 2);
  assert.strictEqual(JSON.stringify(d.columns), JSON.stringify(['Kode Aset', 'Nama Aset', 'Tanggal Beli', 'Harga']));
  const ac = d.rows.find(x => x.key === 'AST-001');
  assert.strictEqual(ac.data.Harga, 4500000);
  assert.strictEqual(ac.data['Tanggal Beli'], '2026-03-05');
});
test('sinkron ulang: baris berubah diperbarui, baris hilang ditandai (tidak dihapus), tidak ada duplikat', () => {
  const sh = G._state.external[SRC_ID].getSheets()[0];
  sh.data = [['Kode Aset', 'Nama Aset', 'Tanggal Beli', 'Harga'], ['AST-002', 'Genset', '', 12500000], ['AST-003', 'Kursi', '', 750000]];
  const r = ok(call(gaToken, 'source.sync', { id: sourceId }));
  assert.strictEqual(r.added, 1); assert.strictEqual(r.changed, 1); assert.strictEqual(r.removed, 1);
  const rows = G.Db.rows('GA_SOURCE_DATA');
  assert.strictEqual(rows.length, 3);
  assert(G.Util.bool(rows.find(x => x.SOURCE_KEY === 'AST-001').IS_DELETED_AT_SOURCE));
  assert.strictEqual(ok(call(gaToken, 'source.data', { sourceId })).total, 2);
  assert.strictEqual(ok(call(gaToken, 'source.data', { sourceId, includeDeleted: true })).total, 3);
  assert.strictEqual(ok(call(gaToken, 'source.data', { search: 'kursi' })).total, 1);
});
test('kunci kosong & duplikat ditolak per baris (status PARTIAL), baris lain tetap masuk', () => {
  const sh = G._state.external[SRC_ID].getSheets()[0];
  sh.data = [['Kode Aset', 'Nama Aset', 'Tanggal Beli', 'Harga'], ['AST-002', 'Genset', '', 12500000], ['', 'Tanpa kode', '', 1], ['AST-002', 'Ganda', '', 2], ['AST-003', 'Kursi', '', 750000]];
  const r = ok(call(gaToken, 'source.sync', { id: sourceId }));
  assert.strictEqual(r.status, 'PARTIAL'); assert.strictEqual(r.rejected, 2);
  const src = G.Db.findBy('MASTER_DATA_SOURCE', 'SOURCE_ID', sourceId);
  assert(/Baris 3: kolom kunci/.test(src.LAST_SYNC_MESSAGE) && /duplikat/.test(src.LAST_SYNC_MESSAGE));
});
test('error sumber: sheet tidak ada, kolom kunci tidak ada, tanpa akses -> FAILED dengan pesan jelas', () => {
  ok(call(gaToken, 'module.update', { module: 'DATA_SOURCE', id: sourceId, data: srcData({ SHEET_NAME: 'Tidak Ada' }) }));
  let r = ok(call(gaToken, 'source.sync', { id: sourceId }));
  assert.strictEqual(r.status, 'FAILED'); assert(/tidak ditemukan.*Data Aset/.test(r.message));
  ok(call(gaToken, 'module.update', { module: 'DATA_SOURCE', id: sourceId, data: srcData({ KEY_COLUMN: 'Kode Salah' }) }));
  r = ok(call(gaToken, 'source.sync', { id: sourceId }));
  assert.strictEqual(r.status, 'FAILED'); assert(/Kolom kunci "Kode Salah" tidak ditemukan/.test(r.message));
  ok(call(gaToken, 'module.update', { module: 'DATA_SOURCE', id: sourceId, data: srcData() }));
  const saved = G._state.external[SRC_ID]; delete G._state.external[SRC_ID];
  r = ok(call(gaToken, 'source.sync', { id: sourceId }));
  assert.strictEqual(r.status, 'FAILED'); assert(/akses minimal Viewer/.test(r.message));
  assert.strictEqual(G.Db.findBy('MASTER_DATA_SOURCE', 'SOURCE_ID', sourceId).LAST_SYNC_STATUS, 'FAILED');
  assert.strictEqual(G.Db.rows('GA_SOURCE_DATA').filter(x => !G.Util.bool(x.IS_DELETED_AT_SOURCE)).length, 2, 'data lama tidak boleh hilang saat sinkron gagal');
  G._state.external[SRC_ID] = saved;
});
test('header ganda ditolak; tanpa kolom kunci tetap bisa dengan peringatan', () => {
  const sh = G._state.external[SRC_ID].getSheets()[0];
  const keep = sh.data;
  sh.data = [['Kode Aset', 'Kode Aset'], ['A', 'B']];
  assert.strictEqual(ok(call(gaToken, 'source.sync', { id: sourceId })).status, 'FAILED');
  sh.data = keep;
  ok(call(gaToken, 'module.update', { module: 'DATA_SOURCE', id: sourceId, data: srcData({ KEY_COLUMN: '' }) }));
  const t = ok(call(gaToken, 'source.test', { id: sourceId }));
  assert(t.warnings.length === 1);
  ok(call(gaToken, 'module.update', { module: 'DATA_SOURCE', id: sourceId, data: srcData() }));
});
test('sinkronisasi semua sumber + notifikasi GA bila gagal + ringkasan dashboard', () => {
  const r = ok(call(gaToken, 'source.syncAll'));
  assert.strictEqual(r.total, 1); assert.strictEqual(r.failed, 0);
  ok(call(gaToken, 'module.create', { module: 'DATA_SOURCE', data: srcData({ SOURCE_NAME: 'Sumber Rusak', SPREADSHEET_URL: 'https://docs.google.com/spreadsheets/d/1ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ/edit', SHEET_NAME: 'X' }) }));
  const r2 = ok(call(gaToken, 'source.syncAll'));
  assert.strictEqual(r2.failed, 1);
  assert(ok(call(gaToken, 'notif.list', {})).items.some(i => i.TYPE === 'SYNC_FAILED'));
  const s = ok(call(accounts['coo.aei'].token, 'source.summary'));
  assert.strictEqual(s.total, 2); assert.strictEqual(s.failed, 1); assert.strictEqual(s.rows, 2);
  fail(call(accounts['coo.aei'].token, 'source.syncAll'), 'FORBIDDEN');
});
test('job harian ikut menyinkronkan sumber data', () => {
  const before = G.Db.rows('SYNC_LOG').filter(l => l.PROCESS === 'SYNC_ALL_SOURCES').length;
  G.dailyJob();
  G.Db.invalidate();
  assert(G.Db.rows('SYNC_LOG').filter(l => l.PROCESS === 'SYNC_ALL_SOURCES').length > before);
});
test('backup database', () => {
  const r = ok(call(gaToken, 'system.backup'));
  assert(/AEI_DATABASE_GENERAL_AFFAIRS_BACKUP_/.test(r.name));
  fail(call(accounts['hr.aei'].token, 'system.backup'), 'FORBIDDEN');
});
test('logout mengakhiri sesi', () => {
  ok(call(accounts['hr.aei'].token, 'auth.logout'));
  fail(call(accounts['hr.aei'].token, 'app.bootstrap'), 'AUTH_REQUIRED');
});

console.log('\n' + passed + ' tes lulus' + (process.exitCode ? ', ADA YANG GAGAL' : ''));
