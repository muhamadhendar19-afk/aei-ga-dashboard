/**
 * Server lokal untuk menguji UI: merakit Index.html seperti HtmlService (include),
 * mengganti CDN dengan paket lokal, dan meneruskan google.script.run ke backend simulator.
 * Jalankan: node tests/ui-server.js  (lalu buka http://localhost:8787)
 * Semua data di server ini hanya ada di memori dan hilang saat server dihentikan.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadBackend } = require('./gas-mock');

const SRC = path.join(__dirname, '..', 'src');
const G = loadBackend(SRC);
G.setupDatabase();
const tempLine = G._logs.find(l => l.includes('password sementara'));
const TEMP = tempLine.match(/password sementara: (\S+)/)[1];

function include(name) { return fs.readFileSync(path.join(SRC, name + '.html'), 'utf8'); }
function page() {
  let html = include('Index').replace(/<\?!=\s*include\('(\w+)'\);?\s*\?>/g, (_, n) => include(n));
  const libs = {
    'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js': '/lib/chart.js/dist/chart.umd.js',
    'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js': '/lib/xlsx/dist/xlsx.full.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js': '/lib/jspdf/dist/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js': '/lib/jspdf-autotable/dist/jspdf.plugin.autotable.min.js'
  };
  Object.keys(libs).forEach(k => { html = html.split(k).join(libs[k]); });
  html = html.replace(/<link[^>]+fonts\.googleapis[^>]+>/, '');
  const shim = `<script>
  window.google = { script: { get run() {
    var ok = function(){}, fail = function(){};
    var runner = {
      withSuccessHandler: function(f){ ok = f; return runner; },
      withFailureHandler: function(f){ fail = f; return runner; },
      api: function(req){ fetch('/api', { method: 'POST', body: JSON.stringify(req) }).then(function(r){ return r.json(); }).then(ok).catch(fail); }
    };
    return runner;
  } } };
  </script>`;
  return html.replace('<head>', '<head>' + shim);
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      G.Db.invalidate();
      const out = G.api(JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (req.url.startsWith('/lib/')) {
    const f = path.join(__dirname, 'node_modules', req.url.slice(5));
    if (fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': 'application/javascript' }); return res.end(fs.readFileSync(f)); }
  }
  if (req.url === '/' || req.url.startsWith('/?')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(page()); }
  res.writeHead(404); res.end();
});
const PORT = process.env.PORT || 8787;
server.listen(PORT, () => {
  console.log('UI lokal: http://localhost:' + PORT);
  console.log('Login awal -> username: ga.admin | password sementara: ' + TEMP);
  if (process.send) process.send({ temp: TEMP });
});
module.exports = { G, TEMP };
