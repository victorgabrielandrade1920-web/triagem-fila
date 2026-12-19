import { transacao } from './db.js';
import { CORES, minutosDeAtraso, sugerirCor } from './domain/manchester.js';
import {
  ErroDeNegocio, idadeEm, validarCadastro, validarCor,
  validarLocal, validarObservacao, validarSinais,
} from './domain/validacao.js';

/** Data local do servidor no formato AAAA-MM-DD. */
export function diaLocal(agora = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}

/** No painel público aparece só o primeiro nome e as iniciais (LGPD). */
export function nomeDoPainel(nome) {
  const [primeiro, ...resto] = nome.split(/\s+/);
  const iniciais = resto
    .filter((p) => !['da', 'de', 'do', 'das', 'dos', 'e'].includes(p.toLowerCase()))
    .map((p) => `${p[0].toUpperCase()}.`);
  return [primeiro, ...iniciais].join(' ');
}

const SELECT_ATENDIMENTO = `
  SELECT a.*, p.nome, p.data_nascimento, p.sexo, p.cpf
    FROM atendimentos a JOIN pacientes p ON p.id = a.paciente_id`;

function apresentar(linha, agora = new Date()) {
  return {
    id: linha.id,
    senha: linha.senha,
    nome: linha.nome,
    idade: idadeEm(linha.data_nascimento, diaLocal(agora)),
    sexo: linha.sexo,
    preferencial: Boolean(linha.preferencial),
    queixa: linha.queixa,
    status: linha.status,
    cor: linha.cor,
    local: linha.local_atual,
    desfecho: linha.desfecho,
    chegadaEm: linha.chegada_em,
    triadoEm: linha.triado_em,
    chamadoEm: linha.chamado_em,
    inicioEm: linha.inicio_em,
    fimEm: linha.fim_em,
    atrasoMin: linha.cor && linha.status === 'AGUARDANDO_ATENDIMENTO'
      ? minutosDeAtraso(linha.cor, linha.triado_em, agora)
      : 0,
  };
}

