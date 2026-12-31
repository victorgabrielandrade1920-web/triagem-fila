// Testes de integração contra um MySQL de verdade, num banco separado (<DB_NAME>_test)
// que é apagado e recriado a cada execução.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mysql from 'mysql2/promise';
import { criarApp } from '../src/app.js';
import { criarUsuario } from '../src/auth.js';
import { copiar, restaurar } from '../src/backup.js';
import { configDoAmbiente, criarPool, prepararBanco } from '../src/db.js';

const base = configDoAmbiente();
const config = { ...base, database: `${base.database}_test` };
let pool;
let servidor;
let url;
let cookies;

const SENHA = 'senha-de-teste';

async function entrar(login, senha = SENHA) {
  const resposta = await fetch(`${url}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, senha }),
  });
  return { status: resposta.status, cookie: resposta.headers.get('set-cookie') };
}

async function recriarBanco() {
  const { database, ...semBanco } = config;
  const conexao = await mysql.createConnection(semBanco);
  await conexao.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await conexao.end();
  await prepararBanco(config);
}

before(async () => {
  await recriarBanco();
  pool = criarPool(config);
  servidor = criarApp(pool).listen(0, '127.0.0.1');
  await new Promise((resolve) => servidor.once('listening', resolve));
  url = `http://127.0.0.1:${servidor.address().port}/api`;

  cookies = {};
  for (const perfil of ['ADMIN', 'RECEPCAO', 'ENFERMAGEM', 'MEDICO']) {
    const login = perfil.toLowerCase();
    await criarUsuario(pool, { login, nome: `Teste ${login}`, perfil, senha: SENHA });
    cookies[perfil] = (await entrar(login)).cookie.split(';')[0];
  }
});

beforeEach(async () => {
  for (const tabela of ['auditoria', 'chamadas', 'triagens', 'atendimentos', 'pacientes', 'sequencia_senhas']) {
    await pool.query(`DELETE FROM ${tabela}`);
  }
});

after(async () => {
  servidor?.closeAllConnections();
  servidor?.close();
  await pool?.end();
});

// Por padrão usa o ADMIN; `como: null` faz o pedido sem login.
async function pedir(caminho, corpo, como = 'ADMIN') {
  const sessao = como ? { Cookie: cookies[como] ?? como } : {};
  const resposta = await fetch(url + caminho, corpo === undefined ? { headers: sessao } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...sessao },
    body: JSON.stringify(corpo),
  });
  return { status: resposta.status, dados: await resposta.json() };
}

async function cadastrar(nome, extras = {}) {
  const { status, dados } = await pedir('/atendimentos', {
    nome, dataNascimento: '1990-05-10', sexo: 'F', queixa: 'Dor de cabeça', ...extras,
  });
  assert.equal(status, 201, dados.erro);
  return dados;
}

async function classificar(nome, cor, extras) {
  await cadastrar(nome, extras);
  const chamado = (await pedir('/triagem/chamar', { local: 'Triagem 1' })).dados;
  const { status, dados } = await pedir(`/atendimentos/${chamado.id}/triagem`, { cor });
  assert.equal(status, 200, dados.erro);
  return dados;
}

const chamarConsulta = () => pedir('/consultorio/chamar', { local: 'Consultório 1' });

test('gera senhas sequenciais, separando as preferenciais', async () => {
  assert.equal((await cadastrar('Ana Lima')).senha, 'N001');
  assert.equal((await cadastrar('Bia Lima')).senha, 'N002');
  assert.equal((await cadastrar('Vó Lima', { dataNascimento: '1940-01-01' })).senha, 'P001');
});

test('não repete senha em cadastros simultâneos', async () => {
  const todos = await Promise.all(Array.from({ length: 15 }, (_, i) => cadastrar(`Paciente ${i}`)));
  assert.equal(new Set(todos.map((a) => a.senha)).size, 15);
});

test('urgência passa na frente, independentemente da chegada', async () => {
  await classificar('Paciente Verde', 'VERDE');
  await classificar('Paciente Azul', 'AZUL');
  await classificar('Paciente Amarelo', 'AMARELO');
  await classificar('Paciente Vermelho', 'VERMELHO');
  await classificar('Paciente Laranja', 'LARANJA');

  const ordem = [];
  for (let i = 0; i < 5; i++) ordem.push((await chamarConsulta()).dados.cor);
  assert.deepEqual(ordem, ['VERMELHO', 'LARANJA', 'AMARELO', 'VERDE', 'AZUL']);
  assert.equal((await chamarConsulta()).status, 404);
});

