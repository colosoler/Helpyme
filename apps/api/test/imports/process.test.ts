import { describe, expect, it } from "vitest";
import {
  calcularHashDedup,
  crearFormatoGenerico,
  numerarOcurrencias,
  procesarExtracto,
  type FilaProcesada,
  type FilaValida,
} from "../../src/modules/imports/statement";

/**
 * Extractos sintéticos en el formato genérico. Faltan fixtures de un banco
 * real anonimizado: se suman con su formato en FORMATOS_CONOCIDOS.
 */

const validas = (filas: FilaProcesada[]) => filas.filter((f): f is FilaValida => f.ok);

async function procesar(texto: string) {
  const r = await procesarExtracto(texto);
  if (!r.ok) throw new Error(r.error);
  return r.filas;
}

describe("procesarExtracto", () => {
  it("normaliza un extracto genérico con BOM, CRLF y punto y coma", async () => {
    const filas = await procesar(
      "﻿Fecha;Descripción;Monto\r\n" +
        "05/01/2026;Transferencia recibida Cliente SA;150.000,00\r\n" +
        '06/01/2026;"Pago proveedor; insumos";-45.320,50\r\n',
    );
    expect(filas).toMatchObject([
      { ok: true, numeroFila: 2, fecha: "2026-01-05", monto: "150000.00", descripcion: "Transferencia recibida Cliente SA" },
      { ok: true, numeroFila: 3, fecha: "2026-01-06", monto: "-45320.50", descripcion: "Pago proveedor; insumos" },
    ]);
    for (const f of validas(filas)) expect(f.hashDedup).toMatch(/^v1:[0-9a-f]{64}$/);
  });

  it("reporta las filas inválidas con número y motivo, sin abortar", async () => {
    const filas = await procesar(
      "fecha;descripcion;monto\n" +
        "05/01/2026;Ok;10,00\n" +
        "31/02/2026;Fecha mala;10,00\n" +
        "06/01/2026;Monto malo;diez\n" +
        "07/01/2026;;10,00\n" +
        "08/01/2026;Ok 2;20,00\n",
    );
    expect(filas.map((f) => [f.numeroFila, f.ok])).toEqual([
      [2, true],
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
    expect(filas[1]).toMatchObject({ ok: false, error: expect.stringContaining("fecha inexistente") });
    expect(filas[2]).toMatchObject({ ok: false, error: expect.stringContaining("monto") });
    expect(filas[3]).toMatchObject({ ok: false, error: "descripción vacía" });
  });

  it("guarda una celda con fórmula como texto literal", async () => {
    const filas = await procesar('fecha;descripcion;monto\n05/01/2026;"=HYPERLINK(""http://x"")";10,00\n');
    expect(filas[0]).toMatchObject({ ok: true, descripcion: '=HYPERLINK("http://x")' });
  });

  it("falla si el encabezado no tiene las columnas necesarias", async () => {
    const r = await procesarExtracto("dia;importe\n01/01/2026;10");
    expect(r.ok).toBe(false);
  });

  it("falla con un archivo vacío", async () => {
    expect((await procesarExtracto("")).ok).toBe(false);
  });

  it("acepta un formato genérico configurado con débito y crédito", async () => {
    const formato = crearFormatoGenerico({
      columnas: {
        fecha: "Fecha Mov.",
        descripcion: "Concepto",
        monto: { tipo: "debito_credito", debito: "Débito", credito: "Crédito" },
      },
      formatoFecha: "DD/MM/YYYY",
      separadorDecimal: ",",
    });
    const r = await procesarExtracto(
      "Fecha Mov.;Concepto;Débito;Crédito;Saldo\n" +
        "02/01/2026;Comisión mantenimiento;1.200,00;;98.800,00\n" +
        "03/01/2026;Acreditación ventas;;5.000,00;103.800,00\n",
      formato,
    );
    expect(r.ok && r.filas).toMatchObject([
      { ok: true, monto: "-1200.00" },
      { ok: true, monto: "5000.00" },
    ]);
  });
});

describe("hash_dedup", () => {
  const extracto = (filas: string[]) => `fecha;descripcion;monto\n${filas.join("\n")}\n`;

  it("es determinístico e ignora diferencias de formato en la descripción y el monto", async () => {
    const [a] = validas(await procesar(extracto(["05/01/2026;Pago Núñez;1.500,00"])));
    const [b] = validas(await procesar(extracto(["5/1/2026;  PAGO   NUNEZ ;1500"])));
    const [c] = validas(await procesar(extracto(["05/01/2026;Pago Núñez;1.500,01"])));
    expect(a!.hashDedup).toBe(b!.hashDedup);
    expect(a!.hashDedup).not.toBe(c!.hashDedup);
  });

  it("dos movimientos idénticos el mismo día no colisionan", async () => {
    const filas = validas(
      await procesar(extracto(["05/01/2026;Viaje Uber;-2.500,00", "05/01/2026;Viaje Uber;-2.500,00"])),
    );
    expect(filas).toHaveLength(2);
    expect(filas[0]!.hashDedup).not.toBe(filas[1]!.hashDedup);
  });

  it("dos extractos solapados generan los mismos hashes para las filas compartidas", async () => {
    const enero = validas(
      await procesar(
        extracto([
          "30/01/2026;Viaje Uber;-2.500,00",
          "31/01/2026;Viaje Uber;-2.500,00",
          "31/01/2026;Viaje Uber;-2.500,00",
        ]),
      ),
    );
    const eneroFebrero = validas(
      await procesar(
        extracto([
          "31/01/2026;Viaje Uber;-2.500,00",
          "31/01/2026;Viaje Uber;-2.500,00",
          "01/02/2026;Viaje Uber;-2.500,00",
        ]),
      ),
    );
    const hashesEnero = new Set(enero.map((f) => f.hashDedup));
    const compartidas = eneroFebrero.filter((f) => hashesEnero.has(f.hashDedup));
    expect(compartidas.map((f) => f.fecha)).toEqual(["2026-01-31", "2026-01-31"]);
  });

  it("límite documentado: si dos extractos cortan el mismo día en puntos distintos, la segunda operación se pierde", async () => {
    // 03-modelo-datos §3.2: cada extracto trae una sola de las dos operaciones
    // idénticas del 31/01; las dos reciben ocurrencia 1 y el mismo hash.
    const [a] = validas(await procesar(extracto(["31/01/2026;Viaje Uber;-2.500,00"])));
    const [b] = validas(await procesar(extracto(["31/01/2026;Viaje Uber;-2.500,00"])));
    expect(a!.hashDedup).toBe(b!.hashDedup);
  });

  it("las filas inválidas no cuentan para la ocurrencia", async () => {
    const conInvalida = validas(
      await procesar(extracto(["05/01/2026;X;10,00", "05/01/2026;X;diez", "05/01/2026;X;10,00"])),
    );
    const sinInvalida = validas(await procesar(extracto(["05/01/2026;X;10,00", "05/01/2026;X;10,00"])));
    expect(conInvalida.map((f) => f.hashDedup)).toEqual(sinInvalida.map((f) => f.hashDedup));
  });

  it("numerarOcurrencias cuenta por combinación en el orden del archivo", () => {
    const k = (fecha: string) => ({ fecha, monto: "1.00", descripcion: "X" });
    expect(numerarOcurrencias([k("a"), k("b"), k("a"), k("a"), k("b")])).toEqual([1, 1, 2, 3, 2]);
  });

  it("rechaza una ocurrencia menor a 1", async () => {
    await expect(calcularHashDedup({ fecha: "2026-01-01", monto: "1.00", descripcion: "X" }, 0)).rejects.toThrow();
  });
});
