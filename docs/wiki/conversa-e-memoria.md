---
titulo: Conversa, Memória e Histórico de Sessões
epico: "2, 3"
status: completo
ultima_atualizacao: 2026-12-01
depende_de: [auth]
relacionado: [insights-e-resumos, ui-e-navegacao]
decisoes: [0005-resumo-deterministico-sem-ia]
tags: [chat, streaming, memoria, sintese, historico, crise, voz, pos-beta, embeddings, profundidade]
---

# Conversa, Memória e Histórico de Sessões (Epic 2 + Epic 3)

## O que faz

O núcleo do app: conversa com a IA (FR-2), memória persistente entre sessões (FR-3), síntese ao
final de cada sessão (FR-5) e histórico navegável (FR-4).

### Conversação (Epic 2 — completo)

Chat com streaming, adaptação de tom conforme estado emocional detectado (baixa autoestima →
reconfortante, ego inflado → reflexivo/provocador, neutro → equilibrado), gravação e transcrição de
voz (Web Speech API), edição da transcrição antes de enviar, fluxo de crise com resposta fixa a
sinais de risco severo, limite diário de mensagens, indicador de "pensando" e recuperação de erros
com retry manual. Dois redesigns visuais aplicados sobre essa base ("Aura", depois o modelo único
com medidor de profundidade).

### Medidor de profundidade (2026-12-01)

A profundidade (0–12 m; Superfície ≤3, Correntes ≤7, Fundo ≥8) **não** sobe mais +2 m por troca.
Cada mensagem do usuário passa por `analyzeOpenness` (`lib/chat/openness.ts`), uma heurística local
de frases em português, e `nextDepth(depth, delta)` aplica a variação:

- 8 categorias de abertura: sentimento em primeira pessoa, vulnerabilidade/medo, desejo/anseio,
  insight, ambivalência, culpa/arrependimento, raízes (infância/família) e corpo. Cada categoria
  distinta vale +1 m (variedade pesa mais que repetição); mensagem ≥200 caracteres ganha +1 m
  **só se já tiver algum sinal**; teto de +3 m por mensagem.
- Mensagem sem sinais: 0 m. Só linguagem de distância ("tudo bem", "sei lá", "tanto faz"), sem
  nenhum sinal: recua 1 m. O medidor nunca sai de [0, 12].
- Texto normalizado (minúsculas, sem acentos). Frase negada por "não/nem/nunca/jamais" até uma
  palavra antes é descartada ("não tenho medo"); pontuação isola a negação. "sinto que…" fica de
  fora de propósito (costuma ser opinião). Termos soltos ("culpa", "minha mãe") não contam.
- Resposta do fluxo de crise continua sem mexer no medidor.
- Roda no cliente (`ChatWindow`), sobre o texto que o usuário acabou de enviar; nada é enviado a
  terceiros e o valor final segue sendo gravado em `session_syntheses.depth` por `endSession`.

**Layout mobile e cor da aura (2026-12-01):**

- No mobile (< 960 px) o `shell` do chat tem a altura exata da tela (`--app-height`) e não rola;
  só a área de mensagens (`.history`) rola. Assim o cabeçalho com a aura e a barra de profundidade
  fica fixo no topo e o composer fica sempre visível acima da navegação. Não usar `position:
  sticky` no cabeçalho: `html, body { overflow-x: hidden }` torna o `body` um contêiner de rolagem
  que nunca rola, e o sticky não pega. Com a síntese na tela (cartão alto fora da área rolável) o
  conjunto conversa + síntese rola dentro de `.main` (`.mainFlow`); o cabeçalho continua fixo.
- Selo de privacidade (`PrivacySeal`, exigido pela Story 5.4): no mobile fica no fim da área
  rolável, logo abaixo do ponto até onde o auto-scroll leva — só aparece quando o usuário rola até
  o final. No desktop continua abaixo do composer. É a mesma `PrivacySeal` renderizada duas vezes
  (`privacyInHistory` / `privacyFooter`), cada layout esconde a cópia do outro via CSS.
