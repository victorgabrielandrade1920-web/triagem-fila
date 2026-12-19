import { api, paginaInicial, tentar } from './comum.js';

const formulario = document.getElementById('login');

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  tentar(async () => {
    const usuario = await api('/login', Object.fromEntries(new FormData(formulario)));
    location.replace(paginaInicial(usuario.perfil));
  }, evento.submitter);
});
