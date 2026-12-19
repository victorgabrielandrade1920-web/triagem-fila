import { api, aoVivo, el, etiqueta, hora } from './comum.js';

const $ = (id) => document.getElementById(id);
const campoDia = $('dia');

const SITUACAO = {
  AGUARDANDO_TRIAGEM: 'Aguardando triagem',
  EM_TRIAGEM: 'Em triagem',
  AGUARDANDO_ATENDIMENTO: 'Aguardando atendimento',
  CHAMADO: 'Chamado',
  EM_ATENDIMENTO: 'Em atendimento',
  FINALIZADO: 'Finalizado',
  NAO_COMPARECEU: 'Não compareceu',
};

const indicador = (titulo, valor, detalhe, cor) => el('div', { class: 'item', 'data-cor': cor },
  titulo, el('b', {}, String(valor)), el('small', {}, detalhe));

const atualizar = aoVivo('fila', async (atual) => {
  const dados = await api(`/historico${campoDia.value ? `?dia=${campoDia.value}` : ''}`);
  if (!atual()) return;
  campoDia.value = dados.dia;

  $('indicadores').replaceChildren(
    indicador('Total do dia', dados.total, 'atendimentos'),
    ...dados.porCor.map((c) => indicador(c.cor, c.total,
      c.esperaMediaMin === null ? 'sem chamadas' : `espera média ${c.esperaMediaMin} min`, c.cor)),
  );

  $('linhas').replaceChildren(...dados.atendimentos.map((a) => el('tr', {},
    ...[
      a.senha, a.nome, etiqueta(a.cor) ?? '—', SITUACAO[a.status],
      hora(a.chegadaEm), hora(a.triadoEm),
      // Antes disso, chamadoEm ainda é o horário da chamada para a triagem.
      hora(['CHAMADO', 'EM_ATENDIMENTO', 'FINALIZADO'].includes(a.status) ? a.chamadoEm : null),
      hora(a.fimEm), a.desfecho ?? '—',
    ].map((valor) => el('td', {}, valor)),
  )));
});

campoDia.addEventListener('change', atualizar);
