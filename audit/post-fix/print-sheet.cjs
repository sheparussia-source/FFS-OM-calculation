'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const root = path.join(__dirname, '..', '..');
const outDir = __dirname;
const userData = path.join(os.tmpdir(), 'ffs-print-check');

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

class Cdp {
  constructor(url) { this.ws = new WebSocket(url); this.n = 1; this.p = new Map(); }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (!message.id || !this.p.has(message.id)) return;
        const job = this.p.get(message.id);
        this.p.delete(message.id);
        message.error ? job.reject(new Error(JSON.stringify(message.error))) : job.resolve(message.result);
      });
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.n++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.p.set(id, { resolve, reject }));
  }
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(root, url === '/' ? 'index.html' : url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('no');
      return;
    }
    const ext = path.extname(file);
    const type = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
  const server = await startServer();
  const port = server.address().port;
  const debug = 9300 + (port % 100);
  const chrome = spawn('google-chrome', [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--remote-debugging-port=' + debug,
    '--window-size=1400,900',
    '--user-data-dir=' + userData,
    'about:blank'
  ], { stdio: 'ignore' });
  try {
    let cdp;
    for (let i = 0; i < 40; i++) {
      try {
        const info = await (await fetch('http://127.0.0.1:' + debug + '/json/version')).json();
        cdp = new Cdp(info.webSocketDebuggerUrl);
        await cdp.open();
        break;
      } catch (error) { await sleep(150); }
    }
    if (!cdp) throw new Error('Chrome не открыл отладочный порт');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => cdp.send(method, params, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' });
    await sleep(1200);
    const expr = `(() => {
      const text = 'Сетка не разобрана';
      const real = FFS.profileCrossingWarning;
      const bench = (label, fn) => {
        const t0 = performance.now();
        fn();
        return { label, ms: Math.round((performance.now() - t0) * 10) / 10 };
      };
      const run = () => {
        const rows = [];
        FFS.loadDefaultTemplate();
        FFS.syncStateToInputs();
        rows.push(bench('поле B', () => {
          FFS.state.B = 900;
          FFS.recalcBalance(FFS.state);
          FFS.updateBadgesAndSummary();
        }));
        rows.push(bench('перетаскивание B2, 30 шагов', () => {
          for (let b2 = 80; b2 <= 160; b2 += 2) {
            FFS.state.B2 = b2;
            FFS.recalcBalance(FFS.state);
            FFS.updateBadgesAndSummary();
          }
        }));
        rows.push(bench('ход 0-100', () => {
          for (let fold = 0; fold <= 100; fold += 5) {
            FFS.ui.foldPct = fold;
            FFS.updateBadgesAndSummary();
          }
        }));
        rows.push(bench('нестандарт', () => {
          Object.assign(FFS.state, { autoB: true, autoB4: false, B1: 373, B2: 269, B3: 41, B4: 368, T1: 124, T2: 11 });
          FFS.recalcBalance(FFS.state);
          FFS.updateBadgesAndSummary();
        }));
        rows.push(bench('серия 20 правок', () => {
          for (let i = 0; i < 20; i++) {
            FFS.state.B1 = 200 + i * 10;
            FFS.state.B2 = 40 + i;
            FFS.recalcBalance(FFS.state);
            FFS.updateBadgesAndSummary();
          }
        }));
        return rows;
      };
      const withScan = run();
      FFS.profileCrossingWarning = () => null;
      const withoutScan = run();
      FFS.profileCrossingWarning = real;
      FFS.loadDefaultTemplate();
      document.getElementById('in-cutExtOn').checked = true;
      document.getElementById('in-cutExtPat').value = '3x6abc';
      document.getElementById('in-cutExtOn').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('in-cutExtPat').dispatchEvent(new Event('input', { bubbles: true }));
      FFS.preparePrintSheet();
      const list = document.getElementById('sym-list').innerText;
      const sheet = document.getElementById('print-sheet').innerText;
      return {
        withScan, withoutScan,
        listHasError: list.includes(text),
        listHasWord: list.includes('Ошибка'),
        operationsHaveGrid: sheet.includes('3x6abc'),
        operationsHaveExternal: sheet.includes('Внешние разрезы'),
        sheetHasError: sheet.includes(text) || sheet.includes('Ошибка'),
        pattern: FFS.state.cutExtPat
      };
    })()`;
    const result = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails).slice(0, 1200));
    const pdf = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
    const pdfPath = path.join(outDir, 'print-invalid-grid.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(pdf.data, 'base64'));
    const report = { ...result.result.value, pdf: path.basename(pdfPath), bytes: fs.statSync(pdfPath).size };
    fs.writeFileSync(path.join(outDir, 'print-timing.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    chrome.kill('SIGKILL');
    server.close();
  }
}

main().catch(error => { console.error(error); process.exit(1); });