- Cor da aura: a profundidade vira `--aura-tint` (0 a 1 = `depthFraction`), definido em
  `ChatWindow` (cabeçalho mobile) e `DepthMeter` (coluna desktop). `Aura.module.css` mistura, em
  `oklch` via `color-mix`, o verde-azulado original com um lilás suave; a barra e o ponto do
  cabeçalho usam o mesmo tom. `--aura-tint` é registrada com `@property` em `globals.css`
  (`<number>`, herdável) para a troca ser interpolada em ~1,4 s; navegadores sem `@property` ou
  `color-mix` trocam sem animar ou ficam verde-azulados, sem quebrar. Sem `--aura-tint` definido
  a aura (Home, onboarding) é idêntica à de antes.

Gotchas: é léxico, não entende ironia nem contexto — quem se abre sem usar essas frases não sobe o
medidor, e isso não é julgamento sobre a pessoa. Para ampliar a lista, edite `CATEGORY_PATTERNS`
(padrões já sem acento) e cubra com teste em `openness.test.ts`, incluindo um caso de falso
positivo. Evolução possível: classificação pelo próprio modelo, se a heurística se mostrar fraca
com usuários reais. Manter o medidor como leitura discreta, sem recompensa nem meta (sem
gamification).

### Memória e Síntese (Epic 3 — completo)

- **3.1 — Encerrar Sessão e Gerar Síntese:** síntese gerada via Anthropic API, separada da chamada
  de chat (não-streaming); tabela `session_syntheses`; `SynthesisCard`; botão manual "Encerrar
  sessão" e encerramento automático por 60 min de inatividade.
- **3.2 — Reagir à Síntese:** `SynthesisReactionDock` embutido no `SynthesisCard`; emoji ou
  comentário curto mutuamente exclusivos; tabela `session_synthesis_reactions` (RLS, upsert por
  síntese).
- **3.3 — Agregação de Padrões Longitudinais:** tabela `user_patterns` — agregado incremental de
  temas/emoções/gatilhos por usuário (mapas jsonb de contagem, RLS); síntese estendida para gerar
  `emotions`/`triggers`; `endSession` atualiza o agregado ao final de cada sessão (best-effort, sem
  duplicar contagem em chamadas concorrentes); aviso de privacidade (`PatternPrivacyNotice`) na
  primeira análise.
- **3.4 — Memória em Camadas:** `buildMemoryContext` junta as últimas 5 sínteses de sessões
  anteriores com o agregado `user_patterns` num bloco de texto compacto; `/api/chat` injeta esse
  bloco no prompt (`buildSystemPrompt` recebe `memoryContext`); best-effort e fora do fluxo de
  crise; nunca reenvia histórico bruto de outras sessões.
- **3.5 — Histórico de Sessões:** rota `/historico` (lista cronológica, busca local por
  palavra-chave/tema, cartões com data/hora, título, chips de tema, badge de síntese, selo
  "Privado", destaque "Última sessão") e `/historico/[sessionId]` (sessão completa + `SynthesisCard`);
  ações rápidas Revisar/Marcar/Excluir por swipe ou botão acessível "⋯".
- **3.6 — Abertura Adaptativa:** `buildSessionOpeningContext` decide se é a primeira sessão do
  usuário; quando não é, recupera a frase de abertura da sessão anterior, o padrão de resposta
  recente (curto/longo) e os temas mais recorrentes; `buildSystemPrompt` ganha `openingContext` que
  instrui o agente a nunca repetir a frase da sessão anterior; busca acontece sempre que o
  assistente ainda não respondeu na sessão (resiliente a retry), best-effort, fora do fluxo de
  crise.

### Correções pré-beta

Auto-scroll do chat (ref sentinela + `useEffect` a cada mudança de mensagens/thinking) e Enter para
enviar / Shift+Enter para nova linha (respeitando IME via `isComposing`) — nenhum dos dois existia
antes da correção.

## Onde está no código

- `apps/web/src/lib/chat/depth.ts`, `openness.ts` — medidor de profundidade;
  `components/chat/DepthMeter.tsx`, `components/aura/Aura.module.css` — cor da aura
- `apps/web/src/lib/agent/prompts.ts`, `emotional-state.ts`, `memory.ts`, `sessionOpeningContext.ts`,
  `synthesis.ts`, `crisis.ts`
- `apps/web/src/app/api/chat/route.ts` — único Route Handler real do app, streaming, runtime Node.js
- `apps/web/src/lib/actions/endSession.ts`, `resumeSession.ts`, `sessionHistory.ts`,
  `synthesisReaction.ts`
