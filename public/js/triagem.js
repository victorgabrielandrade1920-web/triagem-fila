import { api, aoVivo, avisar, el, item, lembrarLocal, preencher, tentar } from './comum.js';

const $ = (id) => document.getElementById(id);
const formulario = $('classificacao');
const sugestao = $('sugestao');
const local = $('local');
lembrarLocal(local, 'sala-triagem');

let selecionado = null;

const { cores, discriminadores } = await api('/protocolo');
formulario.cor.append(
  el('option', { value: '' }, 'Selecione'),
  ...Object.entries(cores).map(([cor, c]) => el('option', { value: cor },
    `${cor} · ${c.rotulo} (até ${c.tempoAlvoMin} min)`)),
);
$('discriminadores').append(...Object.entries(discriminadores).map(([codigo, d]) =>
  el('label', { class: 'marcacao' },
    el('input', { type: 'checkbox', name: 'discriminadores', value: codigo }), d.texto)));

function lerFormulario() {
  const dados = new FormData(formulario);
  return { ...Object.fromEntries(dados), discriminadores: dados.getAll('discriminadores') };
}

let pedido = 0;
async function sugerir() {
  const meu = ++pedido;
  try {
    const { cor, avisos } = await api('/sugestao', lerFormulario());
    if (meu !== pedido) return;
    sugestao.textContent = cor ?? '—';
    sugestao.className = `etiqueta ${cor ?? ''}`;
    $('avisos').textContent = avisos.join(' ');
    // Sem nenhum dado preenchido, não escolhe cor sozinho.
    if (!$('manter').checked) formulario.cor.value = cor ?? '';
  } catch (erro) {
    if (meu === pedido) $('avisos').textContent = erro.message;
  }
}

// Escolher na lista passa a valer a escolha manual.
formulario.cor.addEventListener('change', () => { $('manter').checked = true; });

function abrir(a) {
  selecionado = a.id;
  formulario.reset();
  $('paciente').textContent = `${a.senha} · ${a.nome}, ${a.idade} anos`;
  $('queixa').textContent = `Queixa: ${a.queixa}${a.cor ? ` · Classificação atual: ${a.cor}` : ''}`;
  formulario.hidden = false;
  formulario.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  sugerir();
}

function fechar() {
  selecionado = null;
  formulario.hidden = true;
}

const atualizar = aoVivo('fila', async (atual) => {
  const { atendimento, emAndamento } = await api('/filas');
  if (!atual()) return;
  const emTriagem = emAndamento.filter((a) => a.status === 'EM_TRIAGEM');

  preencher($('em-triagem'), emTriagem.map((a) => item(a,
    el('small', {}, `${a.local} · ${a.queixa}`),
    el('div', { class: 'acoes' },
      el('button', { onclick: () => abrir(a) }, 'Classificar'),
      el('button', { class: 'secundario', onclick: (e) => executar(a, 'rechamar', e.target) }, 'Rechamar'),
      el('button', { class: 'secundario', onclick: (e) => executar(a, 'ausente', e.target) }, 'Não compareceu'),
    ),
  )), 'Nenhum paciente na sala.');

  preencher($('classificados'), atendimento.map((a) => item(a,
    el('div', { class: 'acoes' },
      el('button', { class: 'secundario', onclick: () => abrir(a) }, 'Reavaliar')),
  )), 'Ninguém aguardando atendimento.');

  // Se outra tela já chamou o paciente aberto, fecha o formulário.
  if (selecionado && ![...emTriagem, ...atendimento].some((a) => a.id === selecionado)) fechar();
});

function executar(a, acao, botao) {
  tentar(async () => {
    await api(`/atendimentos/${a.id}/${acao}`, {});
    atualizar();
  }, botao);
}

$('chamar').addEventListener('click', (evento) => tentar(async () => {
  abrir(await api('/triagem/chamar', { local: local.value }));
  atualizar();
}, evento.target));

$('cancelar').addEventListener('click', fechar);
formulario.addEventListener('input', sugerir);
formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  tentar(async () => {
    await sugerir(); // garante que a cor automática está em dia
    const a = await api(`/atendimentos/${selecionado}/triagem`, lerFormulario());
    avisar(`${a.senha} classificado como ${a.cor}.`);
    fechar();
    atualizar();
  }, evento.submitter);
});