export function criarServico(pool) {
  async function buscar(id, conexao = pool) {
    const [linhas] = await conexao.query(`${SELECT_ATENDIMENTO} WHERE a.id = ?`, [id]);
    if (!linhas.length) throw new ErroDeNegocio('Atendimento não encontrado.', 404);
    return apresentar(linhas[0]);
  }

  async function registrarChamada(conexao, atendimentoId, etapa, local) {
    const agora = new Date();
    await conexao.query(
      'INSERT INTO chamadas (atendimento_id, dia, etapa, local, criado_em) VALUES (?, ?, ?, ?, ?)',
      [atendimentoId, diaLocal(agora), etapa, local, agora],
    );
  }

  /** Muda o status somente se o atendimento estiver num dos status de origem. */
  async function mudarStatus(conexao, id, origens, campos) {
    const [resultado] = await conexao.query(
      'UPDATE atendimentos SET ? WHERE id = ? AND status IN (?)',
      [campos, id, origens],
    );
    if (resultado.affectedRows === 0) {
      const atual = await buscar(id, conexao);
      throw new ErroDeNegocio(`Ação não permitida: a senha ${atual.senha} está em ${atual.status}.`, 409);
    }
  }

  /**
   * Retira o próximo da fila e chama no painel. SKIP LOCKED garante que dois
   * profissionais clicando ao mesmo tempo nunca recebam o mesmo paciente.
   */
  async function chamarProximo({ indice, origem, ordem, destino, etapa, local }) {
    const localValido = validarLocal(local);
    return transacao(pool, async (conexao) => {
      const [linhas] = await conexao.query(
        `SELECT id FROM atendimentos FORCE INDEX (${indice})
          WHERE status = ? ORDER BY ${ordem} LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [origem],
      );
      if (!linhas.length) throw new ErroDeNegocio('Não há pacientes nesta fila.', 404);

      const { id } = linhas[0];
      await mudarStatus(conexao, id, [origem], {
        status: destino, local_atual: localValido, chamado_em: new Date(),
      });
      await registrarChamada(conexao, id, etapa, localValido);
      return buscar(id, conexao);
    });
  }

  return {
    buscar,

    async cadastrar(corpo) {
      const agora = new Date();
      const dia = diaLocal(agora);
      const dados = validarCadastro(corpo, dia);
      const tipo = dados.preferencial ? 'P' : 'N';

      return transacao(pool, async (conexao) => {
        // Com CPF o paciente é reaproveitado; o upsert evita corrida no cadastro.
        const [paciente] = await conexao.query(
          `INSERT INTO pacientes (nome, data_nascimento, sexo, cpf, criado_em)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
          [dados.nome, dados.dataNascimento, dados.sexo, dados.cpf, agora],
        );
        const pacienteId = paciente.insertId;

        if (dados.cpf) {
          const [[existente]] = await conexao.query(
            'SELECT data_nascimento FROM pacientes WHERE id = ? FOR UPDATE', [pacienteId],
          );
          if (existente.data_nascimento !== dados.dataNascimento) {
            throw new ErroDeNegocio('Este CPF já está cadastrado com outra data de nascimento.', 409);
          }
          const [abertos] = await conexao.query(
            `SELECT senha FROM atendimentos
              WHERE paciente_id = ? AND dia = ? AND status NOT IN ('FINALIZADO', 'NAO_COMPARECEU')`,
            [pacienteId, dia],
          );
          if (abertos.length) {
            throw new ErroDeNegocio(`Paciente já está na fila com a senha ${abertos[0].senha}.`, 409);
          }
        }

        const [sequencia] = await conexao.query(
          `INSERT INTO sequencia_senhas (dia, tipo, ultimo) VALUES (?, ?, LAST_INSERT_ID(1))
           ON DUPLICATE KEY UPDATE ultimo = LAST_INSERT_ID(ultimo + 1)`,
          [dia, tipo],
        );
        const senha = `${tipo}${String(sequencia.insertId).padStart(3, '0')}`;

        const [atendimento] = await conexao.query('INSERT INTO atendimentos SET ?', [{
          paciente_id: pacienteId,
          dia,
          senha,
          preferencial: dados.preferencial,
          queixa: dados.queixa,
          status: 'AGUARDANDO_TRIAGEM',
          chegada_em: agora,
        }]);
        return buscar(atendimento.insertId, conexao);
      });
    },

    chamarTriagem: (local) => chamarProximo({
      indice: 'idx_fila_triagem',
      origem: 'AGUARDANDO_TRIAGEM',
      ordem: 'preferencial DESC, chegada_em, id',
      destino: 'EM_TRIAGEM',
      etapa: 'TRIAGEM',
      local,
    }),

    chamarConsulta: (local) => chamarProximo({
      indice: 'idx_fila_atendimento',
      origem: 'AGUARDANDO_ATENDIMENTO',
      ordem: 'prioridade, preferencial DESC, chegada_em, id',
      destino: 'CHAMADO',
      etapa: 'CONSULTA',
      local,
    }),

    /** Classifica (ou reclassifica, se o quadro mudar) o paciente. */
    async triar(id, corpo) {
      const sinais = validarSinais(corpo);
      const cor = validarCor(corpo.cor);
      const corSugerida = sugerirCor(sinais);
      const observacao = validarObservacao(corpo.observacao);
      if (CORES[cor].prioridade > CORES[corSugerida].prioridade && !observacao) {
        throw new ErroDeNegocio(
          `Justifique na observação: a cor escolhida é menos grave que a sugerida (${corSugerida}).`,
        );
      }

      return transacao(pool, async (conexao) => {
        const agora = new Date();
        const anterior = await buscar(id, conexao);
        await mudarStatus(conexao, id, ['EM_TRIAGEM', 'AGUARDANDO_ATENDIMENTO'], {
          status: 'AGUARDANDO_ATENDIMENTO',
          cor,
          prioridade: CORES[cor].prioridade,
          local_atual: null,
          // Reavaliar sem mudar a cor não zera o relógio do tempo-alvo.
          triado_em: anterior.cor === cor ? anterior.triadoEm : agora,
        });
        await conexao.query('INSERT INTO triagens SET ?', [{
          atendimento_id: id,
          cor,
          cor_sugerida: corSugerida,
          temperatura: sinais.temperatura,
          saturacao: sinais.saturacao,
          frequencia_cardiaca: sinais.frequenciaCardiaca,
          dor: sinais.dor,
          discriminadores: JSON.stringify(sinais.discriminadores),
          observacao,
          criado_em: agora,
        }]);
        return buscar(id, conexao);
      });
    },

    async rechamar(id, etapas = ['EM_TRIAGEM', 'CHAMADO']) {
      return transacao(pool, async (conexao) => {
        const [linhas] = await conexao.query(
          'SELECT status, local_atual FROM atendimentos WHERE id = ? FOR UPDATE', [id],
        );
        const atual = linhas[0];
        if (!atual || !etapas.includes(atual.status)) {
          throw new ErroDeNegocio('Só é possível rechamar quem está sendo chamado.', 409);
        }
        const etapa = atual.status === 'EM_TRIAGEM' ? 'TRIAGEM' : 'CONSULTA';
        await registrarChamada(conexao, id, etapa, atual.local_atual);
        return buscar(id, conexao);
      });
    },

    async iniciar(id) {
      await mudarStatus(pool, id, ['CHAMADO'], { status: 'EM_ATENDIMENTO', inicio_em: new Date() });
      return buscar(id);
    },

    async finalizar(id, desfecho) {
      await mudarStatus(pool, id, ['EM_ATENDIMENTO'], {
        status: 'FINALIZADO', desfecho: validarObservacao(desfecho), fim_em: new Date(),
      });
      return buscar(id);
    },

    async marcarAusente(id, etapas = ['EM_TRIAGEM', 'CHAMADO']) {
      await mudarStatus(pool, id, etapas, {
        status: 'NAO_COMPARECEU', fim_em: new Date(),
      });
      return buscar(id);
    },

    /** Filas e atendimentos em andamento (inclui quem chegou antes da meia-noite). */
    async filas() {
      const [linhas] = await pool.query(
        `${SELECT_ATENDIMENTO}
          WHERE a.status IN ('AGUARDANDO_TRIAGEM', 'EM_TRIAGEM', 'AGUARDANDO_ATENDIMENTO',
                             'CHAMADO', 'EM_ATENDIMENTO')
          ORDER BY a.prioridade, a.preferencial DESC, a.chegada_em, a.id`,
      );
      const todos = linhas.map((l) => apresentar(l));
      const [encerrados] = await pool.query(
        `${SELECT_ATENDIMENTO}
          WHERE a.dia = ? AND a.status IN ('FINALIZADO', 'NAO_COMPARECEU')
          ORDER BY a.fim_em DESC, a.id DESC`,
        [diaLocal()],
      );
      const com = (...status) => todos.filter((a) => status.includes(a.status));
      return {
        triagem: com('AGUARDANDO_TRIAGEM'),
        atendimento: com('AGUARDANDO_ATENDIMENTO'),
        emAndamento: com('EM_TRIAGEM', 'CHAMADO', 'EM_ATENDIMENTO'),
        // O desfecho clínico fica só no histórico, que a recepção não acessa.
        encerrados: encerrados.map((l) => ({ ...apresentar(l), desfecho: undefined })),
      };
    },

    async painel() {
      const [linhas] = await pool.query(
        `SELECT c.id, c.etapa, c.local, c.criado_em, a.senha, a.cor, p.nome
           FROM chamadas c
           JOIN atendimentos a ON a.id = c.atendimento_id
           JOIN pacientes p ON p.id = a.paciente_id
          WHERE c.dia = ?
          ORDER BY c.id DESC LIMIT 6`,
        [diaLocal()],
      );
      return linhas.map((l) => ({
        id: l.id,
        senha: l.senha,
        nome: nomeDoPainel(l.nome),
        local: l.local,
        etapa: l.etapa,
        // A cor só é exibida na chamada da consulta.
        cor: l.etapa === 'CONSULTA' ? l.cor : null,
        em: l.criado_em,
      }));
    },

    async historico(dia = diaLocal()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new ErroDeNegocio('Data inválida.');
      const [linhas] = await pool.query(
        `${SELECT_ATENDIMENTO} WHERE a.dia = ? ORDER BY a.chegada_em DESC, a.id DESC`, [dia],
      );
      const [porCor] = await pool.query(
        `SELECT cor,
                COUNT(*) AS total,
                ROUND(AVG(TIMESTAMPDIFF(SECOND, triado_em, chamado_em)) / 60) AS espera_media
           FROM (
             SELECT cor, triado_em,
                    IF(status IN ('CHAMADO','EM_ATENDIMENTO','FINALIZADO'), chamado_em, NULL) AS chamado_em
               FROM atendimentos WHERE dia = ? AND cor IS NOT NULL
           ) t
          GROUP BY cor ORDER BY cor`,
        [dia],
      );
      return {
        dia,
        total: linhas.length,
        porCor: porCor.map((l) => ({
          cor: l.cor,
          total: Number(l.total),
          esperaMediaMin: l.espera_media === null ? null : Number(l.espera_media),
        })),
        atendimentos: linhas.map((l) => apresentar(l)),
      };
    },
  };
}
