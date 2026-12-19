import { describe, expect, it } from "vitest";
import { cambiosCategoriaSchema, nuevaCategoriaSchema, nuevaCuentaSchema } from "../src/index";

const campos = (r: { error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.error?.issues.map((i) => i.path.join("."));

describe("nuevaCuentaSchema", () => {
  const cuenta = { nombre: "Banco Nación", tipo: "banco" };

  it("acepta una cuenta sin saldo, o con saldo y fecha", () => {
    expect(nuevaCuentaSchema.safeParse(cuenta).success).toBe(true);
    const conSaldo = { ...cuenta, saldoInicial: "-1520.50", fechaSaldoInicial: "2026-12-01" };
    expect(nuevaCuentaSchema.parse(conSaldo)).toEqual(conSaldo);
  });

  it("el saldo y la fecha van juntos: el error cae en el que falta", () => {
    const soloSaldo = nuevaCuentaSchema.safeParse({ ...cuenta, saldoInicial: "10.00" });
    const soloFecha = nuevaCuentaSchema.safeParse({ ...cuenta, fechaSaldoInicial: "2026-12-01" });

    expect(campos(soloSaldo)).toEqual(["fechaSaldoInicial"]);
    expect(campos(soloFecha)).toEqual(["saldoInicial"]);
  });

  it("rechaza un tipo desconocido y un saldo numérico", () => {
    expect(campos(nuevaCuentaSchema.safeParse({ ...cuenta, tipo: "cripto" }))).toEqual(["tipo"]);
    const numerico = { ...cuenta, saldoInicial: 10, fechaSaldoInicial: "2026-12-01" };
    expect(campos(nuevaCuentaSchema.safeParse(numerico))).toEqual(["saldoInicial"]);
  });
});

describe("categorías", () => {
  it("recorta el nombre y rechaza uno vacío o de más de 80 caracteres", () => {
    const con = (nombre: string) => nuevaCategoriaSchema.safeParse({ nombre, tipo: "egreso" });

    expect(con("  Seguros ").data?.nombre).toBe("Seguros");
    expect(con("a".repeat(80)).success).toBe(true);
    expect(campos(con("   "))).toEqual(["nombre"]);
    expect(campos(con("a".repeat(81)))).toEqual(["nombre"]);
  });

  it("al modificar solo acepta el nombre", () => {
    expect(cambiosCategoriaSchema.safeParse({ nombre: "Seguros" }).success).toBe(true);
    expect(cambiosCategoriaSchema.safeParse({ nombre: "Seguros", tipo: "ingreso" }).success).toBe(
      false,
    );
  });
});
