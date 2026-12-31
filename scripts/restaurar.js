// Uso: npm run db:restaurar -- backups/<arquivo>.json.gz [--substituir]
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { restaurar } from '../src/backup.js';
import { configDoAmbiente, prepararBanco } from '../src/db.js';

const argumentos = process.argv.slice(2);
const arquivo = argumentos.find((a) => !a.startsWith('--'));
if (!arquivo) {
  console.error('Uso: npm run db:restaurar -- backups/<arquivo>.json.gz [--substituir]');
  process.exit(1);
}

try {
  const config = configDoAmbiente();
  const copia = JSON.parse(gunzipSync(await readFile(arquivo)));
  await prepararBanco(config);
  await restaurar(config, copia, { substituir: argumentos.includes('--substituir') });
  console.log('Dados restaurados.');
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
}
