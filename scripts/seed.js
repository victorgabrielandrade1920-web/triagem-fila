// Cria contas e pacientes fictícios para demonstração.
// A senha abaixo é pública: use estas contas só no seu computador.
import { criarServico } from '../src/atendimentos.js';
import { criarUsuario } from '../src/auth.js';
import { criarPool } from '../src/db.js';

const pool = criarPool();
const servico = criarServico(pool);

const pacientes = [
  ['Ana Beatriz Souza', '1994-03-12', 'F', 'Dor de garganta há dois dias', 'VERDE', { dor: 3 }],
  ['Carlos Eduardo Lima', '1958-11-02', 'M', 'Dor forte no peito', 'LARANJA',
    { discriminadores: ['DOR_PRECORDIAL'], dor: 8 }],
  ['Mariana Alves', '2001-07-25', 'F', 'Febre e mal-estar', 'AMARELO', { temperatura: 39.1 }],
  ['João Pedro Santos', '1987-01-30', 'M', 'Renovar receita', 'AZUL', {}],
  ['Lúcia Ferreira', '1949-05-18', 'F', 'Tontura', null, {}],
  ['Rafael Oliveira', '2015-09-09', 'M', 'Caiu e machucou o braço', null, {}],
];

const SENHA_DEMO = 'demo-triafila';
const usuarios = [
  ['recepcao', 'Recepção Demo', 'RECEPCAO'],
  ['enfermagem', 'Enfermagem Demo', 'ENFERMAGEM'],
  ['medico', 'Médico Demo', 'MEDICO'],
  ['admin', 'Administração Demo', 'ADMIN'],
];

try {
  for (const [login, nome, perfil] of usuarios) {
    const criado = await criarUsuario(pool, { login, nome, perfil, senha: SENHA_DEMO });
    console.log(`Usuário ${login}: ${criado ? `criado (senha ${SENHA_DEMO})` : 'já existia'}`);
  }

  // Primeiro cadastra e tria os que terão cor; os outros ficam aguardando triagem.
  const ordenados = [...pacientes].sort((a, b) => Number(!a[4]) - Number(!b[4]));
  for (const [nome, dataNascimento, sexo, queixa, cor, sinais] of ordenados) {
    const atendimento = await servico.cadastrar({ nome, dataNascimento, sexo, queixa });
    if (cor) {
      // Atribui a cor direto, sem passar pela fila, para não mexer em pacientes já cadastrados.
      await pool.query("UPDATE atendimentos SET status = 'EM_TRIAGEM' WHERE id = ?", [atendimento.id]);
      await servico.triar(atendimento.id, { cor, ...sinais });
    }
    console.log(`${atendimento.senha}  ${nome}${cor ? `  (${cor})` : ''}`);
  }
} finally {
  await pool.end();
}
