import { api, aoVivo, avisar, el, item, lembrarLocal, preencher, tentar } from './comum.js';

const $ = (id) => document.getElementById(id);

const SITUACAO = {
  AGUARDANDO_TRIAGEM: 'Aguardando triagem',
  EM_TRIAGEM: 'Chamado para triagem',
  AGUARDANDO_ATENDIMENTO: 'Aguardando consulta',
  CHAMADO: 'Chamado para consulta',
  EM_ATENDIMENTO: 'Em consulta',
  FINALIZADO: 'Finalizado',
  NAO_COMPARECEU: 'Não compareceu',
};

const linha = (a) => item(a,
  el('small', {}, SITUACAO[a.status] + (a.local ? ` · ${a.local}` : '')));

const atualizar = aoVivo('fila', async (atual) => {
  const { triagem, atendimento, emAndamento, encerrados } = await api('/filas');
  if (!atual()) return;
  const chamando = emAndamento.filter((a) => a.status !== 'EM_ATENDIMENTO');
  const emConsulta = emAndamento.filter((a) => a.status === 'EM_ATENDIMENTO');
  // Primeiro a fila da consulta (por prioridade), depois quem ainda vai para a triagem.
  triagem.sort((a, b) => b.preferencial - a.preferencial
    || a.chegadaEm.localeCompare(b.chegadaEm) || a.id - b.id);

  preencher($('agora'), chamando.map(linha), 'Ninguém sendo chamado.');
  preencher($('faltam'), [...atendimento, ...triagem].map(linha), 'Ninguém aguardando.');
  preencher($('chamados'), [...emConsulta, ...encerrados].map(linha), 'Ninguém ainda hoje.');
});

function ligarChamada(tipo, rota, chaveSala) {
  const sala = $(chaveSala);
  lembrarLocal(sala, chaveSala);
  $(`chamar-${tipo}`).addEventListener('click', (evento) => tentar(async () => {
    const a = await api(rota, { local: sala.value });
    avisar(`Chamando ${a.senha} · ${a.nome}.`);
    atualizar();
  }, evento.target));
}

ligarChamada('triagem', '/triagem/chamar', 'sala-triagem');
ligarChamada('consulta', '/consultorio/chamar', 'sala-consultorio');

// A recepção só acompanha; o servidor confere o perfil de novo em cada chamada.
tentar(async () => {
  const { perfil } = await api('/eu');
  const triagem = ['ENFERMAGEM', 'ADMIN'].includes(perfil);
  const consulta = ['MEDICO', 'ADMIN'].includes(perfil);
  $('controle-triagem').hidden = !triagem;
  $('controle-consulta').hidden = !consulta;
  $('controles').hidden = !triagem && !consulta;
});
