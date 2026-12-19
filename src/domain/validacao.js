import { CORES, DISCRIMINADORES } from './manchester.js';

export class ErroDeNegocio extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

export function cpfValido(cpf) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  return [9, 10].every((tamanho) => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    return ((soma * 10) % 11) % 10 === Number(cpf[tamanho]);
  });
}

export function idadeEm(dataNascimento, hoje) {
  const anos = Number(hoje.slice(0, 4)) - Number(dataNascimento.slice(0, 4));
  return hoje.slice(5) < dataNascimento.slice(5) ? anos - 1 : anos;
}

function texto(valor, campo, { min = 0, max }) {
  const limpo = typeof valor === 'string' ? valor.trim() : '';
  if (limpo.length < min) throw new ErroDeNegocio(`Preencha o campo "${campo}".`);
  if (limpo.length > max) throw new ErroDeNegocio(`"${campo}" aceita até ${max} caracteres.`);
  return limpo;
}

function numero(valor, campo, min, max, { inteiro = true } = {}) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < min || n > max || (inteiro && !Number.isInteger(n))) {
    throw new ErroDeNegocio(`"${campo}" deve estar entre ${min} e ${max}.`);
  }
  return n;
}

export function validarCadastro(corpo, hoje) {
  const nome = texto(corpo.nome, 'nome', { min: 3, max: 120 });
  const queixa = texto(corpo.queixa, 'queixa', { min: 3, max: 500 });

  const dataNascimento = String(corpo.dataNascimento ?? '');
  const data = new Date(`${dataNascimento}T00:00:00Z`);
  const dataExiste = /^\d{4}-\d{2}-\d{2}$/.test(dataNascimento)
    && !Number.isNaN(data.getTime())
    && data.toISOString().startsWith(dataNascimento);
  if (!dataExiste || dataNascimento > hoje || idadeEm(dataNascimento, hoje) > 130) {
    throw new ErroDeNegocio('Data de nascimento inválida.');
  }

  if (!['F', 'M', 'O'].includes(corpo.sexo)) throw new ErroDeNegocio('Selecione o sexo.');

  const cpf = String(corpo.cpf ?? '').replace(/\D/g, '') || null;
  if (cpf && !cpfValido(cpf)) throw new ErroDeNegocio('CPF inválido.');

  // Idosos (60+) têm prioridade legal; os demais casos são marcados na recepção.
  const preferencial = corpo.prioridadeLegal === true || idadeEm(dataNascimento, hoje) >= 60;

  return { nome, queixa, dataNascimento, sexo: corpo.sexo, cpf, preferencial };
}

export function validarSinais(corpo) {
  const discriminadores = corpo.discriminadores ?? [];
  if (!Array.isArray(discriminadores) || !discriminadores.every((d) => Object.hasOwn(DISCRIMINADORES, d))) {
    throw new ErroDeNegocio('Discriminador desconhecido.');
  }
  return {
    discriminadores,
    temperatura: numero(corpo.temperatura, 'temperatura', 30, 45, { inteiro: false }),
    saturacao: numero(corpo.saturacao, 'saturação', 40, 100),
    frequenciaCardiaca: numero(corpo.frequenciaCardiaca, 'frequência cardíaca', 20, 250),
    dor: numero(corpo.dor, 'dor', 0, 10),
  };
}

/**
 * Para a sugestão enquanto a pessoa digita: um campo inválido gera aviso,
 * mas não impede que os outros sinais sejam considerados.
 */
export function lerSinaisParcial(corpo) {
  const sinais = validarSinais({ discriminadores: corpo.discriminadores });
  const avisos = [];
  for (const campo of ['temperatura', 'saturacao', 'frequenciaCardiaca', 'dor']) {
    try {
      sinais[campo] = validarSinais({ [campo]: corpo[campo] })[campo];
    } catch (erro) {
      avisos.push(erro.message);
    }
  }
  const vazio = !sinais.discriminadores.length
    && [sinais.temperatura, sinais.saturacao, sinais.frequenciaCardiaca, sinais.dor]
      .every((v) => v === null);
  return { sinais, avisos, vazio };
}

export function validarCor(cor) {
  if (!Object.hasOwn(CORES, cor)) throw new ErroDeNegocio('Selecione a cor da classificação.');
  return cor;
}

export function validarLocal(local) {
  return texto(local, 'local', { min: 2, max: 40 });
}

export function validarObservacao(valor) {
  return texto(valor ?? '', 'observação', { max: 500 }) || null;
}