test('na mesma cor, preferencial vem antes e depois vale a chegada', async () => {
  await classificar('Primeira Comum', 'VERDE');
  await classificar('Segunda Comum', 'VERDE');
  await classificar('Gestante Terceira', 'VERDE', { prioridadeLegal: true });

  const nomes = [];
  for (let i = 0; i < 3; i++) nomes.push((await chamarConsulta()).dados.nome);
  assert.deepEqual(nomes, ['Gestante Terceira', 'Primeira Comum', 'Segunda Comum']);
});

test('chamadas simultâneas nunca entregam o mesmo paciente', async () => {
  for (let i = 0; i < 8; i++) await classificar(`Paciente ${i}`, 'AMARELO');
  const respostas = await Promise.all(Array.from({ length: 8 }, chamarConsulta));
  assert.deepEqual(respostas.map((r) => r.status), Array(8).fill(200));
  assert.equal(new Set(respostas.map((r) => r.dados.id)).size, 8);
});

test('reavaliação muda a posição na fila', async () => {
  await classificar('Paciente Amarelo', 'AMARELO');
  const verde = await classificar('Paciente Que Piorou', 'VERDE');
  await pedir(`/atendimentos/${verde.id}/triagem`, { cor: 'VERMELHO' });
  assert.equal((await chamarConsulta()).dados.id, verde.id);
});

test('exige justificativa para classificar abaixo da sugestão', async () => {
  await cadastrar('Paciente Grave');
  const { id } = (await pedir('/triagem/chamar', { local: 'Triagem 1' })).dados;
  const corpo = { cor: 'VERDE', saturacao: 80 };
  assert.equal((await pedir(`/atendimentos/${id}/triagem`, corpo)).status, 400);
  const ok = await pedir(`/atendimentos/${id}/triagem`, { ...corpo, observacao: 'Sensor mal posicionado' });
  assert.equal(ok.status, 200);
});

test('fluxo completo respeita a ordem das etapas', async () => {
  const a = await classificar('Fluxo Completo', 'VERDE');
  assert.equal((await pedir(`/atendimentos/${a.id}/iniciar`, {})).status, 409);
  await chamarConsulta();
  assert.equal((await pedir(`/atendimentos/${a.id}/rechamar`, {})).status, 200);
  assert.equal((await pedir(`/atendimentos/${a.id}/iniciar`, {})).dados.status, 'EM_ATENDIMENTO');
  assert.equal((await pedir(`/atendimentos/${a.id}/ausente`, {})).status, 409);
  assert.equal((await pedir(`/atendimentos/${a.id}/finalizar`, { desfecho: 'Alta' })).dados.status, 'FINALIZADO');

  const { dados } = await pedir('/historico');
  assert.equal(dados.total, 1);
  assert.equal(dados.porCor[0].cor, 'VERDE');
  assert.equal(dados.porCor[0].total, 1);
  assert.equal(dados.porCor[0].esperaMediaMin, 0);
  assert.equal(dados.atendimentos[0].desfecho, 'Alta');
});

test('mesmo CPF não entra duas vezes na fila', async () => {
  const cpf = '529.982.247-25';
  await cadastrar('Carla Dias', { cpf });
  const repetido = await pedir('/atendimentos', {
    nome: 'Carla Dias', dataNascimento: '1990-05-10', sexo: 'F', queixa: 'Febre', cpf,
  });
  assert.equal(repetido.status, 409);
  assert.match(repetido.dados.erro, /N001/);
});

test('painel não expõe nome completo nem CPF', async () => {
  await cadastrar('Daniela Moreira Costa', { cpf: '52998224725' });
  await pedir('/triagem/chamar', { local: 'Triagem 1' });
  const { dados } = await pedir('/painel');
  assert.equal(dados[0].nome, 'Daniela M. C.');
  assert.doesNotMatch(JSON.stringify(dados), /Moreira|52998224725/);
});

test('avisa as telas em tempo real quando há chamada', async () => {
  await cadastrar('Eva Ramos');
  const controle = new AbortController();
  const resposta = await fetch(`${url}/eventos`, { signal: controle.signal });
  const leitor = resposta.body.pipeThrough(new TextDecoderStream()).getReader();
  await leitor.read();
  await pedir('/triagem/chamar', { local: 'Triagem 1' });
  let recebido = '';
  while (!recebido.includes('event: chamada')) recebido += (await leitor.read()).value;
  controle.abort();
});

