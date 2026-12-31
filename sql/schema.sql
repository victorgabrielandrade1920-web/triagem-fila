-- Datas e horas (DATETIME) são gravadas em UTC.
-- A coluna "dia" guarda a data local do atendimento (senhas e histórico).

CREATE TABLE IF NOT EXISTS pacientes (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome            VARCHAR(120) NOT NULL,
  data_nascimento DATE         NOT NULL,
  sexo            ENUM('F','M','O') NOT NULL,
  cpf             CHAR(11)     NULL,
  criado_em       DATETIME     NOT NULL,
  UNIQUE KEY uk_pacientes_cpf (cpf)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS atendimentos (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  paciente_id    INT UNSIGNED NOT NULL,
  dia            DATE         NOT NULL,
  senha          VARCHAR(8)   NOT NULL,
  preferencial   BOOLEAN      NOT NULL DEFAULT FALSE,
  queixa         VARCHAR(500) NOT NULL,
  status         ENUM('AGUARDANDO_TRIAGEM','EM_TRIAGEM','AGUARDANDO_ATENDIMENTO',
                      'CHAMADO','EM_ATENDIMENTO','FINALIZADO','NAO_COMPARECEU') NOT NULL,
  cor            ENUM('VERMELHO','LARANJA','AMARELO','VERDE','AZUL') NULL,
  prioridade     TINYINT UNSIGNED NULL,          -- 1 (emergência) a 5 (não urgente)
  local_atual    VARCHAR(40)  NULL,
  desfecho       VARCHAR(500) NULL,
  chegada_em     DATETIME     NOT NULL,
  triado_em      DATETIME     NULL,
  chamado_em     DATETIME     NULL,
  inicio_em      DATETIME     NULL,
  fim_em         DATETIME     NULL,
  CONSTRAINT fk_atendimento_paciente FOREIGN KEY (paciente_id) REFERENCES pacientes (id),
  UNIQUE KEY uk_senha_dia (dia, senha),
  -- Os índices seguem a ordem de cada fila: assim o SELECT ... FOR UPDATE
  -- SKIP LOCKED bloqueia apenas o paciente escolhido.
  KEY idx_fila_triagem (status, preferencial DESC, chegada_em, id),
  KEY idx_fila_atendimento (status, prioridade, preferencial DESC, chegada_em, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Histórico de classificações (um paciente pode ser reavaliado).
CREATE TABLE IF NOT EXISTS triagens (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  atendimento_id      INT UNSIGNED NOT NULL,
  cor                 ENUM('VERMELHO','LARANJA','AMARELO','VERDE','AZUL') NOT NULL,
  cor_sugerida        ENUM('VERMELHO','LARANJA','AMARELO','VERDE','AZUL') NOT NULL,
  temperatura         DECIMAL(3,1)      NULL,
  saturacao           TINYINT UNSIGNED  NULL,
  frequencia_cardiaca SMALLINT UNSIGNED NULL,
  dor                 TINYINT UNSIGNED  NULL,
  discriminadores     JSON         NOT NULL,
  observacao          VARCHAR(500) NULL,
  criado_em           DATETIME     NOT NULL,
  CONSTRAINT fk_triagem_atendimento FOREIGN KEY (atendimento_id) REFERENCES atendimentos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Cada vez que uma senha aparece no painel.
CREATE TABLE IF NOT EXISTS chamadas (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  atendimento_id INT UNSIGNED NOT NULL,
  dia            DATE         NOT NULL,
  etapa          ENUM('TRIAGEM','CONSULTA') NOT NULL,
  local          VARCHAR(40)  NOT NULL,
  criado_em      DATETIME     NOT NULL,
  CONSTRAINT fk_chamada_atendimento FOREIGN KEY (atendimento_id) REFERENCES atendimentos (id),
  KEY idx_chamadas_dia (dia, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Contador diário de senhas (N = normal, P = preferencial).
CREATE TABLE IF NOT EXISTS sequencia_senhas (
  dia    DATE         NOT NULL,
  tipo   CHAR(1)      NOT NULL,
  ultimo INT UNSIGNED NOT NULL,
  PRIMARY KEY (dia, tipo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Contas da equipe. A senha é guardada como hash scrypt com sal.
CREATE TABLE IF NOT EXISTS usuarios (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login      VARCHAR(40)  NOT NULL,
  nome       VARCHAR(120) NOT NULL,
  perfil     ENUM('RECEPCAO','ENFERMAGEM','MEDICO','ADMIN') NOT NULL,
  senha_hash VARCHAR(200) NOT NULL,
  ativo      BOOLEAN      NOT NULL DEFAULT TRUE,
  criado_em  DATETIME     NOT NULL,
  UNIQUE KEY uk_usuarios_login (login)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Só o hash do token é gravado: quem ler o banco não consegue usar a sessão.
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash CHAR(64)     NOT NULL PRIMARY KEY,
  usuario_id INT UNSIGNED NOT NULL,
  expira_em  DATETIME     NOT NULL,
  CONSTRAINT fk_sessao_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Quem fez o quê.
CREATE TABLE IF NOT EXISTS auditoria (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id     INT UNSIGNED NOT NULL,
  atendimento_id INT UNSIGNED NOT NULL,
  acao           VARCHAR(40)  NOT NULL,
  criado_em      DATETIME     NOT NULL,
  CONSTRAINT fk_auditoria_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id),
  CONSTRAINT fk_auditoria_atendimento FOREIGN KEY (atendimento_id) REFERENCES atendimentos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
