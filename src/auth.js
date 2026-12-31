import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ErroDeNegocio } from './domain/validacao.js';

const derivar = promisify(scrypt);
export const PERFIS = ['RECEPCAO', 'ENFERMAGEM', 'MEDICO', 'ADMIN'];
const DURACAO_MS = 8 * 60 * 60 * 1000; // um turno
const MAX_FALHAS = 5;
const BLOQUEIO_MS = 15 * 60 * 1000;
const COOKIE = 'sessao';

export async function gerarHash(senha) {
  const sal = randomBytes(16);
  const hash = await derivar(senha, sal, 64);
  return `${sal.toString('hex')}:${hash.toString('hex')}`;
}

async function conferir(senha, armazenado) {
  const [sal, hash] = armazenado.split(':');
  const calculado = await derivar(senha, Buffer.from(sal, 'hex'), 64);
  return timingSafeEqual(calculado, Buffer.from(hash, 'hex'));
}

/** Cria a conta; não altera uma que já exista. Retorna true se criou. */
export async function criarUsuario(pool, { login, nome, perfil, senha }) {
  if (!/^[a-z0-9._-]{3,40}$/.test(login ?? '')) {
    throw new ErroDeNegocio('Login: 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.');
  }
  if (!PERFIS.includes(perfil)) throw new ErroDeNegocio(`Perfil deve ser: ${PERFIS.join(', ')}.`);
  if (!nome?.trim()) throw new ErroDeNegocio('Informe o nome.');
  if (!senha || senha.length < 8) throw new ErroDeNegocio('A senha precisa de pelo menos 8 caracteres.');
  const [resultado] = await pool.query(
    'INSERT IGNORE INTO usuarios (login, nome, perfil, senha_hash, criado_em) VALUES (?, ?, ?, ?, ?)',
    [login, nome.trim(), perfil, await gerarHash(senha), new Date()],
  );
  return resultado.affectedRows === 1;
}

const hashDoToken = (token) => createHash('sha256').update(token).digest('hex');

function tokenDoCookie(req) {
  const par = (req.headers.cookie ?? '').split(';')
    .map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  return par?.slice(COOKIE.length + 1);
}

export function criarAutenticacao(pool) {
  const falhas = new Map();
  // Usado quando o login não existe, para a resposta demorar o mesmo tempo.
  const hashFalso = gerarHash(randomBytes(16).toString('hex'));
  const opcoesCookie = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });

  return {
    async entrar(req, res) {
      const login = String(req.body?.login ?? '').trim().toLowerCase().slice(0, 40);
      const senha = String(req.body?.senha ?? '').slice(0, 200);
      const chave = `${req.ip} ${login}`;
      const agora = Date.now();

      let registro = falhas.get(chave);
      if (!registro || registro.ate <= agora) registro = { total: 0, ate: agora + BLOQUEIO_MS };
      if (registro.total >= MAX_FALHAS) {
        throw new ErroDeNegocio('Muitas tentativas. Aguarde alguns minutos.', 429);
      }
      // Conta antes de conferir, para tentativas simultâneas não passarem do limite.
      registro.total += 1;
      falhas.set(chave, registro);

      const [[usuario]] = await pool.query('SELECT * FROM usuarios WHERE login = ?', [login]);
      const senhaCorreta = await conferir(senha, usuario?.senha_hash ?? await hashFalso);
      if (!usuario || !senhaCorreta || !usuario.ativo) throw new ErroDeNegocio('Login ou senha incorretos.', 401);
      falhas.delete(chave);

      const token = randomBytes(32).toString('hex');
      await pool.query('DELETE FROM sessoes WHERE expira_em <= ?', [new Date()]);
      await pool.query('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)',
        [hashDoToken(token), usuario.id, new Date(agora + DURACAO_MS)]);
      res.cookie(COOKIE, token, { ...opcoesCookie(req), maxAge: DURACAO_MS });
      res.json({ login: usuario.login, nome: usuario.nome, perfil: usuario.perfil });
    },

    async sair(req, res) {
      const token = tokenDoCookie(req);
      if (token) await pool.query('DELETE FROM sessoes WHERE token_hash = ?', [hashDoToken(token)]);
      res.clearCookie(COOKIE, opcoesCookie(req));
      res.json({ ok: true });
    },

    /** Middleware: exige sessão válida e preenche req.usuario. */
    async exigirLogin(req, res, next) {
      const token = tokenDoCookie(req);
      const [[usuario]] = token ? await pool.query(
        `SELECT u.id, u.login, u.nome, u.perfil
           FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
          WHERE s.token_hash = ? AND s.expira_em > ? AND u.ativo`,
        [hashDoToken(token), new Date()],
      ) : [[]];
      if (!usuario) throw new ErroDeNegocio('Faça login para continuar.', 401);
      req.usuario = usuario;
      next();
    },
  };
}

/** Middleware: libera os perfis informados (ADMIN sempre pode). */
export const permitir = (...perfis) => (req, res, next) => {
  if (req.usuario.perfil !== 'ADMIN' && !perfis.includes(req.usuario.perfil)) {
    throw new ErroDeNegocio('Seu perfil não tem permissão para esta ação.', 403);
  }
  next();
};
