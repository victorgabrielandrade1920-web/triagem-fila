import { api, aoVivo, el, item, lembrarLocal, minutosDesde, preencher, tentar } from './comum.js';

const $ = (id) => document.getElementById(id);
const local = $('local');
lembrarLocal(local, 'sala-consultorio');

// Desfechos digitados sobrevivem às atualizações em tempo real.
const rascunhos = new Map();

const atualizar = aoVivo('fila', async (atual) => {
  const { atendimento, emAndamento } = await api('/filas');
  if (!atual()) return;

  preencher($('fila'), atendimento.map((a) => item(a,
    el('small', {}, a.queixa),
    el('small', { class: a.atrasoMin ? 'atraso' : null },
      `Aguardando há ${minutosDesde(a.triadoEm)} min`
      + (a.atrasoMin ? ` · tempo-alvo estourado em ${a.atrasoMin} min` : '')),
  )), 'Ninguém aguardando.');

  const comigo = emAndamento.filter((a) => a.status !== 'EM_TRIAGEM');
  const focado = document.activeElement?.dataset?.id;
  preencher($('andamento'), comigo.map(cartao), 'Nenhum paciente chamado.');
  if (focado) document.querySelector(`textarea[data-id="${focado}"]`)?.focus();
});

function cartao(a) {
  const botao = (rotulo, acao, classe, corpo) => el('button', {
    class: classe,
    onclick: (e) => tentar(async () => {
      await api(`/atendimentos/${a.id}/${acao}`, corpo?.() ?? {});
      if (acao === 'finalizar') rascunhos.delete(a.id);
      atualizar();
    }, e.target),
  }, rotulo);

  if (a.status === 'CHAMADO') {
    return item(a,
      el('small', {}, `${a.local} · aguardando o paciente entrar`),
      el('div', { class: 'acoes' },
        botao('Iniciar atendimento', 'iniciar'),
        botao('Rechamar', 'rechamar', 'secundario'),
        botao('Não compareceu', 'ausente', 'secundario'),
      ));
  }

  const desfecho = el('textarea', {
    rows: 2,
    maxlength: 500,
    'data-id': a.id,
    placeholder: 'Desfecho (alta, internação, encaminhamento...)',
    'aria-label': `Desfecho de ${a.senha}`,
    oninput: (e) => rascunhos.set(a.id, e.target.value),
  });
  desfecho.value = rascunhos.get(a.id) ?? '';
  return item(a,
    el('small', {}, `${a.local} · em atendimento · ${a.queixa}`),
    desfecho,
    el('div', { class: 'acoes' },
      botao('Finalizar', 'finalizar', null, () => ({ desfecho: desfecho.value }))));
}

$('chamar').addEventListener('click', (evento) => tentar(async () => {
  await api('/consultorio/chamar', { local: local.value });
  atualizar();
}, evento.target));

// Os minutos de espera avançam mesmo sem novos eventos.
setInterval(atualizar, 60_000);
