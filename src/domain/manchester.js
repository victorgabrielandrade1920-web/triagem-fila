// Classificação de risco por cores, inspirada no Protocolo de Manchester.
// É uma simplificação didática: o protocolo oficial usa dezenas de fluxogramas
// e é licenciado. Não usar em atendimento real.

export const CORES = {
  VERMELHO: { prioridade: 1, rotulo: 'Emergência', tempoAlvoMin: 0 },
  LARANJA: { prioridade: 2, rotulo: 'Muito urgente', tempoAlvoMin: 10 },
  AMARELO: { prioridade: 3, rotulo: 'Urgente', tempoAlvoMin: 60 },
  VERDE: { prioridade: 4, rotulo: 'Pouco urgente', tempoAlvoMin: 120 },
  AZUL: { prioridade: 5, rotulo: 'Não urgente', tempoAlvoMin: 240 },
};

export const DISCRIMINADORES = {
  VIA_AEREA_COMPROMETIDA: { texto: 'Via aérea comprometida', cor: 'VERMELHO' },
  RESPIRACAO_INADEQUADA: { texto: 'Respiração ausente ou inadequada', cor: 'VERMELHO' },
  CHOQUE: { texto: 'Sinais de choque', cor: 'VERMELHO' },
  CONVULSAO: { texto: 'Convulsionando', cor: 'VERMELHO' },
  DOR_PRECORDIAL: { texto: 'Dor no peito (suspeita cardíaca)', cor: 'LARANJA' },
  ALTERACAO_CONSCIENCIA: { texto: 'Alteração do nível de consciência', cor: 'LARANJA' },
  HEMORRAGIA_MAIOR: { texto: 'Sangramento intenso', cor: 'LARANJA' },
  HEMORRAGIA_MENOR: { texto: 'Sangramento leve persistente', cor: 'AMARELO' },
  VOMITO_PERSISTENTE: { texto: 'Vômitos persistentes', cor: 'AMARELO' },
  PROBLEMA_RECENTE: { texto: 'Queixa leve e recente', cor: 'VERDE' },
};

function corPelosSinais({ temperatura, saturacao, frequenciaCardiaca, dor }) {
  const cores = [];

  if (saturacao != null) {
    if (saturacao < 85) cores.push('VERMELHO');
    else if (saturacao < 92) cores.push('LARANJA');
    else if (saturacao < 95) cores.push('AMARELO');
  }
  if (temperatura != null) {
    if (temperatura >= 41 || temperatura < 35) cores.push('LARANJA');
    else if (temperatura >= 38.5) cores.push('AMARELO');
    else if (temperatura >= 37.5) cores.push('VERDE');
  }
  if (frequenciaCardiaca != null) {
    if (frequenciaCardiaca < 40 || frequenciaCardiaca > 140) cores.push('LARANJA');
    else if (frequenciaCardiaca < 50 || frequenciaCardiaca > 120) cores.push('AMARELO');
  }
  if (dor != null) {
    if (dor >= 8) cores.push('LARANJA');
    else if (dor >= 5) cores.push('AMARELO');
    else if (dor >= 1) cores.push('VERDE');
  }
  return cores;
}

/** Retorna a cor mais grave indicada pelos sinais vitais e discriminadores. */
export function sugerirCor({ discriminadores = [], ...sinais } = {}) {
  const candidatas = [
    ...discriminadores.map((codigo) => DISCRIMINADORES[codigo]?.cor).filter(Boolean),
    ...corPelosSinais(sinais),
  ];
  return candidatas.reduce(
    (maisGrave, cor) => (CORES[cor].prioridade < CORES[maisGrave].prioridade ? cor : maisGrave),
    'AZUL',
  );
}

/** Minutos que passaram além do tempo-alvo da cor (0 se ainda está no prazo). */
export function minutosDeAtraso(cor, triadoEm, agora = new Date()) {
  const espera = Math.floor((agora - triadoEm) / 60_000);
  return Math.max(0, espera - CORES[cor].tempoAlvoMin);
}
