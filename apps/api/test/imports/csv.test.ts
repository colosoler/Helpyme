import { describe, expect, it } from "vitest";
import {
  detectarSeparador,
  ErrorEstructuralCsv,
  parsearCsv,
} from "../../src/modules/imports/statement";

describe("detectarSeparador", () => {
  it("detecta punto y coma", () => {
    expect(detectarSeparador("fecha;monto;descripcion\n01/01/2026;1,50;x")).toBe(";");
  });

  it("detecta coma", () => {
    expect(detectarSeparador("fecha,monto,descripcion\n2026-01-01,1.50,x")).toBe(",");
  });

  it("ignora los separadores dentro de comillas", () => {
    expect(detectarSeparador('"a;b;c",d,e\n')).toBe(",");
  });
});

describe("parsearCsv", () => {
  it("quita el BOM y acepta CRLF", () => {
    const r = parsearCsv("﻿fecha;monto\r\n01/01/2026;10\r\n");
    expect(r).toEqual([
      { linea: 1, celdas: ["fecha", "monto"] },
      { linea: 2, celdas: ["01/01/2026", "10"] },
    ]);
  });

  it("respeta comillas, comillas escapadas y saltos de línea dentro de un campo", () => {
    const r = parsearCsv('a;b\n"dice ""hola""";"línea 1\nlínea 2"\nx;y', ";");
    expect(r[1]).toEqual({ linea: 2, celdas: ['dice "hola"', "línea 1\nlínea 2"] });
    expect(r[2]).toEqual({ linea: 4, celdas: ["x", "y"] });
  });

  it("omite líneas vacías y conserva el número de línea real", () => {
    const r = parsearCsv("a;b\n\n\n1;2\n");
    expect(r.map((x) => x.linea)).toEqual([1, 4]);
  });

  it("procesa un último registro sin salto de línea final", () => {
    expect(parsearCsv("a;b\n1;2").at(-1)?.celdas).toEqual(["1", "2"]);
  });

  it("devuelve las celdas con fórmulas como texto, sin evaluarlas", () => {
    const r = parsearCsv('d\n=1+1\n+SUM(A1)\n-2+3\n@cmd\n"=HYPERLINK(""http://x"")"', ";");
    expect(r.slice(1).map((x) => x.celdas[0])).toEqual([
      "=1+1",
      "+SUM(A1)",
      "-2+3",
      "@cmd",
      '=HYPERLINK("http://x")',
    ]);
  });

  it("lanza un error estructural si el archivo termina dentro de comillas", () => {
    const texto = 'a;b\n1;2\n"sin cerrar;3\n4;5\n';
    expect(() => parsearCsv(texto, ";")).toThrow(ErrorEstructuralCsv);
    expect(() => parsearCsv(texto, ";")).toThrow(/línea 3/);
  });
});
