import { fileURLToPath } from 'node:url';
import express from 'express';
import { criarServico } from './atendimentos.js';
import { criarAutenticacao, permitir } from './auth.js';
import { criarRelatorios } from './relatorios.js';
import { criarGestaoDeUsuarios } from './usuarios.js';
import { CORES, DISCRIMINADORES, sugerirCor } from './domain/manchester.js';
import { ErroDeNegocio, lerSinaisParcial } from './domain/validacao.js';

/** Canal de Server-Sent Events: avisa todas as telas quando algo muda. */
function criarEventos() {
  const clientes = new Set();
  const batimento = setInterval(() => clientes.forEach((r) => r.write(': ping\n\n')), 25_000);
  batimento.unref();

  return {
    assinar(req, res) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write('retry: 2000\n\n');
      clientes.add(res);
      req.on('close', () => clientes.delete(res));
    },
    publicar(tipo) {
      clientes.forEach((r) => r.write(`event: ${tipo}\ndata: {}\n\n`));
    },
  };
}

export function criarApp(pool) {
  const app = express();
  const servico = criarServico(pool);
  const eventos = criarEventos();
  const auth = criarAutenticacao(pool);
  const relatorios = criarRelatorios(pool);
  const usuarios = criarGestaoDeUsuarios(pool);

  const demo = process.env.MODO_DEMO === '1';

  app.disable('x-powered-by');
  // Na demonstração há um proxy com HTTPS na frente: confia no que ele informa.
  if (demo) app.set('trust proxy', true);
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

  const api = express.Router();
  // Exigir JSON impede que formulários de outros sites disparem ações.
  api.use((req, res, next) => {
    if (req.method === 'POST' && !req.is('application/json')) {
      return res.status(415).json({ erro: 'Envie application/json.' });
    }
    next();
  });
  api.use(express.json({ limit: '20kb' }));

  const idDe = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) throw new ErroDeNegocio('Identificador inválido.');
    return id;
  };

  /** Registra quem fez a ação. Uma falha aqui não desfaz o que já foi gravado. */
  async function auditar(usuario, atendimentoId, nome) {
    try {
      await pool.query(
        'INSERT INTO auditoria (usuario_id, atendimento_id, acao, criado_em) VALUES (?, ?, ?, ?)',
        [usuario.id, atendimentoId, nome, new Date()],
      );
    } catch (erro) {
      console.error('Falha na auditoria:', erro);
    }
  }

  /** Rota que altera dados: confere o perfil, executa, audita e avisa as telas. */
  const acao = (caminho, perfis, nome, executar, { status = 200, chamada = false } = {}) => {
    api.post(caminho, permitir(...perfis), async (req, res) => {
      const resultado = await executar(req, req.body ?? {});
      await auditar(req.usuario, resultado.id, nome);
      eventos.publicar('fila');
      if (chamada) eventos.publicar('chamada');
      res.status(status).json(resultado);
    });
  };

  // Enfermagem só age sobre chamadas de triagem; médico, sobre as de consulta.
  const etapasDe = ({ perfil }) => ({
    ENFERMAGEM: ['EM_TRIAGEM'],
    MEDICO: ['CHAMADO'],
    ADMIN: ['EM_TRIAGEM', 'CHAMADO'],
  })[perfil];

  // Públicas: a TV da sala de espera não faz login e os eventos não levam dados.
  api.get('/eventos', eventos.assinar);
  api.get('/painel', async (req, res) => res.json(await servico.painel()));
  api.get('/demo', (req, res) => res.json({ demo }));
  api.post('/login', auth.entrar);
  api.post('/logout', auth.sair);

  api.use(auth.exigirLogin);

  api.get('/eu', ({ usuario: { login, nome, perfil } }, res) => res.json({ login, nome, perfil }));
  api.get('/protocolo', (req, res) => res.json({ cores: CORES, discriminadores: DISCRIMINADORES }));
  api.get('/filas', async (req, res) => res.json(await servico.filas()));
  api.get('/historico', permitir('ENFERMAGEM', 'MEDICO'),
    async (req, res) => res.json(await servico.historico(req.query.dia)));
  api.post('/sugestao', permitir('ENFERMAGEM'), (req, res) => {
    const { sinais, avisos, vazio } = lerSinaisParcial(req.body ?? {});
    res.json({ cor: vazio ? null : sugerirCor(sinais), avisos });
  });

  api.get('/relatorios', permitir('ENFERMAGEM', 'MEDICO'),
    async (req, res) => res.json(await relatorios.periodo(req.query)));
  api.get('/relatorios/csv', permitir('ENFERMAGEM', 'MEDICO'), async (req, res) => {
    const { nome, conteudo } = await relatorios.csv(req.query);
    res.attachment(nome).type('text/csv; charset=utf-8').send(conteudo);
  });

  // Só o administrador (permitir sem perfis) gerencia contas.
  const gestao = [permitir(), (req, res, next) => {
    // A senha da demonstração é pública: qualquer visitante poderia trancar os outros.
    if (demo && req.method === 'POST') {
      throw new ErroDeNegocio('Na demonstração online não é possível alterar usuários.', 403);
    }
    next();
  }];
  api.get('/usuarios', gestao, async (req, res) => res.json(await usuarios.listar()));
  api.post('/usuarios', gestao,
    async (req, res) => res.status(201).json(await usuarios.criar(req.body ?? {})));
  api.post('/usuarios/:id', gestao,
    async (req, res) => res.json(await usuarios.alterar(idDe(req), req.body ?? {}, req.usuario)));
  api.post('/usuarios/:id/senha', gestao,
    async (req, res) => res.json(await usuarios.trocarSenha(idDe(req), req.body?.senha)));

  acao('/atendimentos', ['RECEPCAO'], 'cadastrar',
    (req, corpo) => servico.cadastrar(corpo), { status: 201 });
  acao('/triagem/chamar', ['ENFERMAGEM'], 'chamar_triagem',
    (req, corpo) => servico.chamarTriagem(corpo.local), { chamada: true });
  acao('/consultorio/chamar', ['MEDICO'], 'chamar_consulta',
    (req, corpo) => servico.chamarConsulta(corpo.local), { chamada: true });
  acao('/atendimentos/:id/triagem', ['ENFERMAGEM'], 'classificar',
    (req, corpo) => servico.triar(idDe(req), corpo));
  acao('/atendimentos/:id/rechamar', ['ENFERMAGEM', 'MEDICO'], 'rechamar',
    (req) => servico.rechamar(idDe(req), etapasDe(req.usuario)), { chamada: true });
  acao('/atendimentos/:id/iniciar', ['MEDICO'], 'iniciar', (req) => servico.iniciar(idDe(req)));
  acao('/atendimentos/:id/finalizar', ['MEDICO'], 'finalizar',
    (req, corpo) => servico.finalizar(idDe(req), corpo.desfecho));
  acao('/atendimentos/:id/ausente', ['ENFERMAGEM', 'MEDICO'], 'nao_compareceu',
    (req) => servico.marcarAusente(idDe(req), etapasDe(req.usuario)));

  api.use((req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));
  api.use((erro, req, res, next) => {
    const status = erro.status ?? 500;
    if (status >= 500) console.error(erro);
    res.status(status).json({ erro: status >= 500 ? 'Erro interno no servidor.' : erro.message });
  });

  app.use('/api', api);
  return app;
}
