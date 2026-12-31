import { api, avisar, el, tentar } from './comum.js';

const $ = (id) => document.getElementById(id);
const PERFIS = { RECEPCAO: 'Recepção', ENFERMAGEM: 'Enfermagem', MEDICO: 'Médico', ADMIN: 'Administrador' };

function cartao(u) {
  const nome = el('input', { value: u.nome, maxlength: 120 });
  const perfil = el('select', {}, ...Object.entries(PERFIS).map(([valor, texto]) =>
    el('option', { value: valor, selected: valor === u.perfil }, texto)));
  const ativo = el('input', { type: 'checkbox', checked: u.ativo });
  const senha = el('input', { type: 'password', minlength: 8, maxlength: 200, autocomplete: 'new-password' });

  return el('li', { class: 'item' },
    el('header', {}, el('span', { class: 'senha' }, u.login),
      !u.ativo && el('span', { class: 'etiqueta' }, 'Desativada')),
    el('div', { class: 'linha' },
      el('label', {}, 'Nome', nome),
      el('label', {}, 'Perfil', perfil),
      el('label', {}, 'Nova senha', senha)),
    el('label', { class: 'marcacao' }, ativo, 'Conta ativa'),
    el('div', { class: 'acoes' },
      el('button', {
        onclick: (e) => tentar(async () => {
          await api(`/usuarios/${u.id}`, { nome: nome.value, perfil: perfil.value, ativo: ativo.checked });
          avisar('Alterações salvas.');
          await carregar();
        }, e.target),
      }, 'Salvar'),
      el('button', {
        class: 'secundario',
        onclick: (e) => tentar(async () => {
          await api(`/usuarios/${u.id}/senha`, { senha: senha.value });
          senha.value = '';
          avisar('Senha trocada. Quem usava esta conta precisa entrar de novo.');
        }, e.target),
      }, 'Trocar senha'),
    ),
  );
}

async function carregar() {
  $('lista').replaceChildren(...(await api('/usuarios')).map(cartao));
}

$('novo').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  tentar(async () => {
    await api('/usuarios', Object.fromEntries(new FormData(form)));
    form.reset();
    avisar('Conta criada.');
    await carregar();
  }, e.submitter);
});
tentar(carregar);