test('recusa POST que não seja JSON e não vaza erros internos', async () => {
  const formulario = await fetch(`${url}/atendimentos/1/iniciar`, {
    method: 'POST', headers: { Cookie: cookies.ADMIN }, body: new URLSearchParams(),
  });
  assert.equal(formulario.status, 415);
  const quebrado = await fetch(`${url}/atendimentos`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(quebrado.status, 400);
});

test('sem login só o painel é acessível', async () => {
  for (const caminho of ['/filas', '/historico', '/protocolo', '/eu']) {
    assert.equal((await pedir(caminho, undefined, null)).status, 401, caminho);
  }
  assert.equal((await pedir('/atendimentos', {}, null)).status, 401);
  assert.equal((await pedir('/filas', undefined, 'sessao=inventada')).status, 401);
  assert.equal((await pedir('/painel', undefined, null)).status, 200);
});

test('cada perfil só faz o que é do seu trabalho', async () => {
  const paciente = { nome: 'Gil Souza', dataNascimento: '1990-05-10', sexo: 'M', queixa: 'Febre' };
  assert.equal((await pedir('/atendimentos', paciente, 'MEDICO')).status, 403);
  assert.equal((await pedir('/atendimentos', paciente, 'RECEPCAO')).status, 201);
  assert.equal((await pedir('/triagem/chamar', { local: 'Triagem 1' }, 'RECEPCAO')).status, 403);
  assert.equal((await pedir('/historico', undefined, 'RECEPCAO')).status, 403);

  const { id } = (await pedir('/triagem/chamar', { local: 'Triagem 1' }, 'ENFERMAGEM')).dados;
  // Médico não mexe em quem está na triagem, e vice-versa.
  assert.equal((await pedir(`/atendimentos/${id}/rechamar`, {}, 'MEDICO')).status, 409);
  assert.equal((await pedir(`/atendimentos/${id}/ausente`, {}, 'MEDICO')).status, 409);
  await pedir(`/atendimentos/${id}/triagem`, { cor: 'VERDE' }, 'ENFERMAGEM');
  assert.equal((await pedir('/consultorio/chamar', { local: 'Sala 1' }, 'ENFERMAGEM')).status, 403);
  assert.equal((await pedir('/consultorio/chamar', { local: 'Sala 1' }, 'MEDICO')).status, 200);
  assert.equal((await pedir(`/atendimentos/${id}/ausente`, {}, 'ENFERMAGEM')).status, 409);

  const [linhas] = await pool.query(
    'SELECT u.perfil, a.acao FROM auditoria a JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.id',
  );
  assert.deepEqual(linhas.map((l) => `${l.perfil}:${l.acao}`), [
    'RECEPCAO:cadastrar', 'ENFERMAGEM:chamar_triagem', 'ENFERMAGEM:classificar', 'MEDICO:chamar_consulta',
  ]);
});

test('sair encerra a sessão e o cookie é protegido', async () => {
  const { cookie } = await entrar('medico');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const sessao = cookie.split(';')[0];
  assert.equal((await pedir('/eu', undefined, sessao)).dados.perfil, 'MEDICO');
  await pedir('/logout', {}, sessao);
  assert.equal((await pedir('/eu', undefined, sessao)).status, 401);
});

test('um sinal inválido não apaga a sugestão dos outros', async () => {
  const { dados } = await pedir('/sugestao', { saturacao: '3', discriminadores: ['CONVULSAO'] });
  assert.equal(dados.cor, 'VERMELHO');
  assert.match(dados.avisos[0], /saturação/);
  assert.equal((await pedir('/sugestao', {})).dados.cor, null);
});

test('a fila mostra os encerrados sem o desfecho', async () => {
  const a = await classificar('Ja Atendido', 'VERDE');
  await chamarConsulta();
  await pedir(`/atendimentos/${a.id}/iniciar`, {});
  await pedir(`/atendimentos/${a.id}/finalizar`, { desfecho: 'Informação clínica' });
  const { dados } = await pedir('/filas', undefined, 'RECEPCAO');
  assert.equal(dados.encerrados[0].id, a.id);
  assert.doesNotMatch(JSON.stringify(dados), /Informação clínica/);
});

test('bloqueia depois de várias senhas erradas', async () => {
  assert.equal((await entrar('ninguem', 'errada-123')).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await entrar('recepcao', 'errada-123')).status, 401);
  assert.equal((await entrar('recepcao')).status, 429);
});

test('só o administrador gerencia usuários, sem expor senhas', async () => {
  for (const perfil of ['RECEPCAO', 'ENFERMAGEM', 'MEDICO']) {
    assert.equal((await pedir('/usuarios', undefined, perfil)).status, 403, perfil);
    assert.equal((await pedir('/usuarios', {}, perfil)).status, 403, perfil);
  }
  const { dados } = await pedir('/usuarios');
  assert.ok(dados.length >= 4);
  assert.doesNotMatch(JSON.stringify(dados), /hash/);
});

