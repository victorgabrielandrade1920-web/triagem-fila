// Sobe a demonstração online: MySQL e servidor no mesmo contêiner.
// Os dados voltam ao início sempre que o contêiner é recriado. Não use em produção.
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { criarPool, prepararBanco } from '../src/db.js';

// Ajustes para caber nos 512 MB do plano grátis.
const mysqld = spawn(process.env.MYSQLD ?? 'mysqld', [
  '--no-defaults',
  `--datadir=${process.env.DADOS_DEMO ?? '/demo'}`,
  `--port=${process.env.DB_PORT ?? 3306}`,
  '--bind-address=127.0.0.1',
  `--socket=${join(tmpdir(), 'mysql.sock')}`,
  `--pid-file=${join(tmpdir(), 'mysqld.pid')}`,
  '--mysqlx=OFF',
  '--skip-log-bin',
  '--performance-schema=OFF',
  '--innodb-buffer-pool-size=32M',
  '--innodb-log-buffer-size=4M',
  '--innodb-redo-log-capacity=16M',
  '--innodb-use-native-aio=0',
  '--key-buffer-size=1M',
  '--max-connections=30',
  '--table-open-cache=64',
  '--temptable-max-ram=8M',
  ...(process.platform === 'win32' ? ['--console'] : []),
], { stdio: 'inherit' });

// Sem banco não há sistema: encerra para a hospedagem reiniciar o contêiner.
mysqld.on('exit', (codigo) => {
  console.error(`O MySQL encerrou (código ${codigo}).`);
  process.exit(1);
});

for (let tentativa = 1; ; tentativa++) {
  try {
    await prepararBanco();
    break;
  } catch (erro) {
    if (tentativa >= 120) throw erro;
    await esperar(1000);
  }
}

const pool = criarPool();
const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM atendimentos');
await pool.end();
if (total === 0) {
  const semente = fileURLToPath(new URL('../scripts/seed.js', import.meta.url));
  if (spawnSync(process.execPath, [semente], { stdio: 'inherit' }).status !== 0) process.exit(1);
}

await import('../src/server.js');
