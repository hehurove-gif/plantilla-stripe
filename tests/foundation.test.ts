import { describe, expect, it } from "vitest";
import {
  computeFoundationCents,
  parseBasis,
  parsePesosToCents,
  ticketFoundationShare,
  validateDonationCents,
} from "../supabase/functions/_shared/foundation";

// Boleto de $350 con comisión típica de tarjeta en MX:
// 3.6% + $3 + IVA 16% → (1260 + 300) * 1.16 = 1809.6 ≈ 1810 centavos
const FEE_350 = 1810;

describe("boletos — base neta (default)", () => {
  it("10% de $350 menos comisión", () => {
    // (35000 - 1810) * 10% = 3319
    expect(computeFoundationCents({ kind: "ticket", totalCents: 35000, feeCents: FEE_350 })).toBe(3319);
  });
  it("respeta otro porcentaje", () => {
    expect(computeFoundationCents({ kind: "ticket", totalCents: 10000, feeCents: 0, bps: 1500 })).toBe(1500);
  });
  it("redondea al centavo", () => {
    expect(ticketFoundationShare(33333)).toBe(3333);
    expect(ticketFoundationShare(33335)).toBe(3334);
  });
});

describe("boletos — base bruta (si confirman que es así)", () => {
  it("ignora la comisión", () => {
    expect(computeFoundationCents({ kind: "ticket", totalCents: 35000, feeCents: FEE_350, basis: "gross" })).toBe(3500);
  });
});

describe("donaciones", () => {
  it("neto: 100% de lo que queda después de la comisión", () => {
    expect(computeFoundationCents({ kind: "donation", totalCents: 25000, feeCents: 1392 })).toBe(23608);
  });
  it("bruto: 100% del monto", () => {
    expect(computeFoundationCents({ kind: "donation", totalCents: 25000, feeCents: 1392, basis: "gross" })).toBe(25000);
  });
});

describe("reembolsos (Stripe no devuelve su comisión)", () => {
  it("total → fundación en 0, nunca negativo", () => {
    expect(computeFoundationCents({ kind: "ticket", totalCents: 70000, refundedCents: 70000, feeCents: 3500 })).toBe(0);
    expect(computeFoundationCents({ kind: "donation", totalCents: 50000, refundedCents: 50000, feeCents: 2000 })).toBe(0);
  });
  it("parcial neto: 10% de (cobrado − reembolsado − comisión)", () => {
    // (70000 - 35000 - 3500) * 10% = 3150
    expect(computeFoundationCents({ kind: "ticket", totalCents: 70000, refundedCents: 35000, feeCents: 3500 })).toBe(3150);
  });
  it("parcial bruto: proporcional a lo cobrado", () => {
    expect(computeFoundationCents({ kind: "ticket", totalCents: 70000, refundedCents: 35000, feeCents: 3500, basis: "gross" })).toBe(3500);
  });
});

describe("validaciones", () => {
  it("rechaza montos y configuración inválidos", () => {
    expect(() => ticketFoundationShare(-1)).toThrow();
    expect(() => ticketFoundationShare(10.5)).toThrow();
    expect(() => ticketFoundationShare(100, 20000)).toThrow();
    expect(() => computeFoundationCents({ kind: "ticket", totalCents: 100, feeCents: -5 })).toThrow();
  });
  it("parseBasis", () => {
    expect(parseBasis(undefined)).toBe("net");
    expect(parseBasis("gross")).toBe("gross");
    expect(() => parseBasis("bruto")).toThrow();
  });
  it("convierte pesos a centavos", () => {
    expect(parsePesosToCents("250")).toBe(25000);
    expect(parsePesosToCents("250.5")).toBe(25050);
    expect(parsePesosToCents("$1,000.99")).toBe(100099);
    expect(parsePesosToCents("abc")).toBeNull();
    expect(parsePesosToCents("1.999")).toBeNull();
  });
  it("donación mínima y máxima", () => {
    expect(validateDonationCents(999)).not.toBeNull();
    expect(validateDonationCents(1000)).toBeNull();
    expect(validateDonationCents(10_000_001)).not.toBeNull();
  });
});
