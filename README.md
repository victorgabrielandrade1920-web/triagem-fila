# TriaFila — triagem e fila de atendimento

Sistema web para organizar o fluxo de pacientes em um pronto atendimento: cadastro na
recepção, classificação de risco por cores, chamada de senhas em um painel em tempo real
e histórico do dia.

> Projeto de estudo e portfólio. A classificação é uma **simplificação inspirada no
> Protocolo de Manchester** e não deve ser usada em atendimento real.

## Demonstração

**<https://triagem-fila.onrender.com>** (login `admin`, senha `demo-triafila`)

Está em um plano grátis: depois de um tempo sem uso, o primeiro acesso demora cerca de um
minuto. Não digite dados reais.

## Telas do sistema

Os pacientes abaixo são fictícios.

### Triagem com sugestão automática de cor

![Tela de triagem com os sinais vitais preenchidos e a cor amarela sugerida](docs/triagem.png)

### Fila: quem está sendo chamado, quem falta e quem já foi

![Tela da fila em três colunas, com pacientes identificados por cor](docs/fila.png)

### Painel da sala de espera

![Painel mostrando a senha P002 chamada para a Triagem 1 e as últimas chamadas](docs/painel.png)

### Histórico do dia

![Histórico com o total por cor e a tabela de atendimentos](docs/historico.png)

## Tecnologias

- **Back-end:** Node.js, Express 5, API REST
- **Banco:** MySQL 8 (modelo relacional, transações, índices)
- **Tempo real:** Server-Sent Events (SSE)
- **Front-end:** HTML, CSS e JavaScript (ES Modules), sem etapa de build
- **Testes:** `node:test`, com testes de integração contra um MySQL real

## Telas

| Endereço | Quem usa | O que faz |
|---|---|---|
| `/` | Recepção | Cadastro rápido e geração de senha |
| `/triagem.html` | Enfermagem | Chama, classifica e reavalia pacientes |
| `/consultorio.html` | Médico | Chama por prioridade, inicia e finaliza |
| `/fila.html` | Equipe | Quem está sendo chamado, quem falta e quem já foi |
| `/painel.html` | TV da sala de espera | Senha chamada, com aviso sonoro e voz |
| `/historico.html` | Gestão | Atendimentos do dia e espera média por cor |
| `/relatorios.html` | Gestão | Totais por período, por cor e por dia, com planilha CSV |
| `/usuarios.html` | Administrador | Cria, edita e desativa contas e troca senhas |

## Perfis de acesso

| Perfil | Pode |
|---|---|
| Recepção | Cadastrar pacientes |
| Enfermagem | Chamar para triagem, classificar, ver histórico e relatórios |
| Médico | Chamar para consulta, atender, ver histórico e relatórios |
| Administrador | Tudo |

As permissões são conferidas no servidor. O painel é público para funcionar na TV.

`npm run db:seed` cria as contas `recepcao`, `enfermagem`, `medico` e `admin`, todas com a
senha `demo-triafila`. Como essa senha é pública, use-as só no seu computador. Para criar
uma conta própria, entre como administrador e abra **Usuários**, ou use o terminal:

```powershell
npm run usuario:criar -- maria MEDICO "Maria Silva"
```

## Regras de negócio

| Cor | Classificação | Tempo-alvo |
|---|---|---|
| Vermelho | Emergência | imediato |
| Laranja | Muito urgente | 10 min |
| Amarelo | Urgente | 60 min |
| Verde | Pouco urgente | 120 min |
| Azul | Não urgente | 240 min |

- A fila segue: **cor**, depois **prioridade legal**, depois **ordem de chegada**.
- O sistema sugere a cor pelos sinais vitais e sinais observados. Classificar como menos
  grave que a sugestão exige justificativa.
- A reavaliação reposiciona o paciente, e cada classificação fica registrada.
- Quem passa do tempo-alvo é destacado na tela do consultório.
- Cada atendimento segue uma sequência fixa de etapas; ações fora de ordem são recusadas.