test('cria conta, troca a senha e desativa, encerrando as sessões', async () => {
  const conta = { login: 'maria', nome: 'Maria Silva', perfil: 'MEDICO', senha: 'primeira-senha' };
  const criada = await pedir('/usuarios', conta);
  assert.equal(criada.status, 201, criada.dados.erro);
  assert.equal((await pedir('/usuarios', conta)).status, 409);
  const { id } = criada.dados;

  let sessao = (await entrar('maria', 'primeira-senha')).cookie.split(';')[0];
  assert.equal((await pedir(`/usuarios/${id}/senha`, { senha: 'curta' })).status, 400);
  assert.equal((await pedir(`/usuarios/${id}/senha`, { senha: 'segunda-senha' })).status, 200);
  assert.equal((await pedir('/eu', undefined, sessao)).status, 401);
  assert.equal((await entrar('maria', 'primeira-senha')).status, 401);

  sessao = (await entrar('maria', 'segunda-senha')).cookie.split(';')[0];
  const alterada = await pedir(`/usuarios/${id}`, { nome: 'Maria S.', perfil: 'MEDICO', ativo: false });
  assert.equal(alterada.status, 200, alterada.dados.erro);
  assert.equal((await pedir('/eu', undefined, sessao)).status, 401);
  assert.equal((await entrar('maria', 'segunda-senha')).status, 401);
});

test('o administrador não tranca a própria conta', async () => {
  const eu = (await pedir('/usuarios')).dados.find((u) => u.login === 'admin');
  const corpo = { nome: eu.nome, perfil: 'ADMIN', ativo: true };
  assert.equal((await pedir(`/usuarios/${eu.id}`, { ...corpo, ativo: false })).status, 409);
  assert.equal((await pedir(`/usuarios/${eu.id}`, { ...corpo, perfil: 'MEDICO' })).status, 409);
  assert.equal((await pedir(`/usuarios/${eu.id}`, corpo)).status, 200);
});

test('relatório soma o período e valida as datas', async () => {
  const a = await classificar('Relatorio Um', 'VERDE');
  await chamarConsulta();
  await pedir(`/atendimentos/${a.id}/iniciar`, {});
  await pedir(`/atendimentos/${a.id}/finalizar`, { desfecho: 'Alta' });
  await cadastrar('Relatorio Dois');
  await pool.query("UPDATE atendimentos SET dia = '2020-01-15' WHERE id <> ?", [a.id]);

  const hoje = (await pedir('/relatorios')).dados;
  assert.equal(hoje.total, 1);
  assert.equal(hoje.porCor[0].finalizados, 1);
  assert.equal(hoje.porCor[0].esperaMediaMin, 0);
  const antigo = (await pedir('/relatorios?de=2020-01-15&ate=2020-01-20')).dados;
  assert.deepEqual(antigo.porDia.map((d) => [d.dia, d.total]), [['2020-01-15', 1]]);
  assert.equal((await pedir('/relatorios?de=2001-01-01&ate=2001-01-02')).dados.total, 0);

  for (const ruim of ['de=2026-02-30&ate=2026-03-01', 'de=2026-02-02&ate=2026-02-01', 'de=2020-01-01&ate=2022-01-01']) {
    assert.equal((await pedir(`/relatorios?${ruim}`)).status, 400, ruim);
  }
  assert.equal((await pedir('/relatorios', undefined, 'RECEPCAO')).status, 403);
});

test('a planilha exportada não executa fórmulas digitadas', async () => {
  await cadastrar('=HYPERLINK("x")', { queixa: 'Dor; "forte"' });
  const resposta = await fetch(`${url}/relatorios/csv`, { headers: { Cookie: cookies.ADMIN } });
  assert.equal(resposta.status, 200);
  assert.match(resposta.headers.get('content-disposition'), /attachment; filename="?triafila_/);
  const bytes = Buffer.from(await resposta.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const texto = bytes.toString('utf8');
  assert.ok(texto.includes(`"'=HYPERLINK(""x"")";Não;"Dor; ""forte"""`), texto);
});

test('a cópia de segurança restaura os dados como estavam', async () => {
  await cadastrar('Copia Teste', { cpf: '52998224725' });
  const { id } = (await pedir('/triagem/chamar', { local: 'Triagem 1' })).dados;
  await pedir(`/atendimentos/${id}/triagem`, { cor: 'AMARELO', temperatura: 39.1, discriminadores: ['VOMITO_PERSISTENTE'] });

  // Passa por JSON, como no arquivo gravado em disco.
  const copia = JSON.parse(JSON.stringify(await copiar(config)));
  await assert.rejects(restaurar(config, copia), /já tem dados/);
  await assert.rejects(restaurar(config, {}, { substituir: true }), /não é uma cópia/);
  await restaurar(config, copia, { substituir: true });

  const depois = await copiar(config);
  assert.deepEqual(JSON.parse(JSON.stringify(depois.tabelas)), copia.tabelas);
  // As sessões não vão na cópia: é preciso entrar de novo.
  for (const perfil of Object.keys(cookies)) {
    cookies[perfil] = (await entrar(perfil.toLowerCase())).cookie?.split(';')[0];
  }
});
