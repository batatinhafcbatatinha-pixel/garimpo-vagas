const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const { pickEncoding, encode } = require('../lib/compress');

test('pickEncoding: prefere br, depois gzip, e respeita q=0', () => {
  assert.strictEqual(pickEncoding('gzip, deflate, br, zstd'), 'br');
  assert.strictEqual(pickEncoding('gzip, deflate'), 'gzip');
  assert.strictEqual(pickEncoding('br;q=0, gzip;q=0.8'), 'gzip');
  assert.strictEqual(pickEncoding('*'), 'gzip');
  assert.strictEqual(pickEncoding('gzip;q=0'), 'identity');
  assert.strictEqual(pickEncoding(''), 'identity');
  assert.strictEqual(pickEncoding(undefined), 'identity');
});

test('encode: br e gzip voltam ao conteúdo original', async () => {
  const buf = Buffer.from(JSON.stringify({ jobs: Array.from({ length: 200 }, (_, i) => ({ id: `gupy:${i}`, title: 'Dev Júnior' })) }));
  assert.deepStrictEqual(zlib.brotliDecompressSync(await encode(buf, 'br')), buf);
  assert.deepStrictEqual(zlib.gunzipSync(await encode(buf, 'gzip')), buf);
  assert.strictEqual(await encode(buf, 'identity'), buf);
});