- `apps/web/src/components/chat/`, `apps/web/src/components/history/`
- `apps/web/src/app/chat/`, `apps/web/src/app/historico/`

## Decisões e padrões

- Resumos/insights reusam dado já abstraído por `session_syntheses`, não reprocessam mensagens
  brutas — ver [0005](../adr/0005-resumo-deterministico-sem-ia.md).
- `lib/agent/sessionOpeningContext.ts` existe separado de `memory.ts` deliberadamente: evita que o
  grafo de imports de `prompts.ts` arraste `@/lib/supabase/server`/`crisis`/`userPatterns` para
  dentro do `tsconfig.json` da raiz (que não resolve alias `@/*` nem tipos DOM) — isso já quebrou o
  `npm run typecheck` da raiz uma vez.

## Gotchas conhecidos

- Toda injeção de memória/contexto no prompt é best-effort e **nunca acontece no fluxo de crise** —
  não adicionar novo contexto ali sem preservar essa exclusão.
- Retomar sessão pela navegação principal depende do `sessionId` guardado em `sessionStorage` e da
  Server Action `resumeSession` — ver [ui-e-navegacao.md](ui-e-navegacao.md).
- A síntese (`lib/agent/synthesis.ts`) usa saída estruturada (`messages.parse` + `zodOutputFormat`):
  se `max_tokens` cortar a resposta, o JSON chega incompleto e o parse lança — a síntese falha por
  inteiro. O limite era 600 e sessões mais longas estouravam (uma sessão de 4 trocas já gera ~500
  tokens); hoje é `SYNTHESIS_MAX_TOKENS = 2000`, com teste de regressão. Ao adicionar campos ao
  schema, revisar esse teto.
- O SDK remove `maxItems` do JSON Schema enviado à API (não suportado em structured outputs), mas o
  Zod continua validando `.max(n)` localmente — o modelo pode, em tese, devolver itens a mais e o
  parse falhar. Até hoje o prompt tem bastado para manter os limites.

## Evolução planejada pós-beta: memória de longo prazo

**Decisão (2026-12-01):** adiar para depois do beta. Não implementar antes de haver sinal real.

**Como a memória funciona hoje:** a cada mensagem a LLM recebe a sessão atual inteira + um bloco
com as 5 últimas sínteses + os 5 temas/emoções/gatilhos mais recorrentes de `user_patterns`.
Histórico bruto de outras sessões nunca é reenviado. O tamanho do prompt tem teto, então custo e
qualidade não degradam com o volume total de sessões — ver `buildMemoryContext` em `memory.ts`.

**Limitações conhecidas (o motivo da evolução):**

- Uma sessão fora das 5 mais recentes só sobrevive como contagem no agregado; um episódio
  específico antigo que não virou tema recorrente não chega ao prompt.
- A memória é tão boa quanto a síntese: detalhe perdido na síntese fica fora do contexto do
  agente, embora a mensagem original continue no banco.
- `user_patterns` só acumula contagens, sem decaimento — um tema antigo forte pode dominar o
  "mais recorrente" depois de perder relevância.
- Não há limite nem truncamento da sessão atual; uma sessão muito longa pesa no prompt.

**Caminho de evolução (ordem de custo-benefício):**

1. Recuperação por relevância: embedding de cada síntese (`pgvector` no Supabase) e busca das mais
   parecidas com a mensagem atual, em vez de só as 5 mais recentes.
2. Resumos hierárquicos: compactar sínteses antigas em resumos mensais e incluí-los no bloco.
3. Decaimento (ou janela temporal) no agregado `user_patterns`.
4. Teto/truncamento para a sessão atual.

**Gatilho para retomar:** usuários beta com algumas dezenas de sessões relatando que o agente
"esqueceu" algo importante. Qualquer evolução deve preservar as regras de privacidade (RLS,
exclusão de conta apagando também os embeddings, export JSON incluindo-os) e a exclusão do fluxo
de crise.

## Pendências

Ver [pendencias-manuais.md](pendencias-manuais.md) — migrations de `session_synthesis_reactions`,
`user_patterns` e `session_history_actions` precisam ser aplicadas manualmente no Supabase.
