import { diaLocal } from './atendimentos.js';
import { ErroDeNegocio } from './domain/validacao.js';

const MAX_DIAS = 366;

function dataValida(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(texto);
}

/** Sem datas informadas, vale o dia de hoje. */
export function lerPeriodo({ de = diaLocal(), ate = diaLocal() } = {}) {
  if (!dataValida(de) || !dataValida(ate)) throw new ErroDeNegocio('Data inválida.');
  if (de > ate) throw new ErroDeNegocio('A data inicial é depois da final.');
  if ((Date.parse(ate) - Date.parse(de)) / 86_400_000 >= MAX_DIAS) {
    throw new ErroDeNegocio('Escolha um período de no máximo um ano.');
  }
  return { de, ate };
}

/** Campo de CSV. O apóstrofo impede que a planilha execute texto como fórmula. */
export function campoCsv(valor) {
  let texto = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

const dataHora = (d) => (d
  ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).replace(', ', ' ')
  : '');

// Antes da consulta, "chamado_em" é o horário da chamada para a triagem.
const CHAMADA_CONSULTA =
  "IF(status IN ('CHAMADO','EM_ATENDIMENTO','FINALIZADO'), chamado_em, NULL)";

const CONTAGENS = `
  COUNT(*) AS total,
  COALESCE(SUM(status = 'FINALIZADO'), 0) AS finalizados,
  COALESCE(SUM(status = 'NAO_COMPARECEU'), 0) AS ausentes,
  ROUND(AVG(TIMESTAMPDIFF(SECOND, triado_em, ${CHAMADA_CONSULTA})) / 60) AS espera_media`;

const numeros = (l) => ({
  total: Number(l.total),
  finalizados: Number(l.finalizados),
  ausentes: Number(l.ausentes),
  esperaMediaMin: l.espera_media === null ? null : Number(l.espera_media),
});

export function criarRelatorios(pool) {
  return {
    async periodo(filtro) {
      const { de, ate } = lerPeriodo(filtro);
      const onde = 'FROM atendimentos WHERE dia BETWEEN ? AND ?';
      const [[geral]] = await pool.query(`SELECT ${CONTAGENS} ${onde}`, [de, ate]);
      const [porDia] = await pool.query(
        `SELECT dia, ${CONTAGENS} ${onde} GROUP BY dia ORDER BY dia`, [de, ate]);
      const [porCor] = await pool.query(
        `SELECT cor, ${CONTAGENS} ${onde} AND cor IS NOT NULL GROUP BY cor ORDER BY cor`, [de, ate]);
      return {
        de,
        ate,
        ...numeros(geral),
        porDia: porDia.map((l) => ({ dia: l.dia, ...numeros(l) })),
        porCor: porCor.map((l) => ({ cor: l.cor, ...numeros(l) })),
      };
    },

    /** Um atendimento por linha, no formato que o Excel em português abre direto. */
    async csv(filtro) {
      const { de, ate } = lerPeriodo(filtro);
      const [linhas] = await pool.query(
        `SELECT a.*, p.nome, ${CHAMADA_CONSULTA} AS chamada_consulta
           FROM atendimentos a JOIN pacientes p ON p.id = a.paciente_id
          WHERE a.dia BETWEEN ? AND ? ORDER BY a.chegada_em, a.id`,
        [de, ate]);
      const tabela = [
        ['Dia', 'Senha', 'Paciente', 'Preferencial', 'Queixa', 'Cor', 'Situação',
          'Chegada', 'Triagem', 'Chamada', 'Fim', 'Desfecho'],
        ...linhas.map((l) => [
          l.dia.split('-').reverse().join('/'), l.senha, l.nome, l.preferencial ? 'Sim' : 'Não',
          l.queixa, l.cor, l.status, dataHora(l.chegada_em), dataHora(l.triado_em),
          dataHora(l.chamada_consulta), dataHora(l.fim_em), l.desfecho,
        ]),
      ];
      return {
        nome: `triafila_${de}_a_${ate}.csv`,
        // O BOM faz o Excel reconhecer os acentos.
        conteudo: `\uFEFF${tabela.map((l) => l.map(campoCsv).join(';')).join('\r\n')}\r\n`,
      };
    },
  };
}
