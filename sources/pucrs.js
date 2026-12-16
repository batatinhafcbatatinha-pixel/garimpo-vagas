// PUCRS Carreiras (carreiras.pucrs.br/oportunidades): o site (Next.js, App Router) renderiza no servidor
// todas as vagas abertas e embute a lista no payload do React (self.__next_f.push). Uma requisição traz tudo.
// Textos longos saem do objeto da vaga como referência ("$1a") para uma linha de texto à parte ("1a:T<tamanho>,").
// A lista tem vagas de todas as áreas (estágio de direito, vendas...): o filtro de TI separa depois.
const { fetchText } = require('../lib/http');

const URL = 'https://carreiras.pucrs.br/oportunidades';
const MODES = { presencial: 'onsite', hibrido: 'hybrid', remoto: 'remote' };
const LEVELS = { estagio: 'estagio', trainee: 'trainee' };
const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Junta os pedaços do payload do React numa string só
function flightData(html) {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]);
  return out;
}

// O array que começa em `start` (um "["), lido respeitando as strings
function sliceArray(s, start) {
  let depth = 0;
  let inStr = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      if (--depth === 0) return s.slice(start, i + 1);
    }
  }
  throw new Error('PUCRS: lista de vagas incompleta');
}

// Linhas de texto do payload: "1a:T<tamanho em bytes, hex>,<texto>", sem quebra de linha depois do texto.
// As outras linhas ("<id>:<json>") terminam em "\n".
function textRows(data) {
  const buf = Buffer.from(data, 'utf8');
  const rows = new Map();
  let i = 0;
  while (i < buf.length) {
    const colon = buf.indexOf(0x3a, i); // ':'
    if (colon < 0) break;
    const id = buf.toString('latin1', i, colon);
    if (/^[0-9a-f]+$/.test(id) && buf[colon + 1] === 0x54) { // 'T'
      const comma = buf.indexOf(0x2c, colon); // ','
      const len = parseInt(buf.toString('latin1', colon + 2, comma), 16);
      if (comma > 0 && len >= 0) {
        rows.set(id, buf.toString('utf8', comma + 1, comma + 1 + len));
        i = comma + 1 + len;
        continue;
      }
    }
    const nl = buf.indexOf(0x0a, colon);
    if (nl < 0) break;
    i = nl + 1;
  }
  return rows;
}

// "$1a" → texto da linha 1a; "$$..." → "$..."; "$undefined" e afins → null
function resolver(data) {
  let rows;
  return (v) => {
    if (typeof v !== 'string' || v[0] !== '$') return v;
    if (v[1] === '$') return v.slice(1);
    rows ||= textRows(data);
    return rows.get(v.slice(1)) ?? null;
  };
}

function parseVacancies(html) {
  const data = flightData(html);
  const at = data.indexOf('"vacancies":[');
  if (at < 0) throw new Error('PUCRS: página sem a lista de vagas');
  const list = JSON.parse(sliceArray(data, at + '"vacancies":'.length));
  const ref = resolver(data);
  return list.map((v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ref(x)])));
}

// "R$ 1650.00" → "R$ 1.650 por mês"; "R$ 11.47  Por hora" → "R$ 11,47 por hora";
// "R$ 1500.00  Até R$  1650.00" → "R$ 1.500 a R$ 1.650 por mês"; "A combinar" → null
function salaryText(raw) {
  const nums = [...String(raw || '').matchAll(/R\$\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])).filter((n) => n > 0);
  if (!nums.length) return null;
  const fmt = (n) => {
    const cents = Number.isInteger(n) ? 0 : 2;
    return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: cents, maximumFractionDigits: cents });
  };
  const range = nums.length > 1 && nums[1] !== nums[0] ? `${fmt(nums[0])} a ${fmt(nums[1])}` : fmt(nums[0]);
  return range + (/por hora/i.test(raw) ? ' por hora' : ' por mês');
}

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'ltda', 'sa', 'me', 'rs', 'the']);
const words = (s) => plain(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
const sameCompany = (a, b) => {
  const wb = new Set(words(b));
  return words(a).some((w) => wb.has(w));
};

// "ESTÁGIO - TK ELEVADORES (GUAÍBA) - DADOS E CONTRATOS" → título "ESTÁGIO - DADOS E CONTRATOS".
// O nome da empresa no título atrapalha o filtro de área ("LYDIA SISTEMAS INTELIGENTES" não é vaga de TI).
// Agências (ABRH-RS, Talentos do Sul) publicam vagas de clientes: "ESTÁGIO - CARFINDER - ADMINISTRATIVO".
// Aí a empresa do meio é quem contrata, e é ela que separa uma vaga da outra na deduplicação.
function cleanTitle(title, company) {
  const parts = String(title || '').split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) {
    const employer = parts[1];
    return { title: [parts[0], ...parts.slice(2)].join(' - '), employer: company && !sameCompany(employer, company) ? employer : null };
  }
  // "ESTÁGIO - ACME": corta só se a segunda parte for apenas o nome da empresa
  const wc = new Set(words(company));
  if (parts.length === 2 && words(parts[1]).length && words(parts[1]).every((w) => wc.has(w))) return { title: parts[0], employer: null };
  return { title: parts.join(' - '), employer: null };
}

