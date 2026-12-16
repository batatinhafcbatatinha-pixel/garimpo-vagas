# Performance

## 2026-12-16 — compressed, cached `/api/jobs`

### What costs resources

Profiling the local server with the real `data/` folder (2,614 jobs + 229 concursos, `jobs.json` = 8.8 MB):

- Every `GET /api/jobs` re-read and re-parsed the 8.8 MB `jobs.json` (~50 ms), re-serialized it (~40 ms) and sent
  **9.4 MB of uncompressed JSON**. The page requests it on load, after every source that finishes during a refresh
  and after each refresh. Over Wi-Fi (the README's phone/TV use case) the transfer dominates.
- `index.html` (61 KB) and the other static files were also sent uncompressed.
- Scraping itself is network-bound: sources already run in parallel with timeouts, and headless browsers are capped at
  2 at a time (`BROWSER_SLOTS`). `build()` (classify + dedup of the whole index) takes ~20 ms warm, so re-running it
  when each source finishes is negligible next to the network time.

### Change

- `lib/compress.js` (Node built-in `zlib`, no new dependency): picks `br` > `gzip` > identity from `Accept-Encoding`
  (honouring `q=0`) and compresses asynchronously (brotli quality 4 / gzip level 4: close to max ratio, much faster).
- `server.js`: `/api/jobs` builds its body once and keeps the compressed result until `data/jobs.json`,
  `data/candidaturas.json` or `data/escondidas.json` changes (key = mtime + size of the three files), so a refresh,
  a new application mark or a hidden job invalidates it. Identity responses are not cached (would keep 9 MB in
  memory for a rare client). Static text files are compressed per request (`Vary: accept-encoding` everywhere).
- The response JSON is byte-for-byte the same (SHA-1 of the decoded body matched before/after).

### Results

Loopback, Node 26.13, Windows 11, 3 interleaved before/after server runs × 15 requests each; median of medians.

| Metric | Before | After |
| --- | --- | --- |
| `/api/jobs` bytes on the wire, browser (`gzip, deflate, br`) | 9,422,916 | 1,678,573 (br, −82%) |
| `/api/jobs` bytes on the wire, `gzip, deflate` only (e.g. Chrome over plain HTTP on LAN) | 9,422,916 | 2,332,642 (gzip, −75%) |
| `/api/jobs` bytes, client without compression | 9,422,916 | 9,422,916 |
| `/api/jobs` latency, repeat request, unchanged data (br) | 103.9 ms | 26.4 ms |
| `/api/jobs` latency, repeat request, unchanged data (gzip) | 104.5 ms | 32.0 ms |
| `/api/jobs` latency, first request after data changed (br) | 147 ms | 280 ms |
| `index.html` bytes on the wire | 61,254 | 18,474 (br) |
| Server start (spawn → listening) | 94–159 ms | 87–136 ms (no change, noise) |
| Peak working set after 45 requests | 201–265 MB | 210–225 MB (no change, noise) |

Note the trade-off: the first request after the data changes pays the compression (~150 ms of extra CPU on a
thread-pool thread, the event loop stays free); every later request and every byte over the network is cheaper.
On loopback the transfer of 9.4 MB is almost free, so the end-to-end gain on a phone/TV over Wi-Fi is larger than
the loopback numbers show, but it was not measured here (no second device).

The table above was measured on top of b6b731a, whose classifier version matched the saved data. Re-measured on
top of 6a3a2cd (classifier `VERSION` 6, same `data/` saved by version 5): until the next refresh, `loadData()`
re-classifies every saved job on each call, so the uncached endpoint gets much slower and the cache matters more
(2 interleaved runs × 10 requests, median):

| Metric (stale saved data, VERSION 5 → 6) | Before (6a3a2cd) | After |
| --- | --- | --- |
| `/api/jobs` latency, repeat request (br) | 440–458 ms | 5.7–6.5 ms |
| `/api/jobs` latency, first request after data changed (br) | 588–869 ms | 795–881 ms |
| `/api/jobs` bytes on the wire (br) | 9,459,825 | 1,681,806 |

### How to reproduce

```sh
# two copies of the repo with the same data/ folder: one at the old commit, one at this one
git worktree add ../garimpo-before b6b731a && cp -r data ../garimpo-before/
node scripts/bench-server.js ../garimpo-before 4391 15
node scripts/bench-server.js . 4392 15        # repeat both lines alternately, take medians
node -e "const z=require('zlib'),{loadData}=require('./lib/refresh');const s=Buffer.from(JSON.stringify(loadData()));for(const l of [1,4,6]){const t=performance.now();console.log('gzip',l,z.gzipSync(s,{level:l}).length,(performance.now()-t)|0,'ms')}"
```

### Not changed

- Headless Edge/Chrome for Indeed/Glassdoor: the code says those sites refuse plain HTTP clients; checking that
  would mean hitting the real sites, which this pass avoided. Browsers are already limited to 2 at a time.
- `refresh()` writes `jobs.json` once per finished source (~20 writes of 9 MB per full refresh). Measured cost is
  ~60 ms per save (build + stringify + write) against minutes of network time, and it lets the page show partial
  results, so it stays.
- Idle RSS (~40–48 MB) and startup (~0.1 s) are already small; requiring all sources up front costs ~28 ms.
- The page parses the full 9.4 MB JSON in the browser on each reload; paginating the API would change the frontend
  substantially and was out of scope.
