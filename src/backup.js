// Cópia de segurança sem depender do mysqldump. Sessões ficam de fora de propósito.
import mysql from 'mysql2/promise';

// Na ordem em que podem ser inseridas (chaves estrangeiras).
const TABELAS = ['usuarios', 'pacientes', 'atendimentos', 'triagens', 'chamadas',
  'sequencia_senhas', 'auditoria'];

// Datas como texto: voltam para o banco exatamente como saíram.
const conectar = (config) => mysql.createConnection({ ...config, dateStrings: true, timezone: 'Z' });

export async function copiar(config) {
  const conexao = await conectar(config);
  try {
    // Uma "foto" consistente, mesmo com o sistema em uso.
    await conexao.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conexao.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const tabelas = {};
    for (const nome of TABELAS) [tabelas[nome]] = await conexao.query(`SELECT * FROM ${nome}`);
    await conexao.query('COMMIT');
    return { versao: 1, criadoEm: new Date().toISOString(), tabelas };
  } finally {
    await conexao.end();
  }
}

/** Restaura num banco vazio; com `substituir`, apaga antes o que houver. Tudo ou nada. */
export async function restaurar(config, copia, { substituir = false } = {}) {
  if (copia?.versao !== 1 || !TABELAS.every((t) => Array.isArray(copia.tabelas?.[t]))) {
    throw new Error('Este arquivo não é uma cópia de segurança do TriaFila.');
  }
  const conexao = await conectar(config);
  try {
    await conexao.beginTransaction();
    for (const nome of TABELAS) {
      const [[{ total }]] = await conexao.query(`SELECT COUNT(*) AS total FROM ${nome}`);
      if (total && !substituir) {
        throw new Error('O banco já tem dados. Para apagar tudo e restaurar, acrescente --substituir.');
      }
    }
    await conexao.query('DELETE FROM sessoes');
    for (const nome of [...TABELAS].reverse()) await conexao.query(`DELETE FROM ${nome}`);
    for (const nome of TABELAS) {
      for (const linha of copia.tabelas[nome]) {
        const valores = Object.fromEntries(Object.entries(linha).map(([coluna, v]) =>
          [coluna, v !== null && typeof v === 'object' ? JSON.stringify(v) : v]));
        await conexao.query(`INSERT INTO ${nome} SET ?`, [valores]);
      }
    }
    await conexao.commit();
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    await conexao.end();
  }
}
