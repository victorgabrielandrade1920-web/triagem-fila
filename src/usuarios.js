import { criarUsuario, gerarHash, PERFIS } from './auth.js';
import { transacao } from './db.js';
import { ErroDeNegocio } from './domain/validacao.js';

export function criarGestaoDeUsuarios(pool) {
  async function buscar(id, conexao = pool) {
    const [[u]] = await conexao.query(
      'SELECT id, login, nome, perfil, ativo FROM usuarios WHERE id = ?', [id]);
    if (!u) throw new ErroDeNegocio('Usuário não encontrado.', 404);
    return { ...u, ativo: Boolean(u.ativo) };
  }

  const encerrarSessoes = (conexao, id) =>
    conexao.query('DELETE FROM sessoes WHERE usuario_id = ?', [id]);

  return {
    async listar() {
      const [linhas] = await pool.query(
        'SELECT id, login, nome, perfil, ativo FROM usuarios ORDER BY ativo DESC, nome, id');
      return linhas.map((u) => ({ ...u, ativo: Boolean(u.ativo) }));
    },

    async criar(corpo) {
      const login = String(corpo.login ?? '').trim().toLowerCase();
      const nome = String(corpo.nome ?? '').trim();
      if (nome.length > 120) throw new ErroDeNegocio('O nome aceita até 120 caracteres.');
      const criado = await criarUsuario(pool,
        { login, nome, perfil: corpo.perfil, senha: String(corpo.senha ?? '').slice(0, 200) });
      if (!criado) throw new ErroDeNegocio(`O login "${login}" já existe.`, 409);
      const [[{ id }]] = await pool.query('SELECT id FROM usuarios WHERE login = ?', [login]);
      return buscar(id);
    },

    async alterar(id, corpo, quemPede) {
      const nome = String(corpo.nome ?? '').trim();
      if (!nome || nome.length > 120) throw new ErroDeNegocio('Informe um nome de até 120 caracteres.');
      if (!PERFIS.includes(corpo.perfil)) throw new ErroDeNegocio(`Perfil deve ser: ${PERFIS.join(', ')}.`);
      if (typeof corpo.ativo !== 'boolean') throw new ErroDeNegocio('Informe se a conta está ativa.');

      return transacao(pool, async (conexao) => {
        const atual = await buscar(id, conexao);
        // Assim sempre sobra pelo menos um administrador ativo.
        if (id === quemPede.id && (corpo.perfil !== atual.perfil || !corpo.ativo)) {
          throw new ErroDeNegocio('Você não pode desativar nem mudar o perfil da própria conta.', 409);
        }
        await conexao.query('UPDATE usuarios SET nome = ?, perfil = ?, ativo = ? WHERE id = ?',
          [nome, corpo.perfil, corpo.ativo, id]);
        if (!corpo.ativo) await encerrarSessoes(conexao, id);
        return buscar(id, conexao);
      });
    },

    /** Troca a senha e derruba as sessões abertas com a senha antiga. */
    async trocarSenha(id, senha) {
      if (typeof senha !== 'string' || senha.length < 8 || senha.length > 200) {
        throw new ErroDeNegocio('A senha precisa ter de 8 a 200 caracteres.');
      }
      const hash = await gerarHash(senha);
      return transacao(pool, async (conexao) => {
        const usuario = await buscar(id, conexao);
        await conexao.query('UPDATE usuarios SET senha_hash = ? WHERE id = ?', [hash, id]);
        await encerrarSessoes(conexao, id);
        return usuario;
      });
    },
  };
}
