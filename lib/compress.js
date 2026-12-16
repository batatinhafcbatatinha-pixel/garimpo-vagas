// Compressão das respostas do servidor (só módulos do Node). /api/jobs tem ~9 MB de JSON; comprimido
// fica com ~2 MB, o que pesa no celular e na TV pelo Wi-Fi.
const zlib = require('zlib');
const { promisify } = require('util');

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

// Melhor codificação que o cliente aceita: br, gzip ou nenhuma. Respeita "q=0" (recusado).
function pickEncoding(header) {
  const accepted = new Set();
  for (const part of String(header || '').toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';');
    const q = params.map((p) => /^\s*q=([\d.]+)/.exec(p)).find(Boolean);
    if (name && !(q && Number(q[1]) === 0)) accepted.add(name.trim());
  }
  if (accepted.has('br')) return 'br';
  if (accepted.has('gzip') || accepted.has('*')) return 'gzip';
  return 'identity';
}

// Comprime `buf` na codificação dada. Níveis médios: quase o tamanho do máximo, bem mais rápidos.
function encode(buf, encoding) {
  if (encoding === 'br') return brotli(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } });
  if (encoding === 'gzip') return gzip(buf, { level: 4 });
  return Promise.resolve(buf);
}

module.exports = { pickEncoding, encode };
