import assert from 'node:assert/strict';
import test from 'node:test';
import { nomeDoPainel } from '../src/atendimentos.js';
import { minutosDeAtraso, sugerirCor } from '../src/domain/manchester.js';
import { cpfValido, idadeEm, validarCadastro, validarSinais } from '../src/domain/validacao.js';

test('sugere a cor mais grave entre sinais e discriminadores', () => {
  assert.equal(sugerirCor({}), 'AZUL');
  assert.equal(sugerirCor({ dor: 3 }), 'VERDE');
  assert.equal(sugerirCor({ temperatura: 39 }), 'AMARELO');
  assert.equal(sugerirCor({ saturacao: 90, dor: 2 }), 'LARANJA');
  assert.equal(sugerirCor({ discriminadores: ['CONVULSAO'], dor: 1 }), 'VERMELHO');
});

test('calcula o atraso em relação ao tempo-alvo', () => {
  const agora = new Date('2026-01-01T12:00:00Z');
  const ha30min = new Date('2026-01-01T11:30:00Z');
  assert.equal(minutosDeAtraso('LARANJA', ha30min, agora), 20);
  assert.equal(minutosDeAtraso('AMARELO', ha30min, agora), 0);
});

test('valida CPF pelos dígitos verificadores', () => {
  assert.ok(cpfValido('52998224725'));
  assert.ok(!cpfValido('52998224724'));
  assert.ok(!cpfValido('11111111111'));
});

test('calcula idade considerando o aniversário', () => {
  assert.equal(idadeEm('1966-12-19', '2026-12-18'), 59);
  assert.equal(idadeEm('1966-12-18', '2026-12-18'), 60);
});

test('marca idosos como preferenciais e rejeita datas impossíveis', () => {
  const base = { nome: 'Maria Silva', queixa: 'Tontura', sexo: 'F' };
  const hoje = '2026-12-18';
  assert.equal(validarCadastro({ ...base, dataNascimento: '1950-01-01' }, hoje).preferencial, true);
  assert.equal(validarCadastro({ ...base, dataNascimento: '2000-01-01' }, hoje).preferencial, false);
  for (const dataNascimento of ['2001-02-30', '2027-01-01', '1800-01-01', 'ontem']) {
    assert.throws(() => validarCadastro({ ...base, dataNascimento }, hoje), /nascimento/);
  }
});

test('rejeita sinais vitais fora da faixa', () => {
  assert.throws(() => validarSinais({ saturacao: 150 }), /saturação/);
  assert.throws(() => validarSinais({ discriminadores: ['toString'] }), /Discriminador/);
  assert.equal(validarSinais({ temperatura: '' }).temperatura, null);
});

test('abrevia o sobrenome no painel público', () => {
  assert.equal(nomeDoPainel('João Pedro da Silva'), 'João P. S.');
});
