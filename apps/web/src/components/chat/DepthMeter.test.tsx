// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DepthMeter } from "./DepthMeter";

function tintOf(container: HTMLElement): string {
  const column = container.firstElementChild as HTMLElement;
  return column.style.getPropertyValue("--aura-tint");
}

describe("DepthMeter", () => {
  it("expõe o tom da aura (0 a 1) proporcional à profundidade, para a cor mudar gradualmente", () => {
    const { container, rerender } = render(<DepthMeter depth={0} />);
    expect(Number(tintOf(container))).toBe(0);

    rerender(<DepthMeter depth={6} />);
    expect(Number(tintOf(container))).toBeCloseTo(0.5);

    rerender(<DepthMeter depth={12} />);
    expect(Number(tintOf(container))).toBe(1);
  });
});
