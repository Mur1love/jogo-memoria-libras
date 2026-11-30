# Design — Modos Duelo e Equipes

**Fonte:** GitHub issue [#4 — feat(modos): modo Duelo 1x1 e modo Equipes (projetor)](https://github.com/Mur1love/jogo-memoria-libras/issues/4).

## Intenção

Permitir que uma turma jogue no mesmo computador/projetor, acompanhando de forma clara quem está na vez e o placar, sem o jogo escolher, destacar ou nomear qualquer estudante. Participantes começam com rótulos genéricos ("Jogador 1", "Equipe 1") e os nomes são editáveis. A partida permanece local e mantém a experiência acessível e silenciosa do Treino.

## Estado atual

O aplicativo abre diretamente uma partida individual. `js/core/game.js` já controla pares, tentativas e conclusão; `js/main.js` orquestra o tabuleiro e a HUD; `js/ui/screens.js` contém HUD e modal de conclusão; `js/core/store.js` persiste configurações em `dvc.v1.settings`. Ainda não há seleção de modo, configuração de participantes, estado de turnos nem tela geral de Configurações.

## Experiência proposta

1. Ao abrir, a pessoa escolhe **Treino**, **Duelo** ou **Equipes**. Treino mantém o comportamento atual, sem placar competitivo nem regra de sinalização.
2. **Duelo** abre uma configuração para dois jogadores, com nomes editáveis e ícone composto por forma geométrica e cor. Ao iniciar, a HUD mantém visíveis o indicador de “Sua vez” e o placar por pares encontrados.
3. **Equipes** abre uma configuração para 2–6 equipes, com nome e ícone (forma + cor) por equipe. A regra de sinalização começa ligada e pode ser desligada ali. Quando ligada, a equipe precisa pressionar **“Sinalizamos ✔”** antes de cada virada; sem essa confirmação, a carta não vira. O indicador de equipe e o placar permanecem visíveis.
4. Em Duelo e Equipes, acertar soma um ponto (um par) e mantém a vez; não combinar passa a vez para o próximo participante/equipe. Em Equipes, a próxima equipe segue a ordem circular configurada.
5. A ação Dica continua disponível: ilimitada no Treino e limitada a três usos por partida nos modos competitivos, conforme PRD 7.3.
6. Ao encontrar todos os pares, o resultado competitivo mostra placares e declara vencedor ou empate explicitamente, sem linguagem punitiva. O Treino continua usando sua conclusão atual.
7. O modo projetor pode ser ativado nas Configurações e diretamente na configuração de Equipes. A configuração persiste em `dvc.v1.settings` e se aplica sem recarregar. No jogo, amplia a interface em pelo menos 1,25× e reduz elementos secundários, sem ocultar tabuleiro, placar, indicação de turno, botão de sinalização ativo ou navegação essencial. Como alvo verificável em viewport 1920×1080: turno, placar e texto do botão de sinalização com pelo menos 32px; texto principal das cartas com pelo menos 24px; controles essenciais com pelo menos 56×56px. A validação física a 6 m continua necessária no ambiente de projeção real.

## Objetivos

- Oferecer Treino, Duelo e Equipes a partir de uma seleção de modo.
- Implementar configuração e alternância de turno local para dois jogadores ou 2–6 equipes.
- Exibir sempre o turno atual e os pontos competitivos durante a partida.
- Aplicar o mesmo resultado de turno (acerto mantém, erro avança) nos dois modos competitivos.
- Bloquear cada virada em Equipes enquanto a regra estiver ligada e ainda não houver confirmação para aquela virada.
- Permitir desligar a regra de sinalização em Equipes.
- Exibir vitória ou empate ao final, com pontuação por participante/equipe.
- Manter Dica ilimitada no Treino e limitar Duelo/Equipes a três dicas por partida (PRD 7.3).
- Disponibilizar modo projetor acessível por Configurações e pela configuração de Equipes; em viewport 1920×1080, aplicar os mínimos de 32px para turno/placar/sinalização, 24px para texto principal das cartas e 56×56px para controles essenciais.
- Preservar uso por teclado, alvos de toque de pelo menos 44×44 px, foco visível e feedback não punitivo.
- Manter todo o estado local; não adicionar contas, servidor ou tráfego de rede.

## Limites

- Não implementar o cronômetro da issue #2 nesta etapa. A identificação do modo deve permitir que uma implementação posterior habilite o cronômetro somente em Duelo/Equipes, sem alterar o Treino.
- Não implementar Desafio por código, Modo Produção, multiplayer entre dispositivos, contas ou servidor.
- Não reconstruir todas as opções previstas em RF-40; adicionar apenas a configuração de modo projetor necessária para esta issue.
- Preservar a persistência já feita por `DVC_GAME` de conceitos descobertos e estrelas também nas partidas competitivas. Não persistir nomes, placares competitivos ou vencedor.
- Preservar Dica ilimitada no Treino; apenas aplicar o limite de três usos por partida nos modos competitivos.

## Decisões de implementação

- Manter a arquitetura existente de HTML/CSS/JavaScript ES2020 clássico, sem bundler e sem dependências novas; a aplicação continua executável por `file://`.
- Separar o estado competitivo (participantes, pontuação, turno e confirmação de sinal) da máquina de pares existente; a camada de interface coordena as duas.
- Manter participantes e placares competitivos em memória durante a partida. Preservar a persistência existente de conceitos descobertos e estrelas. Persistir a preferência de modo projetor na chave de configurações atual; não persistir nomes nem placares competitivos.
- Usar nomes genéricos como valores iniciais; nunca preencher, escolher ou destacar automaticamente uma pessoa da turma.
- Criar uma tela mínima de Configurações para o modo projetor, porque a tela geral ainda não existe; expor o mesmo controle também na configuração de Equipes.
- Em modo projetor, manter sempre disponíveis todas as informações e ações necessárias para jogar; ocultar apenas conteúdo decorativo ou auxiliar.
- Usar identificadores de modo explícitos (`treino`, `duelo`, `equipes`) no fluxo da partida. Não adicionar temporizador nesta entrega.

## Acessibilidade, privacidade e linguagem

- Todos os fluxos de seleção/configuração e todos os controles de jogo devem operar por teclado; manter navegação existente pelas cartas e foco visível.
- Dica é ilimitada no Treino e limitada a três usos por partida em Duelo/Equipes, sem penalidade (PRD 7.3).
- A identidade visual de cada participante combina sempre uma forma e uma cor; nenhuma distinção depende apenas da cor.
- O indicador de turno e as mudanças de placar são perceptíveis visualmente e por tecnologias assistivas, sem anúncios excessivos.
- Usar texto inserido como texto, não como HTML, para nomes editáveis.
- Nenhum áudio ou dado enviado para fora do computador. Empate é um resultado explícito; não usar “Errado”, “Perdeu” ou “Falhou”.

## Critérios de aceite cobertos

- O menu oferece Treino, Duelo e Equipes.
- Duelo permite configurar dois participantes; acertar mantém a vez, errar passa a vez; a conclusão mostra placar e vencedor/empate.
- Equipes aceita 2–6 equipes e regra de sinal ligada por padrão; o bloqueio de virada só é removido ao pressionar “Sinalizamos ✔”, e pode ser desligado.
- A ordem circular das equipes e o indicador de vez estão corretos após acerto e erro.
- Configuração de projetor está disponível nas Configurações e na configuração de Equipes, persiste e amplia a interface em pelo menos 1,25×; em 1920×1080 atende aos mínimos de tipografia e controles definidos acima.
- Duelo e Equipes podem ser concluídos somente com teclado; nenhum estado ou dado é enviado pela rede.
