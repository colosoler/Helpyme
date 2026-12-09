/// <reference types="node" />

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "@helpyme/db";
import { sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from "vitest";
import {
  type BaseCalculo,
  getEvolucionMensual,
  getGastosPorCategoria,
  getGastosPorProveedor,
  getResumenFinanciero,
} from "../../src/calculation/finanzas";

const cliente = new PGlite();
const dialecto = new PgDialect();
const db: BaseCalculo = {
  execute<Fila extends Record<string, unknown>>(consulta: SQL) {
    const { sql: texto, params } = dialecto.sqlToQuery(consulta);
    return cliente.query<Fila>(texto, params);
  },
};
const taller = "00000000-0000-4000-8000-000000000001";
const comercio = "00000000-0000-4000-8000-000000000002";
const empresaVacia = "00000000-0000-4000-8000-000000000003";
const octubre = { desde: "2026-10-01", hasta: "2026-10-31" };

expectTypeOf<Db>().toExtend<BaseCalculo>();

beforeAll(async () => {
  const migrationsFolder = fileURLToPath(
    new URL("../../../../packages/db/drizzle", import.meta.url),
  );
  await migrate(drizzle({ client: cliente }), { migrationsFolder });
  await cliente.exec(
    await readFile(new URL("../fixtures/calculo-financiero.sql", import.meta.url), "utf8"),
  );
}, 15_000);

afterAll(async () => {
  await cliente.close();
});

describe("resumen financiero", () => {
  it("calcula el flujo y el saldo exactos, sin contar filas de importación pendientes", async () => {
    expect(await getResumenFinanciero(db, taller, octubre)).toEqual({
      estado: "ok",
      ingresos: "500.10",
      egresos: "120.40",
      resultadoCaja: "379.70",
      saldoConsolidado: "1539.95",
      cuentasExcluidas: [
        {
          id: "00000000-0000-4000-8000-000000000014",
          nombre: "Cuenta de diciembre",
          motivo: "saldo_inicial_posterior_al_corte",
        },
        {
          id: "00000000-0000-4000-8000-000000000013",
          nombre: "Mercado Pago",
          motivo: "sin_saldo_inicial",
        },
      ],
    });
  });

  it("incluye ambos extremos del período y conserva el saldo anterior a desde", async () => {
    expect(
      await getResumenFinanciero(db, taller, { desde: "2026-10-03", hasta: "2026-10-03" }),
    ).toMatchObject({
      estado: "ok",
      ingresos: "0.00",
      egresos: "80.25",
      resultadoCaja: "-80.25",
      saldoConsolidado: "1569.95",
    });
  });

  it("mantiene los centavos incluso si el agregado supera la precisión de un movimiento", async () => {
    expect(await getResumenFinanciero(db, comercio, octubre)).toEqual({
      estado: "ok",
      ingresos: "1999999999999.98",
      egresos: "0.01",
      resultadoCaja: "1999999999999.97",
      saldoConsolidado: "1999999999999.97",
      cuentasExcluidas: [],
    });
  });

  it("diferencia la ausencia de movimientos de un saldo histórico disponible", async () => {
    expect(await getResumenFinanciero(db, empresaVacia, octubre)).toEqual({
      estado: "sin_datos",
      saldoConsolidado: null,
      cuentasExcluidas: [],
    });
    expect(
      await getResumenFinanciero(db, taller, { desde: "2026-10-07", hasta: "2026-10-31" }),
    ).toMatchObject({ estado: "sin_datos", saldoConsolidado: "1539.95" });
  });

  it("devuelve saldo desconocido si todos los saldos iniciales son posteriores al corte", async () => {
    const resumen = await getResumenFinanciero(db, taller, {
      desde: "2026-09-01",
      hasta: "2026-09-29",
    });
    expect(resumen).toMatchObject({ estado: "ok", ingresos: "30.21", saldoConsolidado: null });
    expect(resumen.cuentasExcluidas).toHaveLength(4);
  });
});

describe("rankings y evolución", () => {
  it("agrupa categorías y ordena por monto numérico de mayor a menor", async () => {
    expect(await getGastosPorCategoria(db, taller, octubre)).toEqual({
      estado: "ok",
      items: [
        { id: "00000000-0000-4000-8000-000000000031", nombre: "Servicios", monto: "100.35" },
        { id: null, nombre: "sin categoría", monto: "10.15" },
        { id: "00000000-0000-4000-8000-000000000032", nombre: "Insumos", monto: "9.90" },
      ],
    });
  });

  it("agrupa los egresos por proveedor e incluye los gastos sin proveedor", async () => {
    expect(await getGastosPorProveedor(db, taller, octubre)).toEqual({
      estado: "ok",
      items: [
        { id: "00000000-0000-4000-8000-000000000041", nombre: "Proveedor Norte", monto: "90.15" },
        { id: null, nombre: "sin proveedor", monto: "30.25" },
      ],
    });
  });

  it("omite nombres de otra empresa y contactos que son clientes", async () => {
    await db.execute(sql`
      insert into movimiento (empresa_id, cuenta_id, fecha, monto, descripcion, hash_dedup, origen, categoria_id, contacto_id)
      values
        (${taller}, '00000000-0000-4000-8000-000000000013', '2026-12-03', -2.00,
          'Referencia ajena', 'referencia-ajena', 'manual', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000042'),
        (${taller}, '00000000-0000-4000-8000-000000000013', '2026-12-03', -3.00,
          'Contacto cliente', 'contacto-cliente', 'manual', null, '00000000-0000-4000-8000-000000000043')
    `);
    const diciembre = { desde: "2026-12-03", hasta: "2026-12-03" };
    expect(await getGastosPorCategoria(db, taller, diciembre)).toEqual({
      estado: "ok",
      items: [{ id: null, nombre: "sin categoría", monto: "5.00" }],
    });
    expect(await getGastosPorProveedor(db, taller, diciembre)).toEqual({
      estado: "ok",
      items: [{ id: null, nombre: "sin proveedor", monto: "5.00" }],
    });
  });

  it("devuelve la evolución mensual ordenada y respeta el corte en medio de un mes", async () => {
    expect(await getEvolucionMensual(db, taller, { ...octubre, hasta: "2026-11-02" })).toEqual({
      estado: "ok",
      items: [
        { mes: "2026-10", ingresos: "500.10", egresos: "120.40", resultadoCaja: "379.70" },
        { mes: "2026-11", ingresos: "25.05", egresos: "5.25", resultadoCaja: "19.80" },
      ],
    });
  });

  it("incluye con ceros los meses sin movimientos dentro del período", async () => {
    await db.execute(sql`
      insert into movimiento (empresa_id, cuenta_id, fecha, monto, descripcion, hash_dedup, origen)
      values (${comercio}, '00000000-0000-4000-8000-000000000021', '2026-12-01', 10.00,
        'Ingreso de diciembre', 'evolucion-diciembre', 'manual')
    `);
    expect(
      await getEvolucionMensual(db, comercio, { desde: "2026-10-01", hasta: "2026-12-31" }),
    ).toEqual({
      estado: "ok",
      items: [
        {
          mes: "2026-10",
          ingresos: "1999999999999.98",
          egresos: "0.01",
          resultadoCaja: "1999999999999.97",
        },
        { mes: "2026-11", ingresos: "0.00", egresos: "0.00", resultadoCaja: "0.00" },
        { mes: "2026-12", ingresos: "10.00", egresos: "0.00", resultadoCaja: "10.00" },
      ],
    });
  });

  it("devuelve sin datos si el período no tiene filas para el indicador", async () => {
    const soloIngresos = { desde: "2026-10-01", hasta: "2026-10-02" };
    expect(await getGastosPorCategoria(db, taller, soloIngresos)).toEqual({
      estado: "sin_datos",
      items: [],
    });
    expect(await getGastosPorProveedor(db, taller, soloIngresos)).toEqual({
      estado: "sin_datos",
      items: [],
    });
    expect(await getEvolucionMensual(db, empresaVacia, octubre)).toEqual({
      estado: "ok",
      items: [{ mes: "2026-10", ingresos: "0.00", egresos: "0.00", resultadoCaja: "0.00" }],
    });
  });
});

it.each([
  { desde: "2026-2-01", hasta: "2026-03-01" },
  { desde: "2026-02-01", hasta: "2026-02-29" },
  { desde: "0000-01-01", hasta: "2026-01-01" },
  { desde: "2026-10-02", hasta: "2026-10-01" },
])("rechaza el rango inválido $desde .. $hasta antes de ejecutar SQL", async (rango) => {
  const dbSinConsultas: BaseCalculo = {
    execute() {
      throw new Error("la validación tiene que ocurrir antes de SQL");
    },
  };
  for (const consultar of [
    getResumenFinanciero,
    getGastosPorCategoria,
    getGastosPorProveedor,
    getEvolucionMensual,
  ]) {
    await expect(consultar(dbSinConsultas, taller, rango)).rejects.toThrow(RangeError);
  }
});

type NodoPlan = {
  "Index Name"?: string;
  Plans?: NodoPlan[];
};

function indicesDelPlan(nodo: NodoPlan): string[] {
  return [
    ...(nodo["Index Name"] ? [nodo["Index Name"]] : []),
    ...(nodo.Plans ?? []).flatMap(indicesDelPlan),
  ];
}

it("usa el índice de empresa y fecha para las cuatro consultas en un historial grande", async () => {
  // Mantiene el período de la demo intacto y le da al planificador un rango selectivo.
  await db.execute(sql`
    insert into movimiento (empresa_id, cuenta_id, fecha, monto, descripcion, hash_dedup, origen)
    select c.empresa_id, c.id, date '2025-01-01' + (n % 365), -1.00, 'Historial', 'explain-' || n, 'manual'
    from cuenta c cross join generate_series(1, 10000) as serie(n)
    where c.id in ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000021')
  `);
  await db.execute(sql`analyze movimiento`);
  await db.execute(sql`analyze cuenta`);

  let plan: NodoPlan | undefined;
  const dbConExplain: BaseCalculo = {
    async execute<Fila extends Record<string, unknown>>(consulta: SQL) {
      const { rows } = await db.execute<{ "QUERY PLAN": { Plan: NodoPlan }[] }>(sql`
        explain (analyze, buffers, format json) ${consulta}
      `);
      plan = rows[0]?.["QUERY PLAN"][0]?.Plan;
      return db.execute<Fila>(consulta);
    },
  };

  for (const consultar of [
    getResumenFinanciero,
    getGastosPorCategoria,
    getGastosPorProveedor,
    getEvolucionMensual,
  ]) {
    await consultar(dbConExplain, taller, octubre);
    if (!plan) throw new Error("falta el plan de la consulta");
    expect(indicesDelPlan(plan), consultar.name).toContain("movimiento_empresa_fecha_idx");
    if (process.env.HELPYME_EXPLAIN_CALCULO === "1") {
      process.stdout.write(`${consultar.name}\n${JSON.stringify(plan, null, 2)}\n`);
    }
  }
}, 15_000);
