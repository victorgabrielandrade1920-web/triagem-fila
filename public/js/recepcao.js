import { api, aoVivo, avisar, el, hora, item, preencher, tentar } from './comum.js';

const formulario = document.getElementById('cadastro');
const fila = document.getElementById('fila');

const atualizar = aoVivo('fila', async (atual) => {
  const { triagem } = await api('/filas');
  if (!atual()) return;
  // Mesma ordem usada pelo servidor ao chamar: preferenciais primeiro, depois chegada.
  triagem.sort((a, b) => b.preferencial - a.preferencial
    || a.chegadaEm.localeCompare(b.chegadaEm) || a.id - b.id);
  preencher(fila, triagem.map((a) => item(a,
    el('small', {}, `Chegou às ${hora(a.chegadaEm)} · ${a.queixa}`),
  )), 'Ninguém aguardando.');
});

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(formulario));
  dados.prioridadeLegal = formulario.prioridadeLegal.checked;
  tentar(async () => {
    const atendimento = await api('/atendimentos', dados);
    avisar(`Senha ${atendimento.senha} gerada para ${atendimento.nome}.`);
    formulario.reset();
    formulario.nome.focus();
    atualizar();
  }, evento.submitter);
});
