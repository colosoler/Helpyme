import { describe, expect, it } from "vitest";
import {
  montoDesdeDebitoCredito,
  normalizarDescripcion,
  normalizarFecha,
  normalizarMonto,
} from "../../src/modules/imports/statement";

const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: string }) =>
  r.ok ? r.valor : `ERROR: ${r.error}`;

describe("normalizarFecha", () => {
  it.each([
    ["01/02/2026", "2026-02-01"],
    ["1/2/2026", "2026-02-01"],
    ["01-02-26", "2026-02-01"],
    ["01.02.2026", "2026-02-01"],
    ["01/02/2026 14:35", "2026-02-01"],
    ["29/02/2024", "2024-02-29"],
  ])("DD/MM/YYYY: %s → %s", (entrada, esperado) => {
    expect(valor(normalizarFecha(entrada, "DD/MM/YYYY"))).toBe(esperado);
  });

  it.each(["31/02/2026", "29/02/2025", "2026-02-01", "", "ayer"])(
    "DD/MM/YYYY rechaza %s",
    (entrada) => {
      expect(normalizarFecha(entrada, "DD/MM/YYYY").ok).toBe(false);
    },
  );

  it("YYYY-MM-DD acepta fecha con hora ISO", () => {
    expect(valor(normalizarFecha("2026-02-01T10:00:00-03:00", "YYYY-MM-DD"))).toBe("2026-02-01");
  });
});

describe("normalizarMonto con coma decimal", () => {
  it.each([
    ["1.234,56", "1234.56"],
    ["-1.234,5", "-1234.50"],
    ["1234", "1234.00"],
    ["$ 1.234,56", "1234.56"],
    ["-$1.234,56", "-1234.56"],
    ["$ -1.234,56", "-1234.56"],
    ["(1.234,56)", "-1234.56"],
    ["1.234,56-", "-1234.56"],
    ["1 234,56", "1234.56"],
    ["0,10", "0.10"],
    ["-0,00", "0.00"],
    ["1.234.567,00", "1234567.00"],
    ["12,500", "12.50"],
  ])("%s → %s", (entrada, esperado) => {
    expect(valor(normalizarMonto(entrada, ","))).toBe(esperado);
  });

  it.each(["", "abc", "1,234,56", "12,345", "1.23,4", "1234567890123,00", "=1+1"])(
    "rechaza %s",
    (entrada) => {
      expect(normalizarMonto(entrada, ",").ok).toBe(false);
    },
  );

  it("no redondea: 0,105 es un error, no 0.11", () => {
    expect(normalizarMonto("0,105", ",").ok).toBe(false);
  });

  it("conserva la precisión donde un number la perdería", () => {
    expect(valor(normalizarMonto("999.999.999.999,99", ","))).toBe("999999999999.99");
  });
});

describe("normalizarMonto con punto decimal", () => {
  it.each([
    ["1,234.56", "1234.56"],
    ["-1234.5", "-1234.50"],
    ["0.1", "0.10"],
  ])("%s → %s", (entrada, esperado) => {
    expect(valor(normalizarMonto(entrada, "."))).toBe(esperado);
  });
});

describe("monedas", () => {
  it("acepta pesos y rechaza monedas extranjeras", () => {
    expect(valor(normalizarMonto("ARS 200,00", ","))).toBe("200.00");
    expect(valor(normalizarMonto("$ 200,00", ","))).toBe("200.00");
    for (const v of ["U$S 200,00", "USD 200,00", "US$ 200,00", "EUR 200,00", "-U$S 200,00"]) {
      expect(normalizarMonto(v, ",")).toMatchObject({
        ok: false,
        error: expect.stringContaining("moneda"),
      });
    }
  });
});

describe("montoDesdeDebitoCredito", () => {
  it("un débito es un egreso", () => {
    expect(valor(montoDesdeDebitoCredito("1.500,00", "", ","))).toBe("-1500.00");
  });

  it("un crédito es un ingreso", () => {
    expect(valor(montoDesdeDebitoCredito("", "2.000,50", ","))).toBe("2000.50");
  });

  it("trata 0,00 como vacío", () => {
    expect(valor(montoDesdeDebitoCredito("0,00", "10,00", ","))).toBe("10.00");
  });

  it("la columna fija el sentido aunque la cifra venga con signo o paréntesis", () => {
    expect(valor(montoDesdeDebitoCredito("-1.500,00", "", ","))).toBe("-1500.00");
    expect(valor(montoDesdeDebitoCredito("(1.500,00)", "", ","))).toBe("-1500.00");
    expect(valor(montoDesdeDebitoCredito("", "-200,00", ","))).toBe("200.00");
  });

  it("normaliza antes de decidir si una columna tiene importe", () => {
    expect(valor(montoDesdeDebitoCredito("$ 0,00", "10,00", ","))).toBe("10.00");
    expect(montoDesdeDebitoCredito("$ 0,00", "", ",").ok).toBe(false);
  });

  it("rechaza filas con los dos o con ninguno", () => {
    expect(montoDesdeDebitoCredito("1,00", "2,00", ",").ok).toBe(false);
    expect(montoDesdeDebitoCredito("", "", ",").ok).toBe(false);
  });
});

describe("normalizarDescripcion", () => {
  it("unifica mayúsculas, tildes y espacios", () => {
    expect(normalizarDescripcion("  Pago   proveedor Núñez ")).toBe("PAGO PROVEEDOR NUNEZ");
    expect(normalizarDescripcion("PAGO PROVEEDOR NUNEZ")).toBe("PAGO PROVEEDOR NUNEZ");
  });
});
