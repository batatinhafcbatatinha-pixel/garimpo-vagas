const test = require('node:test');
const assert = require('node:assert');
const { parsePage, salaryText, cleanTitle } = require('../sources/pucrs');
const { enrich } = require('../lib/classify');

const vaga = (o) => ({
  vagaOrigem: 'Vagas Exclusivas', vagaIdentificador: '40820', vagaTitulo: 'ESTÁGIO - TK ELEVADORES (GUAÍBA) - DADOS E CONTRATOS',
  vagaPessoaProcessoSeletivo: 'Processo seletivo conduzido pelo PUCRS Carreiras', vagaCidade: 'Porto Alegre', vagaEstadoSigla: 'RS',
  vagaArea: 'Estágio', vagaModeloTrabalho: 'Híbrido', vagaSigilo: 'Não', vagaSemestreDe: '3º', vagaInclusao: '2026-12-02T13:19:00',
  vagaObservacao: 'Auxiliar em dashboards;\nApoiar automações.', vagaHorarios: 'Das 8h às 14h', vagaTipo: 'Estágio', vagaEstagio: 'Estágio',
  vagaEmpresaNome: 'TK ELEVATOR - Guaíba', vagaEmpresa: 'Empresa do setor de elevadores.', vagaEscolaridadeDe: 'Ensino Superior Em andamento',
  vagaRequisitos: 'Lógica de programação;', vagaSalario: 'R$ 1650.00', vagaBeneficios: 'Vale transporte; Refeitório; ',
  vagaCursos: 'Ciência da Computação; Engenharia de Software; ',
  vagaUrl: 'https://carreiras.pucrs.br/Oportunidades/estagio/40820/estagio-tk-elevadores-guaiba-dados-e-contratos',
  exclusivaAluno: false, exclusivaAlumni: false,
  ...o,
});

// Monta a página como o Next.js entrega: o payload do React em pedaços de self.__next_f.push,
// com o texto longo numa linha "T" à parte (tamanho em bytes, sem quebra de linha depois).
function page(vagas, texts = {}) {
  const tRows = Object.entries(texts).map(([id, t]) => `${id}:T${Buffer.byteLength(t, 'utf8').toString(16)},${t}`).join('');
  const flight = `1:HL["/x.css","style"]\n${tRows}16:["$","$L18",null,{"vacancies":${JSON.stringify(vagas)},"filtro":"[x]"}]\n17:"$undefined"\n`;
  const cut = Math.floor(flight.length / 2); // o array de vagas atravessa dois pedaços
  const push = (s) => `<script>self.__next_f.push([1,${JSON.stringify(s).replace(/</g, '\\u003c')}])</script>`;
  return `<!DOCTYPE html><html><body><script>(self.__next_f=self.__next_f||[]).push([0])</script>${push(flight.slice(0, cut))}${push(flight.slice(cut))}</body></html>`;
}

test('lê as vagas do payload do Next.js, com textos em linhas à parte', () => {
  const longo = 'Sobre nós: inovação, café e “aspas” — com acentuação.\nSegunda linha.';
  const html = page(
    [
      vaga(),
      vaga({ vagaIdentificador: '40542', vagaTitulo: 'EFETIVA - LYDIA SISTEMAS INTELIGENTES - ANALISTA DE CUSTOMER SUCCESS (CS)', vagaEmpresaNome: 'Lydia Sistemas Inteligentes', vagaEmpresa: '$1a', vagaObservacao: '$$ 100 de bônus', vagaEstagio: 'Efetiva', vagaModeloTrabalho: 'Presencial', vagaSalario: 'A combinar', vagaSigilo: 'Sim' }),
      vaga({ vagaIdentificador: '40001', vagaTitulo: 'ESTÁGIO - TI', vagaModeloTrabalho: 'Remoto', vagaSalario: 'R$ 11.47  Por hora', vagaEmpresa: '$1b' }),
    ],
    { '1a': longo, '1b': 'Outra empresa.' }
  );
  const jobs = parsePage(html);
  assert.strictEqual(jobs.length, 3);

  const [a, b, c] = jobs;
  assert.strictEqual(a.source, 'pucrs');
  assert.strictEqual(a.sourceId, '40820');
  assert.strictEqual(a.title, 'ESTÁGIO - DADOS E CONTRATOS');
  assert.strictEqual(a.company, 'TK ELEVATOR - Guaíba');
  assert.strictEqual(a.location, 'Porto Alegre, RS');
  assert.strictEqual(a.workMode, 'hybrid');
  assert.strictEqual(a.url, 'https://carreiras.pucrs.br/Oportunidades/estagio/40820/estagio-tk-elevadores-guaiba-dados-e-contratos');
  assert.strictEqual(a.publishedAt, '2026-12-02T16:19:00.000Z'); // horário de Brasília
  assert.strictEqual(a.salaryText, 'R$ 1.650 por mês');
  assert.strictEqual(a.levelHint, 'estagio');
  assert.strictEqual(a.educationText, 'Ensino Superior Em andamento');
  assert.match(a.description, /^Auxiliar em dashboards;\nApoiar automações\.\n\nRequisitos:\nLógica de programação;/);
  assert.match(a.description, /Cursos: Ciência da Computação, Engenharia de Software\n/);
  assert.match(a.description, /Semestre: a partir de: 3º/);
  assert.match(a.description, /Benefícios:\n- Vale transporte\n- Refeitório/);

  assert.strictEqual(b.title, 'EFETIVA - ANALISTA DE CUSTOMER SUCCESS (CS)');
  assert.strictEqual(b.company, 'Empresa confidencial'); // vaga sigilosa
  assert.strictEqual(b.workMode, 'onsite');
  assert.strictEqual(b.salaryText, null);
  assert.strictEqual(b.levelHint, null);
  assert.ok(b.description.startsWith('$ 100 de bônus'));
  assert.ok(b.description.endsWith('Sobre a empresa: ' + longo));

  assert.strictEqual(c.workMode, 'remote');
  assert.strictEqual(c.salaryText, 'R$ 11,47 por hora');
  assert.ok(c.description.endsWith('Sobre a empresa: Outra empresa.'));
});

