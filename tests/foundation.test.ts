import { describe, expect, it } from "vitest";
import {
  orderSplit,
  parseBasis,
  parseBps,
  parsePesosToCents,
  quoteTickets,
  serviceFeeFor,
  ticketFoundationShare,
  ticketSplit,
  validateDonationCents,
} from "../supabase/functions/_shared/foundation";

/** Comisión que cobraría Stripe por un cargo (tarjeta nacional MX, con IVA). */
const stripeFee = (total: number) => Math.round((Math.round(total * 0.036) + 300) * 1.16);

describe("ejemplo de la explicación: boleto $100 + seguro $50", () => {
  const q = quoteTickets({ unitPriceCents: 10000, unitInsuranceCents: 5000, quantity: 1 });

  it("desglose que ve el cliente", () => {
    expect(q.ticketSubtotalCents).toBe(10000);  // Precio          $100.00
    expect(q.insuranceCents).toBe(5000);        // Seguro           $50.00
    expect(q.serviceFeeCents).toBe(1017);       // Cargo servicio   $10.17  ("$10 aprox")
    expect(q.totalCents).toBe(16017);           // Por pagar       $160.17
  });

  it("del precio del boleto: 10% fundación, queda $90", () => {
    expect(q.foundationCents).toBe(1000);
    expect(q.organizerCents).toBe(9000); // sin comisión configurada
  });

  it("la comisión se aplica sobre los $90", () => {
    const c = quoteTickets({ unitPriceCents: 10000, unitInsuranceCents: 5000, quantity: 1, commissionBps: 500 });
    expect(c.foundationCents).toBe(1000);
    expect(c.commissionCents).toBe(450);   // 5% de $90
    expect(c.organizerCents).toBe(8550);
  });

  it("el cargo por servicio cubre la comisión real de Stripe", () => {
    expect(q.totalCents - stripeFee(q.totalCents)).toBeGreaterThanOrEqual(15000);
  });
});

describe("cargo por servicio", () => {
  it("después de Stripe siempre entra completo precio + seguro (±1 centavo de redondeo)", () => {
    for (let base = 1000; base <= 1_000_000; base += 7_919) {
      const total = base + serviceFeeFor(base);
      const net = total - stripeFee(total);
      expect(net).toBeGreaterThanOrEqual(base - 1);
      expect(net - base).toBeLessThanOrEqual(2); // no se cobra de más
    }
  });
  it("se puede desactivar (el organizador absorbe la comisión)", () => {
    const q = quoteTickets({ unitPriceCents: 10000, quantity: 2, passFeesToBuyer: false });
    expect(q.serviceFeeCents).toBe(0);
    expect(q.totalCents).toBe(20000);
  });
  it("varios boletos: seguro por persona, un solo cargo por servicio", () => {
    const q = quoteTickets({ unitPriceCents: 10000, unitInsuranceCents: 5000, quantity: 3 });
    expect(q.ticketSubtotalCents).toBe(30000);
    expect(q.insuranceCents).toBe(15000);
    expect(q.foundationCents).toBe(3000);
    expect(q.totalCents).toBe(45000 + serviceFeeFor(45000));
  });
});

describe("orderSplit (lo que registra el webhook)", () => {
  const order = { kind: "ticket" as const, totalCents: 16017, ticketSubtotalCents: 10000, commissionBps: 500 };

  it("boleto pagado: fundación sobre el precio, sin importar la comisión de Stripe", () => {
    expect(orderSplit({ ...order, feeCents: 1017 })).toEqual({ foundationCents: 1000, commissionCents: 450 });
    expect(orderSplit({ ...order, feeCents: 1200 })).toEqual({ foundationCents: 1000, commissionCents: 450 });
  });
  it("reembolso total → 0", () => {
    expect(orderSplit({ ...order, refundedCents: 16017 })).toEqual({ foundationCents: 0, commissionCents: 0 });
  });
  it("reembolso parcial → proporcional a lo que quedó cobrado", () => {
    expect(orderSplit({ ...order, refundedCents: 8008 }).foundationCents).toBe(500);
  });
  it("órdenes viejas sin desglose usan el total como precio", () => {
    expect(orderSplit({ kind: "ticket", totalCents: 35000 }).foundationCents).toBe(3500);
  });
  it("donación neta: menos la comisión de Stripe", () => {
    expect(orderSplit({ kind: "donation", totalCents: 25000, feeCents: 1392 })).toEqual({ foundationCents: 23608, commissionCents: 0 });
  });
  it("donación bruta: 100%", () => {
    expect(orderSplit({ kind: "donation", totalCents: 25000, feeCents: 1392, basis: "gross" }).foundationCents).toBe(25000);
  });
  it("donación reembolsada nunca da negativo", () => {
    expect(orderSplit({ kind: "donation", totalCents: 50000, refundedCents: 50000, feeCents: 2000 }).foundationCents).toBe(0);
  });
});

describe("validaciones", () => {
  it("rechaza montos y configuración inválidos", () => {
    expect(() => ticketFoundationShare(-1)).toThrow();
    expect(() => ticketFoundationShare(10.5)).toThrow();
    expect(() => ticketSplit(100, 20000, 0)).toThrow();
    expect(() => quoteTickets({ unitPriceCents: 100, quantity: 0 })).toThrow();
    expect(() => orderSplit({ kind: "ticket", totalCents: 100, feeCents: -5 })).toThrow();
  });
  it("parseBasis / parseBps", () => {
    expect(parseBasis(undefined)).toBe("net");
    expect(parseBasis("gross")).toBe("gross");
    expect(() => parseBasis("bruto")).toThrow();
    expect(parseBps(undefined, 0)).toBe(0);
    expect(parseBps("750", 0)).toBe(750);
    expect(() => parseBps("abc", 0)).toThrow();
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