```
AGUARDANDO_TRIAGEM → EM_TRIAGEM → AGUARDANDO_ATENDIMENTO → CHAMADO → EM_ATENDIMENTO → FINALIZADO
                          └──────────────→ NAO_COMPARECEU ←──────┘
```

## Decisões técnicas

- **Concorrência:** duas salas clicando em "Chamar próximo" ao mesmo tempo nunca recebem o
  mesmo paciente. A chamada usa uma transação com `SELECT ... FOR UPDATE SKIP LOCKED`.
- **Senhas sem repetição:** contador diário incrementado de forma atômica no banco.
- **Privacidade (LGPD):** o painel público mostra apenas o primeiro nome e as iniciais.
- **Autenticação sem biblioteca externa:** senhas com `scrypt` e sal, sessões de 8 horas no
  banco (só o hash do token), cookie `HttpOnly` e `SameSite=Strict`, bloqueio após 5 senhas
  erradas e registro de quem fez cada ação.
- **SSE em vez de WebSocket:** a comunicação em tempo real é só do servidor para as telas,
  e o navegador reconecta sozinho.

## Como rodar

Requisitos: Node.js 22.9 ou superior e MySQL 8.

```powershell
npm install
Copy-Item .env.example .env   # edite e coloque a senha do seu MySQL
npm run db:setup              # cria o banco e as tabelas
npm run db:seed               # contas de demonstração e pacientes fictícios
npm start
```

Acesse <http://localhost:3000>. No painel, clique em **Ativar som**.

## Atualizando uma instalação antiga

Depois de baixar uma versão nova, rode `npm run db:setup` antes de iniciar. Ele atualiza o
banco sem apagar os dados.

## Cópia de segurança

```powershell
npm run db:backup                                           # grava em backups/
npm run db:restaurar -- backups/ARQUIVO.json.gz             # só em banco vazio
npm run db:restaurar -- backups/ARQUIVO.json.gz --substituir  # apaga e restaura
```

Pare o servidor antes de restaurar. O arquivo tem dados de pacientes e não é criptografado:
guarde em local protegido, fora do computador do banco.

## Banco separado do servidor

- **Banco em outra máquina ou serviço:** no `.env`, preencha `DB_HOST`, `DB_PORT`, `DB_USER`,
  `DB_PASSWORD` e `DB_NAME`, e use `DB_SSL=1` para criptografar a conexão (`DB_SSL_CA` se o
  serviço fornecer um certificado próprio).
- **Com Docker Compose:** defina `DB_PASSWORD` no `.env` e rode `docker compose up -d --build`.
  Sobem três contêineres: o banco (dados num volume), o sistema e um que faz uma cópia por dia
  em `backups/`. É um ponto de partida: para uso real faltam HTTPS, um usuário de banco com
  menos permissões, envio das cópias para outro lugar e limpeza das antigas.

## Demonstração online

O `Dockerfile` e o `render.yaml` publicam uma demonstração no plano grátis do Render, com o
MySQL no mesmo contêiner (`demo/iniciar.js`). É uma escolha só para demonstração: os dados
são fictícios e voltam ao início quando o serviço reinicia. Em produção o banco ficaria
separado, com senha própria e cópias de segurança.

## Testes

```powershell
npm test
```

Os testes de integração **apagam e recriam** o banco `<DB_NAME>_test` (por padrão,
`triagem_test`), sem tocar no banco principal.

## Estrutura

```
sql/schema.sql        modelo relacional
src/domain/           regras de classificação e validação
src/atendimentos.js   casos de uso e consultas
src/app.js            rotas HTTP e eventos em tempo real
public/               telas
test/                 testes unitários e de integração
```

## Limitações e próximos passos

- Sem HTTPS próprio: por padrão o servidor só aceita acessos do próprio computador.
- Consulta da auditoria na tela (as alterações de contas ainda não são registradas).
- Gráficos nos relatórios.
- HTTPS e usuário de banco com permissões reduzidas no Docker Compose.
