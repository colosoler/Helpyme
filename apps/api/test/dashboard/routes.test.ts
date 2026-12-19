/// <reference types="node" />

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import type { BaseCalculo } from "../../src/calculation/finanzas";
import type { Bindings } from "../../src/env";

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
const env = { ENVIRONMENT: "development", CORS_ALLOWED_ORIGINS: "" } as Bindings;

// La sesión falsa sale de un header de test; en producción la resuelve Better Auth (#15).
const app = createApp({
  getDb: () => db,
  resolveSesion: async (req) => {
    const empresaId = req.headers.get("x-test-empresa");
    return empresaId ? { empresaId, usuarioId: "usuario-de-prueba" } : null;
  },
});

function get(ruta: string, empresaId: string | null = taller) {
  return app.request(ruta, { headers: empresaId ? { "x-test-empresa": empresaId } : {} }, env);
}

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

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const octubre = "desde=2026-10-01&hasta=2026-10-31";

describe("GET /v1/dashboard/resumen", () => {
  it("devuelve el resultado de caja y el contador de movimientos sin categoría", async () => {
    const res = await get(`/v1/dashboard/resumen?${octubre}`);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toMatchObject({
      estado: "ok",
      ingresos: "500.10",
      egresos: "120.40",
      resultadoCaja: "379.70",
      saldoConsolidado: "1539.95",
      movimientosSinCategoria: 3,
    });
  });

  it("cada empresa ve solo sus cifras", async () => {
    const res = await get(`/v1/dashboard/resumen?${octubre}`, comercio);

    expect(await res.json()).toMatchObject({
      ingresos: "1999999999999.98",
      egresos: "0.01",
      movimientosSinCategoria: 2,
    });
  });

  it("ignora un empresaId enviado por el cliente", async () => {
    const res = await get(`/v1/dashboard/resumen?${octubre}&empresaId=${comercio}`);

    expect(await res.json()).toMatchObject({ resultadoCaja: "379.70" });
  });
});

describe("GET /v1/dashboard/gastos-por-categoria", () => {
  it("agrupa los egresos del período, incluidos los sin categoría", async () => {
    const res = await get(`/v1/dashboard/gastos-por-categoria?${octubre}`);

    expect(await res.json()).toEqual({
      estado: "ok",
      items: [
        { id: "00000000-0000-4000-8000-000000000031", nombre: "Servicios", monto: "100.35" },
        { id: null, nombre: "sin categoría", monto: "10.15" },
        { id: "00000000-0000-4000-8000-000000000032", nombre: "Insumos", monto: "9.90" },
      ],
    });
  });

  it("no mezcla categorías de otra empresa", async () => {
    const res = await get(`/v1/dashboard/gastos-por-categoria?${octubre}`, comercio);

    expect(await res.json()).toEqual({
      estado: "ok",
      items: [
        {
          id: "00000000-0000-4000-8000-000000000033",
          nombre: "Gastos del comercio",
          monto: "0.01",
        },
      ],
    });
  });
});

describe("GET /v1/dashboard/evolucion", () => {
  it("devuelve un total por mes del período", async () => {
    const res = await get("/v1/dashboard/evolucion?desde=2026-10-01&hasta=2026-11-30");

    expect(await res.json()).toEqual({
      estado: "ok",
      items: [
        { mes: "2026-10", ingresos: "500.10", egresos: "120.40", resultadoCaja: "379.70" },
        { mes: "2026-11", ingresos: "25.05", egresos: "105.25", resultadoCaja: "-80.20" },
      ],
    });
  });
});

describe("validación y sesión", () => {
  it.each([
    ["sin parámetros", "/v1/dashboard/resumen"],
    ["fecha inexistente", "/v1/dashboard/evolucion?desde=2026-02-30&hasta=2026-03-31"],
    ["período invertido", "/v1/dashboard/gastos-por-categoria?desde=2026-11-01&hasta=2026-10-01"],
  ])("%s responde 400 validacion con requestId", async (_caso, ruta) => {
    const res = await get(ruta);
    const body = (await res.json()) as { details: { campos: unknown[] } };

    expect(res.status).toBe(400);
    expect(body).toMatchObject({ error: "validacion", requestId: expect.any(String) });
    expect(body.details.campos.length).toBeGreaterThan(0);
  });

  it("sin sesión responde 401 y no consulta la base", async () => {
    const getDb = vi.fn(() => db);
    const sinSesion = createApp({
      resolveSesion: async () => null,
      getDb,
    });
    const res = await sinSesion.request(`/v1/dashboard/resumen?${octubre}`, {}, env);

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "no_autenticado" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(getDb).not.toHaveBeenCalled();
  });
});
