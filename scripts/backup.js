// Uso: npm run db:backup   (grava em backups/)
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { copiar } from '../src/backup.js';
import { configDoAmbiente } from '../src/db.js';

const copia = await copiar(configDoAmbiente());
const pasta = process.env.BACKUP_DIR ?? 'backups';
await mkdir(pasta, { recursive: true });
const arquivo = `${pasta}/triagem-${copia.criadoEm.replace(/[:.]/g, '-')}.json.gz`;
await writeFile(arquivo, gzipSync(JSON.stringify(copia)));
console.log(`Cópia gravada em ${arquivo}`);
console.log('Ela contém dados de pacientes: guarde em local seguro, fora deste computador.');
