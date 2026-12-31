import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';

export function configDoAmbiente(env = process.env) {
  const host = env.DB_HOST ?? '127.0.0.1';
  return {
    host,
    // O MySQL 8 exige isto para autenticar sem TLS. Só é liberado na própria
    // máquina, onde não há rede por onde interceptar a senha.
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(host)
      // Rede interna do Docker Compose, que não é exposta.
      || env.DB_REDE_INTERNA === '1',
    port: Number(env.DB_PORT ?? 3306),
    user: env.DB_USER ?? 'root',
    password: env.DB_PASSWORD ?? '',
    database: env.DB_NAME ?? 'triagem',
    // Banco em outra máquina: DB_SSL=1 criptografa a conexão e confere o certificado.
    ...(env.DB_SSL === '1' && {
      ssl: {
        rejectUnauthorized: true,
        ...(env.DB_SSL_CA && { ca: readFileSync(env.DB_SSL_CA, 'utf8') }),
      },
    }),
  };
}

export function criarPool(config = configDoAmbiente()) {
  return mysql.createPool({
    ...config,
    connectionLimit: 10,
    timezone: 'Z',
    dateStrings: ['DATE'],
  });
}

/** Cria o banco (se não existir) e aplica o schema. */
export async function prepararBanco(config = configDoAmbiente()) {
  const { database, ...servidor } = config;
  if (!/^\w+$/.test(database)) throw new Error(`Nome de banco inválido: ${database}`);
  const conexao = await mysql.createConnection({ ...servidor, multipleStatements: true });
  try {
    await conexao.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
    await conexao.query(`USE \`${database}\``);
    const schema = await readFile(new URL('../sql/schema.sql', import.meta.url), 'utf8');
    await conexao.query(schema);
    // Bancos criados antes da tela de usuários não têm a coluna "ativo".
    const [colunas] = await conexao.query("SHOW COLUMNS FROM usuarios LIKE 'ativo'");
    if (!colunas.length) {
      await conexao.query('ALTER TABLE usuarios ADD COLUMN ativo BOOLEAN NOT NULL DEFAULT TRUE AFTER senha_hash');
    }
  } finally {
    await conexao.end();
  }
}

/** Executa `trabalho` numa transação, com commit ou rollback automático. */
export async function transacao(pool, trabalho) {
  const conexao = await pool.getConnection();
  try {
    // READ COMMITTED evita gap locks, que atrapalhariam as chamadas simultâneas.
    await conexao.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conexao.beginTransaction();
    const resultado = await trabalho(conexao);
    await conexao.commit();
    return resultado;
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    conexao.release();
  }
}
