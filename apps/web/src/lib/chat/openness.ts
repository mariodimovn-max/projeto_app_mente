/**
 * Sinais de abertura do usuário (medidor de profundidade do chat).
 *
 * Em vez de subir a profundidade a cada troca, cada mensagem do usuário é lida em busca de
 * linguagem que indica que a pessoa está se abrindo (nomeia o que sente, admite medo ou
 * vergonha, expressa um desejo, percebe algo sobre si...). É uma heurística de frases em
 * português — local, determinística e sem enviar nada a terceiros —, não um julgamento sobre
 * quem a pessoa é: quem se abre sem usar essas frases simplesmente não faz o medidor subir.
 *
 * Limitações conhecidas: não entende ironia nem contexto. Negações simples ("não tenho
 * medo") são descartadas; negações mais longas ou sutis ainda podem passar.
 */

export type OpennessCategory =
  | "sentimento"
  | "vulnerabilidade"
  | "desejo"
  | "insight"
  | "ambivalencia"
  | "culpa"
  | "raizes"
  | "corpo";

// Padrões são aplicados sobre o texto em minúsculas e SEM acentos (ver `normalize`), então
// "não" vira "nao" e "você" vira "voce". Frases propositalmente específicas: termos soltos
// como "culpa" ou "minha mãe" aparecem em muito texto neutro e inflariam o medidor.
const CATEGORY_PATTERNS: Record<OpennessCategory, RegExp[]> = {
  // Nomear o que sente, em primeira pessoa. "sinto que..." fica de fora de propósito: costuma
  // introduzir uma opinião ("sinto que o governo errou"), não um sentimento.
  sentimento: [
    /\beu senti\b/,
    /\bme sinto\b/,
    /\bme senti\b/,
    /\bestou sentindo\b/,
    /\btenho sentido\b/,
    /\bsinto (?:um|uma|muito|muita|tanto|tanta)\b/,
  ],
  // Expor o que normalmente se protege.
  vulnerabilidade: [
    /\btenho (?:muito )?medo\b/,
    /\bmorro de medo\b/,
    /\bme (?:assusta|assustei|apavora|da medo)\b/,
    /\btenho receio\b/,
    /\btenho vergonha\b/,
    /\bme envergonho\b/,
    /\bnao consigo admitir\b/,
    /\bnunca (?:contei|falei|disse)\b/,
    /\be dificil (?:falar|dizer|admitir)\b/,
    /\b(?:pra|para) ser sincer[oa]\b/,
  ],
  // Anseio, o que falta ou o que poderia ser diferente.
  desejo: [
    /\bgostaria que\b/,
    /\bqueria que\b/,
    /\bsinto falta\b/,
    /\bme faz falta\b/,
    /\beu precisava de\b/,
    /\bse eu pudesse\b/,
    /\bmeu sonho\b/,
  ],
  // Olhar para si mesmo e perceber algo.
  insight: [
    /\bpercebi que\b/,
    /\bme dei conta\b/,
    /\bpela primeira vez\b/,
    /\btoda vez que\b/,
    /\bsempre faco isso\b/,
    /\btalvez o problema (?:seja|sou) eu\b/,
    /\bisso me lembra\b/,
    /\bdescobri que\b/,
    /\breparei que\b/,
  ],
  // Admitir um conflito interno.
  ambivalencia: [
    /\buma parte de mim\b/,
    /\boutra parte de mim\b/,
    /\bestou dividid[oa]\b/,
    /\bdividid[oa] entre\b/,
    /\bme contradigo\b/,
    /\bao mesmo tempo,? (?:eu )?(?:sinto|quero|tenho|me)\b/,
  ],
  // Julgamento de si mesmo.
  culpa: [
    /\bme sinto culpad[oa]\b/,
    /\bme culpo\b/,
    /\ba culpa e minha\b/,
    /\bme arrependo\b/,
    /\bme arrependi\b/,
    /\bfalhei\b/,
    /\bnao sou suficiente\b/,
    /\bnao mereco\b/,
  ],
  // Voltar à origem: infância e relações formativas.
  raizes: [
    /\bdesde crianca\b/,
    /\bna minha infancia\b/,
    /\bquando eu era (?:crianca|pequen[oa]|adolescente|mais nov[oa])\b/,
    /\bme lembro de quando\b/,
    /\bsempre foi assim\b/,
    /\b(?:meu pai|minha mae) (?:nunca|sempre|me)\b/,
  ],
  // Descrever a sensação no corpo.
  corpo: [
    /\baperto no peito\b/,
    /\bpeso no peito\b/,
    /\bno na garganta\b/,
    /\bfrio na barriga\b/,
    /\bcoracao (?:disparad|acelerad)/,
    /\bfalta de ar\b/,
    /\bnao consegui dormir\b/,
    /\bchorei\b/,
  ],
};

