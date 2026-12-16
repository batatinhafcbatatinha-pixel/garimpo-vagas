// Benchmark of the local server (see PERFORMANCE.md). Starts `server.js` from <repoDir> on <port>,
// requests /api/jobs <runs> times per Accept-Encoding and prints bytes, latency and memory as JSON.
// Uses the data/ folder of <repoDir> as is (no scraping). Working set is read with PowerShell (Windows).
// usage: node scripts/bench-server.js [repoDir=.] [port=4391] [runs=15]
const { spawn, execSync } = require('child_process');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');

const [dir = '.', port = '4391', runs = '15'] = process.argv.slice(2);

const get = (path, enc) =>
  new Promise((resolve, reject) => {
    const t = performance.now();
    http.get({ host: '127.0.0.1', port, path, headers: enc ? { 'accept-encoding': enc } : {} }, (r) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => {
        const ms = performance.now() - t;
        const body = Buffer.concat(chunks);
        const e = r.headers['content-encoding'] || 'none';
        const plain = e === 'br' ? zlib.brotliDecompressSync(body) : e === 'gzip' ? zlib.gunzipSync(body) : body;
        resolve({ ms, bytes: body.length, enc: e, hash: crypto.createHash('sha1').update(plain).digest('hex').slice(0, 10) });
      });
    }).on('error', reject);
  });

const workingSetMB = (pid) =>
  execSync(`powershell -NoProfile -Command "$p=Get-Process -Id ${pid}; \\"$($p.WorkingSet64) $($p.PeakWorkingSet64)\\""`)
    .toString().trim().split(' ').map((x) => (Number(x) / 1048576).toFixed(1));

const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

(async () => {
  const t0 = performance.now();
  const p = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((r) => p.stdout.once('data', r));
    const startMs = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 1500));
    const [idle] = workingSetMB(p.pid);
    const out = {};
    for (const enc of ['gzip, deflate, br', 'gzip, deflate', null]) {
      const ms = [];
      let last;
      for (let i = 0; i < Number(runs); i++) ms.push((last = await get('/api/jobs', enc)).ms);
      out[enc || 'identity'] = { first_ms: ms[0].toFixed(0), median_ms: median(ms).toFixed(1), bytes: last.bytes, enc: last.enc, hash: last.hash };
    }
    const ix = await get('/', 'gzip, deflate, br');
    out.index = { bytes: ix.bytes, enc: ix.enc, hash: ix.hash };
    const [ws, peak] = workingSetMB(p.pid);
    console.log(JSON.stringify({ startMs: startMs.toFixed(0), idleWS_MB: idle, afterWS_MB: ws, peakWS_MB: peak, ...out }));
  } finally {
    p.kill();
  }
})();