// "De segunda a sexta" etc. viram linhas da descrição; o semestre exigido também
function semesters(de, ate) {
  const a = String(de || '').trim();
  const b = String(ate || '').trim();
  if (!a && !b) return null;
  if (a && b) return `${a} a ${b}`;
  return a ? `a partir de: ${a}` : `até: ${b}`;
}

function parseJob(v) {
  const publisher = String(v.vagaEmpresaNome || '').trim();
  const { title, employer } = cleanTitle(v.vagaTitulo, publisher);
  const secret = plain(v.vagaSigilo) === 'sim';
  const company = secret ? 'Empresa confidencial' : employer || publisher || 'Empresa confidencial';
  const text = (s) => String(s || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
  const list = (s) => String(s || '').split(';').map((x) => x.trim()).filter(Boolean);
  const courses = list(v.vagaCursos);
  const sem = semesters(v.vagaSemestreDe, v.vagaSemestreAte);
  const parts = [
    text(v.vagaObservacao),
    text(v.vagaRequisitos) && 'Requisitos:\n' + text(v.vagaRequisitos),
    courses.length && 'Cursos: ' + courses.join(', '),
    sem && 'Semestre: ' + sem,
    text(v.vagaHorarios) && 'Horário: ' + text(v.vagaHorarios),
    list(v.vagaBeneficios).length && 'Benefícios:\n' + list(v.vagaBeneficios).map((b) => '- ' + b).join('\n'),
    text(v.vagaPessoaProcessoSeletivo),
    employer && !secret && 'Vaga publicada por ' + publisher + '.',
    text(v.vagaEmpresa) && (employer ? `Sobre ${publisher}: ` : 'Sobre a empresa: ') + text(v.vagaEmpresa),
  ];
  const edu = [v.vagaEscolaridadeDe, v.vagaEscolaridadeAte].filter(Boolean);
  const inclusao = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(v.vagaInclusao || '') ? new Date(v.vagaInclusao + '-03:00') : null;
  return {
    source: 'pucrs',
    sourceId: String(v.vagaIdentificador),
    title,
    company,
    logo: null,
    location: v.vagaCidade ? [v.vagaCidade, v.vagaEstadoSigla].filter(Boolean).join(', ') : 'Brasil',
    workMode: MODES[plain(v.vagaModeloTrabalho)] || null,
    url: /^https:\/\/carreiras\.pucrs\.br\//.test(v.vagaUrl || '') ? v.vagaUrl : `${URL}`,
    publishedAt: inclusao && !isNaN(inclusao) ? inclusao.toISOString() : null,
    salaryText: salaryText(v.vagaSalario),
    educationText: edu.length ? [...new Set(edu)].join(' até ') : null,
    description: parts.filter(Boolean).join('\n\n').slice(0, 6000),
    levelHint: LEVELS[plain(v.vagaEstagio)] || null,
  };
}

function parsePage(html) {
  return parseVacancies(html).filter((v) => v.vagaIdentificador).map(parseJob);
}

module.exports = {
  id: 'pucrs',
  name: 'PUCRS Carreiras',
  parsePage,
  salaryText,
  cleanTitle,
  async fetchJobs(progress) {
    progress('buscando vagas');
    const jobs = parsePage(await fetchText(URL));
    if (!jobs.length) throw new Error('PUCRS: nenhuma vaga na página');
    progress(`${jobs.length} vagas`);
    return jobs;
  },
};
