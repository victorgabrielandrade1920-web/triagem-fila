export async function api(caminho, corpo) {
  const resposta = await fetch(`/api${caminho}`, corpo === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json().catch(() => ({}));
  // Sessão ausente ou expirada: volta para o login.
  if (resposta.status === 401 && caminho !== '/login') location.replace('/login.html');
  if (!resposta.ok) throw new Error(dados.erro ?? 'Falha na comunicação com o servidor.');
  return dados;
}

/** Cria elementos sem innerHTML: texto digitado por usuários nunca vira HTML. */
export function el(tag, atributos = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(atributos)) {
    if (chave.startsWith('on')) no.addEventListener(chave.slice(2), valor);
    else if (valor !== null && valor !== undefined && valor !== false) no.setAttribute(chave, valor);
  }
  no.append(...filhos.filter((f) => f !== null && f !== undefined && f !== false));
  return no;
}

let temporizador;
export function avisar(mensagem, erro = false) {
  let caixa = document.getElementById('aviso');
  if (!caixa) {
    caixa = el('div', { id: 'aviso', role: 'status' });
    document.body.append(caixa);
  }
  caixa.textContent = mensagem;
  caixa.className = erro ? 'erro' : '';
  caixa.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { caixa.hidden = true; }, 5000);
}

/** Executa uma ação mostrando o erro, se houver. */
export async function tentar(acao, botao) {
  if (botao) botao.disabled = true;
  try {
    return await acao();
  } catch (erro) {
    avisar(erro.message, true);
    return null;
  } finally {
    if (botao) botao.disabled = false;
  }
}

/** Recarrega a tela quando o servidor avisa que algo mudou (e ao reconectar). */
export function aoVivo(evento, carregar) {
  let versao = 0;
  // Descarta respostas antigas que cheguem depois de uma mais nova.
  const atualizar = () => tentar(async () => {
    const minha = ++versao;
    await carregar(() => minha === versao);
  });
  escutar((tipo) => {
    if (tipo === evento || tipo === 'open') atualizar();
  });
  atualizar();
  return atualizar;
}

/**
 * O navegador permite só 6 conexões HTTP/1.1 por servidor, e cada canal de eventos
 * ocupa uma. Por isso apenas uma aba se conecta e repassa os avisos às outras;
 * quando ela fecha ou muda de página, outra assume.
 */
function escutar(receber) {
  let liberar = () => {};
  let fonte;
  const conectar = (avisarTipo) => {
    fonte = new EventSource('/api/eventos');
    for (const tipo of ['fila', 'chamada', 'open']) {
      fonte.addEventListener(tipo, () => avisarTipo(tipo));
    }
  };

  // Ao sair da página, solta a conexão; ao voltar pelo "Voltar", recarrega.
  window.addEventListener('pagehide', () => { fonte?.close(); liberar(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

  // navigator.locks não existe em HTTP fora do localhost (ex.: TV acessando pelo IP).
  if (!navigator.locks) return conectar(receber);

  const canal = new BroadcastChannel('triafila-eventos');
  canal.onmessage = (e) => receber(e.data);
  navigator.locks.request('triafila-eventos', () => new Promise((resolve) => {
    liberar = resolve;
    conectar((tipo) => {
      receber(tipo);
      canal.postMessage(tipo);
    });
  }));
}

export function hora(iso) {
  return iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';
}

export function minutosDesde(iso) {
  return Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000));
}

export function etiqueta(cor) {
  return cor ? el('span', { class: `etiqueta ${cor}` }, cor) : null;
}

export function item(a, ...extras) {
  return el('li', { class: 'item', 'data-cor': a.cor },
    el('header', {},
      el('span', { class: 'senha' }, a.senha),
      el('span', {}, `${a.nome}, ${a.idade} anos`),
      etiqueta(a.cor),
      a.preferencial && el('span', { class: 'etiqueta' }, 'Preferencial'),
    ),
    ...extras,
  );
}

export function preencher(lista, elementos, vazio) {
  lista.replaceChildren(...(elementos.length ? elementos : [el('li', { class: 'vazio' }, vazio)]));
}

/** Guarda o nome do guichê/consultório deste computador. */
export function lembrarLocal(campo, chave) {
  campo.value = localStorage.getItem(chave) ?? campo.value;
  campo.addEventListener('change', () => localStorage.setItem(chave, campo.value));
}

// O menu só esconde o que não serve ao perfil; quem protege é o servidor.
const paginas = [
  ['/', 'Recepção', ['RECEPCAO']],
  ['/triagem.html', 'Triagem', ['ENFERMAGEM']],
  ['/consultorio.html', 'Consultório', ['MEDICO']],
  ['/fila.html', 'Fila', ['RECEPCAO', 'ENFERMAGEM', 'MEDICO']],
  ['/painel.html', 'Painel', ['RECEPCAO', 'ENFERMAGEM', 'MEDICO']],
  ['/historico.html', 'Histórico', ['ENFERMAGEM', 'MEDICO']],
  ['/relatorios.html', 'Relatórios', ['ENFERMAGEM', 'MEDICO']],
  ['/usuarios.html', 'Usuários', []],
];

const podeVer = (perfil, perfis) => perfil === 'ADMIN' || perfis.includes(perfil);

export function paginaInicial(perfil) {
  return paginas.find(([, , perfis]) => podeVer(perfil, perfis))[0];
}

async function montarMenu(nav) {
  const usuario = await api('/eu');
  const permitidas = paginas.filter(([, , perfis]) => podeVer(usuario.perfil, perfis));
  const atual = location.pathname === '/index.html' ? '/' : location.pathname;
  if (!permitidas.some(([href]) => href === atual)) {
    location.replace(paginaInicial(usuario.perfil));
    return;
  }
  nav.append(
    el('strong', {}, '✚ TriaFila'),
    ...permitidas.map(([href, nome]) => el('a', {
      href,
      'aria-current': atual === href ? 'page' : null,
      target: nome === 'Painel' ? '_blank' : null,
    }, nome)),
    el('span', { class: 'usuario' }, usuario.nome),
    el('button', {
      class: 'secundario',
      onclick: (e) => tentar(async () => {
        await api('/logout', {});
        location.replace('/login.html');
      }, e.target),
    }, 'Sair'),
  );
}

const nav = document.querySelector('nav');
if (nav) tentar(() => montarMenu(nav));

/** Na demonstração online, avisa para não digitar dados reais. O painel fica limpo. */
async function avisarDemonstracao() {
  if (location.pathname === '/painel.html') return;
  const { demo } = await api('/demo');
  if (!demo) return;
  const acesso = location.pathname === '/login.html'
    ? ' Entre com o login admin e a senha demo-triafila.' : '';
  document.body.prepend(el('p', { class: 'faixa-demo' },
    `Demonstração: não digite dados reais. Os dados voltam ao início de tempos em tempos.${acesso}`));
}
avisarDemonstracao().catch(() => {});
