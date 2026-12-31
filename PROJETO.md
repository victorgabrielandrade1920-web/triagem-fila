# TriaFila: o projeto explicado

## O que é

Um sistema web que organiza a fila de um pronto atendimento, da chegada do paciente até o
fim da consulta.

**Ver funcionando:** <https://triagem-fila.onrender.com> (login `admin`, senha `demo-triafila`).
O primeiro acesso pode demorar cerca de um minuto. Não digite dados reais.

> É um projeto de estudo e portfólio. Não deve ser usado em atendimento real.

## Qual problema resolve

Em um pronto atendimento, quem chega primeiro nem sempre pode esperar menos. Uma pessoa com
dor no peito precisa passar na frente de alguém com uma queixa leve. O sistema dá uma cor de
risco a cada paciente e monta a fila por urgência.

**Triagem** é a avaliação rápida que define a urgência. **Consulta** é o atendimento do médico,
que examina e trata.

## Como funciona

1. **Recepção:** cadastra o paciente e gera uma senha.
2. **Enfermagem:** chama para a triagem, registra sinais vitais e escolhe a cor.
3. **Painel:** a TV da sala de espera mostra e fala a senha chamada.
4. **Médico:** chama o próximo por prioridade, atende e finaliza.
5. **Histórico:** mostra os atendimentos do dia e a espera média por cor.
6. **Relatórios:** somam um período escolhido e exportam uma planilha.
7. **Usuários:** o administrador cria, edita e desativa as contas.

## Cores de risco

| Cor | Significado | Tempo-alvo |
|---|---|---|
| Vermelho | Emergência | imediato |
| Laranja | Muito urgente | 10 min |
| Amarelo | Urgente | 60 min |
| Verde | Pouco urgente | 120 min |
| Azul | Não urgente | 240 min |

A classificação é uma versão simplificada, inspirada no Protocolo de Manchester.

O sistema **sugere** a cor, mas quem decide é o profissional. Para escolher uma cor menos
grave que a sugerida, é preciso escrever o motivo.

A ordem da fila é: cor, depois prioridade legal (idosos, por exemplo) e depois ordem de chegada.

## Tecnologias usadas

| Parte | Tecnologia | Para quê |
|---|---|---|
| Telas | HTML, CSS e JavaScript | O que a pessoa vê e clica |
| Servidor | Node.js e Express | Regras do sistema |
| Banco de dados | MySQL | Guarda pacientes, filas e histórico |
| Tempo real | Server-Sent Events | Atualiza as telas sem recarregar |
| Testes | `node:test` | Conferem as regras automaticamente |
| Publicação | Docker e Render | Demonstração online |

## Destaques

- **Duas salas não chamam o mesmo paciente**, mesmo clicando ao mesmo tempo.
- **Login com perfis:** recepção, enfermagem, médico e administrador.
- **Senhas protegidas:** o banco não guarda a senha em texto.
- **Privacidade:** o painel mostra só o primeiro nome e as iniciais.
- **Registro de ações:** fica salvo quem fez cada ação nos atendimentos.
- **Cópia de segurança:** um comando salva os dados e outro restaura.
- **Banco separado:** pode ficar em outra máquina, com conexão criptografada.

## O que ainda falta

- Mostrar na tela o registro de ações.
- Gráficos nos relatórios.
- Para um uso real: HTTPS, mais cuidados de segurança no banco e revisão por profissionais de saúde.

Para instalar e rodar no computador, veja o [README.md](README.md).
