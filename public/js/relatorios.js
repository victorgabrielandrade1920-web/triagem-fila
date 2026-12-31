import { api, el, etiqueta, tentar } from './comum.js';

const $ = (id) => document.getElementById(id);
const filtro = $('filtro');

const espera = (min) => (min === null ? '—' : `${min} min`);
const indicador = (titulo, valor) => el('div', { class: 'item' }, titulo, el('b', {}, String(valor)));
const linha = (primeira, n) => el('tr', {},
  ...[primeira, n.total, n.finalizados, n.ausentes, espera(n.esperaMediaMin)]
    .map((v) => el('td', {}, v instanceof Node ? v : String(v))));

async function carregar(consulta = '') {
  const dados = await api(`/relatorios${consulta}`);
  filtro.de.value = dados.de;
  filtro.ate.value = dados.ate;
  $('exportar').href = `/api/relatorios/csv?de=${dados.de}&ate=${dados.ate}`;
  $('exportar').hidden = false;
  $('indicadores').replaceChildren(
    indicador('Atendimentos', dados.total),
    indicador('Finalizados', dados.finalizados),
    indicador('Não compareceram', dados.ausentes),
    indicador('Espera média', espera(dados.esperaMediaMin)),
  );
  $('cores').replaceChildren(...dados.porCor.map((c) => linha(etiqueta(c.cor), c)));
  $('dias').replaceChildren(...dados.porDia.map((d) => linha(d.dia.split('-').reverse().join('/'), d)));
}

filtro.addEventListener('submit', (e) => {
  e.preventDefault();
  tentar(() => carregar(`?${new URLSearchParams(new FormData(filtro))}`), e.submitter);
});
tentar(() => carregar());
