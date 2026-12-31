import { criarApp } from './app.js';
import { criarPool } from './db.js';

const pool = criarPool();
try {
  await pool.query('SELECT 1 FROM atendimentos LIMIT 1');
  await pool.query('SELECT ativo FROM usuarios LIMIT 1');
} catch (erro) {
  console.error(`Não foi possível acessar o banco: ${erro.message}`);
  console.error('Confira o arquivo .env e rode "npm run db:setup".');
  process.exit(1);
}

const porta = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

criarApp(pool).listen(porta, host, (erro) => {
  if (erro) throw erro;
  console.log(`Sistema no ar em http://localhost:${porta}`);
});
