# Dicionário Vivo de Computação — Jogo da Memória em Libras

Projeto base desenvolvido conforme as especificações pedagógicas e de acessibilidade do PRD (`PRD_Dicionario_Vivo_Computacao.md`), com foco no Ensino Médio e no ensino inclusivo de conceitos de computação em Libras (Língua Brasileira de Sinais).

**🔗 Demo online:** https://mur1love.github.io/jogo-memoria-libras/

---

## 👥 Contribuindo

Colaboradores: **DaviidCarvallho** e **joaoppazzin1** têm acesso de escrita ao repositório.
Guia de contribuição: [`CONTRIBUTING.md`](CONTRIBUTING.md).

---

## 🗺️ Roadmap

Os objetivos de evolução do jogo estão registrados como issues abertas — cada uma com escopo, critérios de aceite e as referências ao PRD:

| Objetivo | Issue |
|---|---|
| 🗂️ Seletor temático de palavras/cartas (computação, objetos, cozinha, escola, trânsito) | [#1](https://github.com/Mur1love/jogo-memoria-libras/issues/1) |
| ⏱️ Desafio de tempo por rodada (anel regressivo, sem som) | [#2](https://github.com/Mur1love/jogo-memoria-libras/issues/2) |
| 🔍 Vídeo de Libras ampliado e centralizado ao clicar na carta | [#3](https://github.com/Mur1love/jogo-memoria-libras/issues/3) |
| 👥 Modos **Duelo 1x1** e **Equipes (projetor)** para jogar com a turma | [#4](https://github.com/Mur1love/jogo-memoria-libras/issues/4) |

Visão geral e dependências: [#5 — Roadmap](https://github.com/Mur1love/jogo-memoria-libras/issues/5).

---

## 🚀 Como Executar

O projeto foi construído em **HTML5, CSS3 e Vanilla JavaScript (ES2020)** puro, sem bundler, sem `npm install` e sem dependências externas de CDN.

1. **Execução Direta (Sem Servidor):**
   - Dê um duplo clique no arquivo `index.html` ou abra-o diretamente em qualquer navegador moderno (Chrome, Firefox, Edge, Safari).
2. **Execução com Servidor Estático (Opcional):**
   - Com Node.js instalado:
     ```bash
     npx serve .
     ```
   - Ou com Python:
     ```bash
     python3 -m http.server 8000
     ```
     E acesse `http://localhost:8000`.

---

## 📹 Como Adicionar os Vídeos dos Sinais em Libras

Os vídeos dos sinais devem ser inseridos na pasta `assets/videos/` no formato `.mp4` (mudos, gravados com bom contraste, rosto e mãos visíveis):

| Conceito | Nome do Arquivo Obrigatório |
|---|---|
| **ALGORITMO** | `assets/videos/algoritmo.mp4` |
| **PROGRAMA** | `assets/videos/programa.mp4` |
| **ARQUIVO** | `assets/videos/arquivo.mp4` |
| **SENHA** | `assets/videos/senha.mp4` |
| **INTERNET** | `assets/videos/internet.mp4` |
| **REDE** | `assets/videos/rede.mp4` |
| **COMPUTADOR** | `assets/videos/computador.mp4` |
| **BUG** | `assets/videos/bug.mp4` |

### 🛡️ Fallback Automático (Resiliência)
Se algum vídeo ainda não tiver sido colocado na pasta, o jogo **não quebra**: a carta exibe um placeholder com ícone de mãos, a palavra do conceito e o selo visual *"Vídeo pendente"*. O botão de replay só aparece quando há um vídeo carregável.

## 🗂️ Temas — 16 conceitos cada

Cada tema tem um **banco de 16 conceitos**; a partida sorteia 8 deles (6 no Nível 1) para variar o tabuleiro a cada vez. O tema escolhido fica salvo em `dvc.v1.settings`; é possível voltar aos temas, aos níveis ou ao menu durante o jogo.

**Computação (16):** ALGORITMO, PROGRAMA, ARQUIVO, SENHA, INTERNET, REDE, COMPUTADOR, BUG, DADOS, NUVEM, SITE, E-MAIL, VÍRUS, BACKUP, TECLADO, TELA — lista-alvo e reserva do PRD (seção 6.2).

**Escola (16):** CADEIRA, MESA, LIVRO, QUADRO, MOCHILA, CANETA, LÁPIS, BORRACHA, TESOURA, CADERNO, PAPEL, AULA, DIRETOR, RELÓGIO, PROFESSOR, BIBLIOTECA.

O dicionário e as cartas mostram somente conceitos do tema ativo. Descobertas/domínio são globais, enquanto estrelas e tentativas ficam separadas por tema e nível.

Os vídeos dos novos conceitos são destinos reservados em `assets/videos/` (ex.: `assets/videos/dados.mp4`) e o placeholder é usado até a mídia existir. As ilustrações SVG de todos os conceitos já estão em `assets/img/`.

**Validação pendente:** fonte e licença de cada sinal precisam ser confirmadas e cada sinal precisa ser revisado por uma pessoa fluente em Libras. Os campos estão marcados como `[VALIDAR]`/vazios em `js/data/conceitos.js`; nenhum sinal, vídeo ou atribuição foi inventado. Não publique vídeos sem essa confirmação e a licença correspondente.

---

## 🖼️ Menu inicial e vídeo do nome do jogo

O menu inicial é a capa do jogo: título, formas geométricas decorativas, os três modos em cartas e um **espaço reservado para o vídeo que traduz o nome do jogo em Libras**. Basta colocar o arquivo em:

```
assets/videos/nome-do-jogo.mp4
```

O vídeo toca em loop e mudo. Enquanto o arquivo não existir, o menu mostra o placeholder com as mãos, "MEMÓRIA EM LIBRAS" e o selo *"Vídeo pendente"* — o mesmo fallback usado nas cartas.

---

## 🎮 Mecânica de Jogo (Nível 1 — Conhecer)

1. O tabuleiro é gerado com 12 cartas (6 pares conceituais aleatórios).
2. Cada par é composto por:
   - **Carta de Sinal:** Vídeo em Libras ou placeholder com a palavra e o selo *"Vídeo pendente"*.
   - **Carta de Conceito:** Ilustração geométrica de alto contraste + palavra em português.
3. Ao virar duas cartas:
   - **Match (Acerto):** As cartas ganham destaque de holofote verde (`--ok`), permanecem abertas e a pontuação é atualizada.
   - **Quase (Não combinou):** Feedback amigável *"Quase! Tente de novo."*, tremor suave e desvirada automática após 2.5s (ou imediatamente ao tocar em qualquer outra carta).
4. **Dica:** O botão "Dica" ilumina um par ainda não descoberto por 2 segundos.
5. **Conclusão:** Tela de vitória com avaliação por estrelas (1 a 3 estrelas baseadas no número de tentativas).

---

## 🔁 Resumo dos sinais da partida

No menu de fim de partida (vitória, tempo esgotado ou resultado competitivo) há o botão **"Ver os sinais da partida"**: ele abre a **visualização grande** de vídeo já existente, mostrando **um sinal por vez** — na ordem em que os sinais apareceram na partida.

- **Seta para a direita (→)** mostra e toca o vídeo do **próximo** sinal; **seta para a esquerda (←)** volta ao anterior.
- Também funcionam os botões **◀ Anterior** / **Próximo ▶**, e o contador mostra a posição ("3 de 8").
- Os controles de **Replay** e **velocidade** (0,5×, 0,75×, 1×) continuam disponíveis em cada sinal.
- "Fechar" (ou Esc) devolve ao menu de fim de partida, no botão que abriu o resumo.
- Sem vídeo para um sinal, o modal mostra o placeholder — o jogo não quebra.

O resumo lista apenas os **sinais que foram vistos** naquela partida (os conceitos cujas cartas foram viradas), então começa de novo a cada partida.

---

## ♿ Acessibilidade e Controles de Teclado (WCAG 2.1 AA)

- **Zero Áudio (RA-01):** Nenhum som é emitido pelo jogo, garantindo igualdade de experiência e adequação a pessoas surdas.
- **Teclado:**
  - `Setas (←, →, ↑, ↓)`: Navegam entre as cartas na grade mantendo o foco visível (contorno >= 3px).
  - `Enter` ou `Espaço`: Vira a carta selecionada.
  - `R`: Repete o vídeo da carta em foco.
- **Feedback não punitivo (RA-15):** Mensagens encorajadoras sem termos como "Errado" ou "Perdeu".
- **Modo Redução de Movimento (RA-08):** Respeita automaticamente `prefers-reduced-motion` no sistema operacional.

---

## 🎯 Modos de Jogo e Projetor

Ao abrir o jogo, escolha um dos três fluxos:

- **Treino:** partida individual para praticar, sem placar competitivo e com até 2 dicas por partida (como em todos os modos).
- **Duelo:** configure dois jogadores com nomes editáveis; um acerto mantém a vez e um par que não combina passa a vez ao outro jogador.
- **Equipes:** configure de 2 a 6 equipes, com nome, forma e cor; acertos mantêm a vez e erros seguem a ordem circular das equipes.

Nos modos competitivos, **Dica** pode ser usada no máximo três vezes por partida. Em **Equipes**, a confirmação de sinalização é exigida por padrão: a equipe deve pressionar **Sinalizamos ✔** antes de cada virada; a regra pode ser desligada na configuração do modo.

O **Modo projetor** fica disponível em Configurações e na configuração de Equipes. Ele persiste localmente, aplica-se sem recarregar a página e amplia a apresentação para uso a distância, mantendo visíveis o tabuleiro, o turno, o placar, a sinalização ativa, os controles e a navegação por teclado. A identidade de cada participante combina forma geométrica e cor, sem depender apenas de cor.

## 🖥️ Tabuleiro que preenche a tela

A partida acontece **sem rolagem de página**: `js/core/layout.js` mede a área disponível e escolhe a grade que melhor a aproveita — sempre com divisão exata de linhas, sem buraco no fim, e com a maior carta possível.

- Nível 2 (16 cartas) em uma tela 1366×768 vira **8 colunas × 2 linhas** com cartas de ~155 px; o Nível 1 (12 cartas) vira **6 × 2** com cartas de ~210 px.
- Em telas estreitas a grade volta para menos colunas, mantendo a carta legível.
- O placar dos modos competitivos vira uma **fileira de etiquetas compactas** dentro do HUD (marcador, nome e pontos de cada equipe, com a vez destacada) — não são mais barras empilhadas acima das cartas.
- O aviso ("Par encontrado!", "Quase! Tente de novo.") aparece como um **aviso flutuante** na base da tela, sem empurrar o tabuleiro.

## ⏱️ Tempo por rodada (anel regressivo, sem som)

O cronômetro é opcional e fica **desligado por padrão**. Ele é escolhido com um **slider de 0 a 1min 30** (passos de 5 s), disponível na tela de escolha de nível e em **Configurações**, e vale para **todos os modos** (Treino, Duelo e Equipes).

- O tempo é o **prazo da partida inteira**: a contagem começa na primeira carta virada e não reinicia a cada par.
- O anel regressivo e os segundos restantes ficam visíveis no HUD desde o início da rodada.
- Quando o tempo acaba, a partida **termina**: a carta que estava aberta volta para baixo e aparece o resultado com os pares encontrados (no modo competitivo, o placar final).
- Sem som e sem piscar; com `prefers-reduced-motion` o anel é substituído por uma barra que esvazia.

## 🧪 Testes Automatizados

O projeto utiliza o executor nativo do Node.js (`node --test`), sem dependências:

```bash
node --test tests/*.test.js
```