test('salário: mensal, por hora, faixa, centavos e "a combinar"', () => {
  assert.strictEqual(salaryText('R$ 1650.00'), 'R$ 1.650 por mês');
  assert.strictEqual(salaryText('R$ 1104.60'), 'R$ 1.104,60 por mês');
  assert.strictEqual(salaryText('R$ 14.60  Por hora'), 'R$ 14,60 por hora');
  assert.strictEqual(salaryText('R$ 1500.00  Até R$  1650.00'), 'R$ 1.500 a R$ 1.650 por mês');
  assert.strictEqual(salaryText('A combinar'), null);
  assert.strictEqual(salaryText(undefined), null);
});

test('título sem o nome da empresa, que confundiria o filtro de TI', () => {
  assert.deepStrictEqual(cleanTitle('ESTÁGIO - FUNDATEC - TI COM FOCO EM INFRAESTRUTURA', 'FUNDATEC'), { title: 'ESTÁGIO - TI COM FOCO EM INFRAESTRUTURA', employer: null });
  assert.deepStrictEqual(cleanTitle('ESTÁGIO - TK ELEVADORES (GUAÍBA) - DADOS', 'TK ELEVATOR - Guaíba'), { title: 'ESTÁGIO - DADOS', employer: null });
  assert.deepStrictEqual(cleanTitle('PROGRAMA DE ESTÁGIO ENGIE | TAG', 'ENGIE'), { title: 'PROGRAMA DE ESTÁGIO ENGIE | TAG', employer: null });
  assert.deepStrictEqual(cleanTitle('ESTÁGIO - ACME', 'Acme'), { title: 'ESTÁGIO', employer: null });
  const ic = 'Bolsa IC - LAB. HUMANIDADES DIGITAIS PUCRS: SUPORTE TÉCNICO';
  assert.deepStrictEqual(cleanTitle(ic, 'PUCRS - PONTIFÍCIA UNIVERSIDADE CATÓLICA'), { title: ic, employer: null });
  const job = (title) => enrich({ ...parsePage(page([vaga({ vagaTitulo: title, vagaEmpresaNome: 'Lydia Sistemas Inteligentes' })]))[0], id: 'pucrs:1' });
  assert.strictEqual(job('EFETIVA - LYDIA SISTEMAS INTELIGENTES - ANALISTA DE CUSTOMER SUCCESS').isDev, false);
  const dev = job('ESTÁGIO - LYDIA SISTEMAS INTELIGENTES - DESENVOLVEDOR PHP');
  assert.strictEqual(dev.isDev, true);
  assert.strictEqual(dev.level, 'estagio');
});

test('vaga de agência: quem contrata é a empresa do título, e vagas de clientes diferentes não se juntam', () => {
  const { build, SOURCES } = require('../lib/refresh');
  const jobs = parsePage(page([
    vaga({ vagaIdentificador: '1', vagaTitulo: 'ESTÁGIO - CARFINDER - ADMINISTRATIVO', vagaEmpresaNome: 'ABRH-RS', vagaEmpresa: 'Associação de RH.' }),
    vaga({ vagaIdentificador: '2', vagaTitulo: 'ESTÁGIO - HOSPITALAR ATS - ADMINISTRATIVO', vagaEmpresaNome: 'ABRH-RS' }),
    vaga({ vagaIdentificador: '3', vagaTitulo: 'ESTÁGIO - HOSPITALAR ATS - ADMINISTRATIVO', vagaEmpresaNome: 'ABRH-RS', vagaSigilo: 'Sim' }),
  ]));
  assert.deepStrictEqual(jobs.map((j) => [j.title, j.company]), [
    ['ESTÁGIO - ADMINISTRATIVO', 'CARFINDER'],
    ['ESTÁGIO - ADMINISTRATIVO', 'HOSPITALAR ATS'],
    ['ESTÁGIO - ADMINISTRATIVO', 'Empresa confidencial'],
  ]);
  assert.match(jobs[0].description, /Vaga publicada por ABRH-RS\.\n\nSobre ABRH-RS: Associação de RH\.$/);
  const lists = SOURCES.map((s) => (s.id === 'pucrs' ? jobs : []));
  assert.strictEqual(build(lists, new Map(), '2026-12-16T00:00:00.000Z').jobs.length, 3);
});

test('página sem a lista de vagas dá erro claro', () => {
  assert.throws(() => parsePage('<html><body>manutenção</body></html>'), /sem a lista de vagas/);
});
