import { describe, expect, it } from "vitest";
import { siteConfig } from "@/lib/site-config";
import {
  isSalesDisabledError,
  MAX_ITEMS_IN_MESSAGE,
  salesPausedWhatsAppUrl,
} from "@/lib/store/sales-pause";

function textOf(url: string): string {
  return new URL(url).searchParams.get("text") ?? "";
}

describe("salesPausedWhatsAppUrl", () => {
  it("usa o número do site e uma mensagem padrão sem itens", () => {
    const url = salesPausedWhatsAppUrl();
    expect(url.startsWith(siteConfig.whatsappUrl)).toBe(true);
    expect(textOf(url)).toBe("Olá! Vim pelo site da Empoeirar e quero comprar.");
  });

  it("lista os itens com quantidade e variante", () => {
    const text = textOf(
      salesPausedWhatsAppUrl([
        { productName: "Canoa", variantLabel: "Grande", quantity: 2 },
        { productName: "Banana", variantLabel: "", quantity: 1 },
      ]),
    );
    expect(text).toContain("- 2x Canoa (Grande)");
    expect(text).toContain("- 1x Banana");
    expect(text).not.toContain("Banana (");
  });

  it("codifica caracteres especiais em vez de quebrar a URL", () => {
    const url = salesPausedWhatsAppUrl([
      { productName: "Molde & Cia #1?x=", variantLabel: "10 cm", quantity: 1 },
    ]);
    expect(url).not.toContain("#1");
    expect(textOf(url)).toContain("Molde & Cia #1?x= (10 cm)");
  });

  it("achata quebras de linha e corta nomes longos", () => {
    const text = textOf(
      salesPausedWhatsAppUrl([
        { productName: `A\n\nB${"x".repeat(200)}`, variantLabel: "", quantity: 1 },
      ]),
    );
    const line = text.split("\n").find((l) => l.startsWith("- 1x"));
    expect(line?.startsWith("- 1x A B")).toBe(true);
    expect(line?.length).toBeLessThanOrEqual("- 1x ".length + 80);
  });

  it("ignora quantidade inválida e resume carrinhos grandes", () => {
    const many = Array.from({ length: MAX_ITEMS_IN_MESSAGE + 3 }, (_, i) => ({
      productName: `P${i}`,
      variantLabel: "",
      quantity: 1,
    }));
    const text = textOf(
      salesPausedWhatsAppUrl([...many, { productName: "Z", variantLabel: "", quantity: 0 }]),
    );
    expect(text).toContain("- e mais 3 itens");
    expect(text).not.toContain("Z");
  });
});

describe("isSalesDisabledError", () => {
  it("reconhece só a mensagem do trigger", () => {
    expect(isSalesDisabledError({ message: "sales_disabled" })).toBe(true);
    expect(isSalesDisabledError({ message: "outra coisa" })).toBe(false);
    expect(isSalesDisabledError(null)).toBe(false);
  });
});
