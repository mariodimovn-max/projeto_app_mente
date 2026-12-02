import { describe, expect, it } from "vitest";
import { MAX_DEPTH_GAIN_PER_MESSAGE, analyzeOpenness } from "./openness";

describe("analyzeOpenness — categorias", () => {
  it.each([
    ["sentimento", "Hoje eu senti uma tristeza que não passa."],
    ["sentimento", "Me sinto sozinho há semanas."],
    ["vulnerabilidade", "Tenho medo de não dar conta."],
    ["vulnerabilidade", "Nunca contei isso pra ninguém."],
    ["vulnerabilidade", "Pra ser sincero, é difícil falar disso."],
    ["desejo", "Gostaria que as coisas fossem de outro jeito."],
    ["desejo", "Sinto falta de quem eu era."],
    ["insight", "Percebi que sempre faço isso quando fico ansioso."],
    ["insight", "Me dei conta de que estou fugindo."],
    ["ambivalencia", "Uma parte de mim quer ir embora."],
    ["ambivalencia", "Estou dividido entre ficar e partir."],
    ["culpa", "Me arrependo de ter falado daquele jeito."],
    ["culpa", "Acho que não mereço isso."],
    ["raizes", "Desde criança eu me escondo nessas horas."],
    ["raizes", "Meu pai nunca perguntou como eu estava."],
    ["corpo", "Senti um aperto no peito o dia inteiro."],
    ["corpo", "Chorei escondido no banheiro."],
  ] as const)("reconhece %s em \"%s\"", (category, message) => {
    expect(analyzeOpenness(message).categories).toContain(category);
  });

  it("ignora acentuação e caixa (não / nao, MEDO)", () => {
    expect(analyzeOpenness("TENHO MEDO de nao conseguir").categories).toContain("vulnerabilidade");
    expect(analyzeOpenness("nao consigo admitir isso").categories).toContain("vulnerabilidade");
  });
});

describe("analyzeOpenness — pontuação", () => {
  it("mensagem sem sinais não muda a profundidade", () => {
    const result = analyzeOpenness("Hoje trabalhei no relatório e depois fui ao mercado.");
    expect(result.categories).toEqual([]);
    expect(result.depthDelta).toBe(0);
    expect(result.distancing).toBe(false);
  });

  it("uma categoria vale +1m", () => {
    expect(analyzeOpenness("Tenho medo de falhar.").depthDelta).toBe(1);
  });

  it("variedade de categorias pesa mais: cada categoria distinta vale +1m", () => {
    const result = analyzeOpenness("Tenho medo e me sinto culpado, queria que fosse diferente.");
    expect(result.categories).toEqual(
      expect.arrayContaining(["vulnerabilidade", "sentimento", "culpa", "desejo"])
    );
    expect(result.depthDelta).toBe(MAX_DEPTH_GAIN_PER_MESSAGE);
  });

  it("repetir a mesma categoria não soma mais pontos", () => {
    const result = analyzeOpenness("Tenho medo. Tenho muito medo. Me assusta, me apavora.");
    expect(result.categories).toEqual(["vulnerabilidade"]);
    expect(result.depthDelta).toBe(1);
  });

  it("mensagem longa ganha +1m de bônus, mas só quando já tem algum sinal", () => {
    const filler = " e depois continuei descrevendo o meu dia com todos os detalhes possíveis".repeat(4);
    expect(analyzeOpenness(`Tenho medo.${filler}`).depthDelta).toBe(2);
    expect(analyzeOpenness(`Fui ao mercado.${filler}`).depthDelta).toBe(0);
  });

  it("nunca ultrapassa o ganho máximo por mensagem", () => {
    const message =
      "Tenho medo, me sinto culpado, gostaria que fosse diferente, percebi que sempre faço isso, " +
      "uma parte de mim quer fugir, desde criança é assim e chorei muito.";
    expect(analyzeOpenness(message).depthDelta).toBe(MAX_DEPTH_GAIN_PER_MESSAGE);
  });
});

describe("analyzeOpenness — distanciamento", () => {
  it("linguagem de distância sem nenhum sinal de abertura faz o medidor recuar 1m", () => {
    const result = analyzeOpenness("Tudo bem, nada demais, sei lá.");
    expect(result.distancing).toBe(true);
    expect(result.depthDelta).toBe(-1);
  });

  it("não recua quando a mesma mensagem também tem sinal de abertura", () => {
    const result = analyzeOpenness("Disse que estava tudo bem, mas tenho medo de que não esteja.");
    expect(result.distancing).toBe(false);
    expect(result.depthDelta).toBe(1);
  });

  it("'normal' dentro de outra palavra não conta como distanciamento", () => {
    expect(analyzeOpenness("Foi um anormal dia de trabalho.").distancing).toBe(false);
  });
});

describe("analyzeOpenness — negação e falsos positivos", () => {
  it.each([
    "Não tenho medo disso.",
    "Nunca me sinto sozinho.",
    "Não me sinto culpado por isso.",
    "Nem me arrependo do que fiz.",
  ])("descarta a frase negada: \"%s\"", (message) => {
    expect(analyzeOpenness(message).categories).toEqual([]);
  });

  it("negação distante, separada por pontuação, não anula a frase seguinte", () => {
    expect(analyzeOpenness("Não sei explicar, tenho medo.").categories).toContain("vulnerabilidade");
  });

  it("'sinto que' (opinião) não conta como sentimento", () => {
    expect(analyzeOpenness("Sinto que o governo errou na decisão.").categories).toEqual([]);
  });

  it("palavras soltas como 'culpa' e 'minha mãe' em contexto neutro não contam", () => {
    expect(analyzeOpenness("A culpa do atraso foi do trânsito.").categories).toEqual([]);
    expect(analyzeOpenness("Minha mãe foi ao mercado hoje.").categories).toEqual([]);
  });
});