// Linguagem que mantém distância. Só importa quando a mensagem não tem nenhum sinal de
// abertura: aí o medidor recua um pouco em vez de só estacionar.
const DISTANCING_PATTERNS: RegExp[] = [
  /\btudo bem\b/,
  /\btudo certo\b/,
  /\bnormal\b/,
  /\bnada (?:demais|de mais)\b/,
  /\bsei la\b/,
  /\btanto faz\b/,
  /\bso isso\b/,
  /\bde boa\b/,
];

// Até duas palavras antes da frase, uma negação a anula ("não tenho medo", "nunca me sinto
// sozinho"). Uma palavra intermediária no máximo, para que "não sei e tenho medo" não anule
// o "tenho medo". Pontuação entre a negação e a frase também a isola.
const NEGATION_BEFORE = /\b(?:nao|nem|nunca|jamais)\s+(?:\p{L}+\s+)?$/u;

// Mensagem longa só ganha bônus quando já tem algum sinal: tamanho sozinho não é abertura.
const LONG_MESSAGE_CHARS = 200;

export const MAX_DEPTH_GAIN_PER_MESSAGE = 3;
export const DEPTH_RECEDE_ON_DISTANCING = -1;

export interface OpennessAnalysis {
  /** Categorias de abertura encontradas (sem repetição). */
  categories: OpennessCategory[];
  /** A mensagem só mantém distância ("tudo bem", "sei lá"), sem nenhum sinal de abertura. */
  distancing: boolean;
  /** Variação de profundidade (em metros) que esta mensagem causa: de -1 a +3. */
  depthDelta: number;
}

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function hasUnnegatedMatch(text: string, pattern: RegExp): boolean {
  const globalPattern = new RegExp(pattern.source, "g");
  for (const match of text.matchAll(globalPattern)) {
    const before = text.slice(Math.max(0, match.index - 25), match.index);
    if (!NEGATION_BEFORE.test(before)) {
      return true;
    }
  }
  return false;
}

export function analyzeOpenness(message: string): OpennessAnalysis {
  const text = normalize(message);

  const categories = (Object.keys(CATEGORY_PATTERNS) as OpennessCategory[]).filter((category) =>
    CATEGORY_PATTERNS[category].some((pattern) => hasUnnegatedMatch(text, pattern))
  );

  if (categories.length === 0) {
    const distancing = DISTANCING_PATTERNS.some((pattern) => pattern.test(text));
    return {
      categories,
      distancing,
      depthDelta: distancing ? DEPTH_RECEDE_ON_DISTANCING : 0,
    };
  }

  // Variedade pesa mais que repetição: cada categoria distinta vale 1m.
  const lengthBonus = text.length >= LONG_MESSAGE_CHARS ? 1 : 0;
  return {
    categories,
    distancing: false,
    depthDelta: Math.min(MAX_DEPTH_GAIN_PER_MESSAGE, categories.length + lengthBonus),
  };
}
