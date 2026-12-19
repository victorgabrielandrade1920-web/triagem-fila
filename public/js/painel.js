import { api, aoVivo, el, preencher } from './comum.js';

const $ = (id) => document.getElementById(id);
let ultimaId = null;
let audio = null;

// O navegador só libera som depois de um clique.
$('som').addEventListener('click', () => {
  audio = new AudioContext();
  $('som').hidden = true;
});

function anunciar(chamada) {
  if (!audio) return;
  [880, 660].forEach((frequencia, i) => {
    const oscilador = audio.createOscillator();
    const volume = audio.createGain();
    const inicio = audio.currentTime + i * 0.35;
    oscilador.frequency.value = frequencia;
    volume.gain.setValueAtTime(0.3, inicio);
    volume.gain.exponentialRampToValueAtTime(0.001, inicio + 0.3);
    oscilador.connect(volume).connect(audio.destination);
    oscilador.start(inicio);
    oscilador.stop(inicio + 0.3);
  });
  const fala = new SpeechSynthesisUtterance(
    `Senha ${chamada.senha.split('').join(' ')}, ${chamada.local}`,
  );
  fala.lang = 'pt-BR';
  setTimeout(() => speechSynthesis.speak(fala), 800);
}

aoVivo('chamada', async (atual) => {
  const [chamada, ...anteriores] = await api('/painel');
  if (!atual()) return;

  preencher($('anteriores'), anteriores.map((c) => el('li', { 'data-cor': c.cor },
    el('strong', {}, c.senha), el('span', {}, c.local))), 'Nenhuma ainda.');

  if (!chamada) return;
  $('senha').textContent = chamada.senha;
  $('nome').textContent = chamada.nome;
  $('local').textContent = chamada.local;
  const caixa = $('atual');
  if (chamada.cor) caixa.dataset.cor = chamada.cor;
  else delete caixa.dataset.cor;

  // Não toca ao abrir a tela, só quando chega uma chamada nova.
  if (ultimaId !== null && chamada.id > ultimaId) {
    caixa.classList.remove('piscar');
    void caixa.offsetWidth; // reinicia a animação
    caixa.classList.add('piscar');
    anunciar(chamada);
  }
  ultimaId = chamada.id;
});
