import { describe, expect, it } from "vitest";
import { ADVISOR_TOOLS } from "../src/advisor-tools";
import { ADVISOR_TOOL_INPUT_SCHEMAS } from "../src/schemas/advisor";

const valido = (nombre: keyof typeof ADVISOR_TOOL_INPUT_SCHEMAS, args: unknown) =>
  ADVISOR_TOOL_INPUT_SCHEMAS[nombre].safeParse(args).success;

describe("ADVISOR_TOOL_INPUT_SCHEMAS", () => {
  it("hay un esquema por cada herramienta declarada", () => {
    expect(Object.keys(ADVISOR_TOOL_INPUT_SCHEMAS)).toEqual(ADVISOR_TOOLS.map((t) => t.name));
  });

  it("acepta un rango de fechas válido", () => {
    expect(valido("getResumenFinanciero", { desde: "2026-10-01", hasta: "2026-10-31" })).toBe(true);
  });

  it.each([
    { desde: "2026-02-30", hasta: "2026-03-01" },
    { desde: "2026-10-31", hasta: "2026-10-01" },
    { desde: "01/10/2026", hasta: "2026-10-31" },
    { desde: "2026-10-01", hasta: "2026-10-31", empresa_id: "otra" },
    { desde: "2026-10-01" },
  ])("rechaza el rango %o", (args) => {
    expect(valido("getGastosPorCategoria", args)).toBe(false);
  });

  it("la proyección acepta de 1 a 90 días enteros", () => {
    expect(valido("getProyeccionCaja", { dias: 1 })).toBe(true);
    expect(valido("getProyeccionCaja", { dias: 90 })).toBe(true);
    for (const dias of [0, 91, 1.5, "30"])
      expect(valido("getProyeccionCaja", { dias })).toBe(false);
  });

  it("la simulación acepta de 1 a 12 meses y solo los tipos del contrato", () => {
    expect(valido("simularEscenario", { tipo: "variacion_ventas", valor: -10, meses: 12 })).toBe(
      true,
    );
    expect(valido("simularEscenario", { tipo: "variacion_ventas", valor: -10, meses: 13 })).toBe(
      false,
    );
    expect(valido("simularEscenario", { tipo: "otro", valor: 1, meses: 1 })).toBe(false);
  });

  it("las herramientas sin parámetros rechazan cualquier argumento", () => {
    expect(valido("getCuentasPorCobrar", {})).toBe(true);
    expect(valido("getCuentasPorCobrar", { empresaId: "otra" })).toBe(false);
  });
});
