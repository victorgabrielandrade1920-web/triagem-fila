// Uso: npm run usuario:criar -- <login> <perfil> "Nome Completo"
// A senha é pedida em seguida e não aparece na tela.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { criarUsuario, PERFIS } from '../src/auth.js';
import { criarPool } from '../src/db.js';

const [login, perfil, ...nome] = process.argv.slice(2);
if (!login || !perfil || !nome.length) {
  console.error(`Uso: npm run usuario:criar -- <login> <${PERFIS.join('|')}> "Nome Completo"`);
  process.exit(1);
}

function perguntarSenha() {
  let oculto = false;
  const saida = new Writable({
    write(pedaco, codificacao, pronto) {
      if (!oculto) process.stdout.write(pedaco, codificacao);
      pronto();
    },
  });
  const leitor = createInterface({ input: process.stdin, output: saida, terminal: true });
  return new Promise((resolve) => {
    leitor.question('Senha (mínimo 8 caracteres): ', (senha) => {
      leitor.close();
      process.stdout.write('\n');
      resolve(senha);
    });
    oculto = true;
  });
}

const pool = criarPool();
try {
  const senha = await perguntarSenha();
  const criado = await criarUsuario(pool, {
    login, perfil: perfil.toUpperCase(), nome: nome.join(' '), senha,
  });
  console.log(criado ? `Usuário "${login}" criado.` : `O login "${login}" já existe.`);
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
