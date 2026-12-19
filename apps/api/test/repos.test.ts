/// <reference types="node" />

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { schema } from "@helpyme/db";
import { asc, getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import { type Repos, repos } from "../src/repos";

/** Los repos atados a una empresa (#15, 02-arquitectura-api §2.1), sobre PGlite. */

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";

const consultas: { texto: string; params: unknown[] }[] = [];
const cliente = new PGlite();
const db = drizzle({
  client: cliente,
  schema,
  logger: { logQuery: (texto, params) => consultas.push({ texto, params }) },
});
const deA = repos(db, A);
const deB = repos(db, B);

beforeAll(async () => {
  const migrationsFolder = fileURLToPath(new URL("../../../packages/db/drizzle", import.meta.url));
  await migrate(db, { migrationsFolder });
  await db.insert(schema.empresa).values([
    { id: A, nombre: "Empresa A" },
    { id: B, nombre: "Empresa B" },
  ]);
}, 30_000);

afterAll(async () => {
  await cliente.close();
});

beforeEach(async () => {
  await db.delete(schema.categoria);
  consultas.length = 0;
});

async function crearCategoria(r: Repos, nombre: string) {
  const [fila] = await r.categorias.crear({ nombre, tipo: "egreso" });
  if (!fila) throw new Error("no se creó la categoría");
  return fila;
}

describe("cobertura", () => {
  it("hay un repo por cada tabla con empresa_id, salvo las que maneja Better Auth", async () => {
    const conEmpresa = Object.values(schema)
      .filter((t) => is(t, PgTable) && "empresaId" in t)
      .map((t) => getTableName(t as PgTable));
    await Promise.all(Object.values(deA).map((r) => r.listar()));
    const conRepo = consultas.map((c) => /from "(\w+)"/.exec(c.texto)?.[1]);

    expect([...conRepo, "membresia", "invitacion"].sort()).toEqual(conEmpresa.sort());
  });

  it.each(Object.entries(deA))(
    "%s: leer por id, listar y borrar filtran por empresa_id",
    async (_nombre, repo) => {
      await repo.listar();
      await repo.obtener(INEXISTENTE);
      await repo.eliminar(INEXISTENTE);

      expect(consultas).toHaveLength(3);
      for (const { texto, params } of consultas) {
        expect(texto).toMatch(/where .*"empresa_id" = \$1/);
        expect(params[0]).toBe(A);
      }
    },
  );
});

describe("lecturas", () => {
  it("listar devuelve solo las filas de la empresa", async () => {
    await crearCategoria(deA, "Alquiler");
    await crearCategoria(deB, "Sueldos");

    expect((await deA.categorias.listar()).map((c) => c.nombre)).toEqual(["Alquiler"]);
  });

  it("listar suma el filtro, el orden y el límite pedidos", async () => {
    for (const nombre of ["Luz", "Alquiler", "Gas"]) await crearCategoria(deA, nombre);

    const filas = await deA.categorias.listar({
      donde: sql`${schema.categoria.nombre} <> 'Alquiler'`,
      orden: [asc(schema.categoria.nombre)],
      limite: 1,
    });

    expect(filas.map((c) => c.nombre)).toEqual(["Gas"]);
  });

  it("un `or` escrito a mano en el filtro no deja ver filas de otra empresa", async () => {
    await crearCategoria(deA, "Alquiler");
    await crearCategoria(deB, "Sueldos");

    const filas = await deA.categorias.listar({ donde: sql`false or true` });

    expect(filas.map((c) => c.nombre)).toEqual(["Alquiler"]);
  });

  it("obtener no encuentra una fila de otra empresa", async () => {
    const ajena = await crearCategoria(deB, "Sueldos");

    expect(await deA.categorias.obtener(ajena.id)).toBeUndefined();
    expect(await deB.categorias.obtener(ajena.id)).toEqual(ajena);
  });
});

describe("escrituras", () => {
  it("crear pisa un empresaId ajeno que venga en los datos", async () => {
    const delCliente = { nombre: "Alquiler", tipo: "egreso" as const, empresaId: B };

    const [creada] = await deA.categorias.crear(delCliente);

    expect(creada?.empresaId).toBe(A);
    expect(await deB.categorias.listar()).toEqual([]);
  });

  it("actualizar y eliminar no tocan una fila de otra empresa y no devuelven nada", async () => {
    const ajena = await crearCategoria(deB, "Sueldos");

    expect(await deA.categorias.actualizar(ajena.id, { nombre: "Robada" })).toEqual([]);
    expect(await deA.categorias.eliminar(ajena.id)).toEqual([]);
    expect(await deB.categorias.obtener(ajena.id)).toEqual(ajena);
  });

  it("actualizar no mueve una fila a otra empresa ni le cambia el id", async () => {
    const propia = await crearCategoria(deA, "Alquiler");
    const delCliente = { nombre: "Alquiler local", empresaId: B, id: INEXISTENTE };

    const [cambiada] = await deA.categorias.actualizar(propia.id, delCliente);

    expect(cambiada).toEqual({ ...propia, nombre: "Alquiler local" });
  });

  it("eliminar borra la fila propia y la devuelve", async () => {
    const propia = await crearCategoria(deA, "Alquiler");

    expect(await deA.categorias.eliminar(propia.id)).toEqual([propia]);
    expect(await deA.categorias.listar()).toEqual([]);
  });

  it("funciona sobre una transacción: si falla, no queda nada", async () => {
    const intento = db.transaction(async (tx) => {
      await repos(tx, A).categorias.crear({ nombre: "Alquiler", tipo: "egreso" });
      throw new Error("falla simulada");
    });

    await expect(intento).rejects.toThrow("falla simulada");
    expect(await deA.categorias.listar()).toEqual([]);
  });
});

describe("tipos", () => {
  it("cada repo tiene los tipos de su tabla y no admite empresaId", () => {
    type Categorias = Repos["categorias"];
    type Nueva = Parameters<Categorias["crear"]>[0];
    type Cambios = Parameters<Categorias["actualizar"]>[1];

    expectTypeOf<Awaited<ReturnType<Categorias["listar"]>>>().toEqualTypeOf<
      (typeof schema.categoria.$inferSelect)[]
    >();
    expectTypeOf<Nueva["tipo"]>().toEqualTypeOf<"ingreso" | "egreso">();
    expectTypeOf<Nueva>().not.toHaveProperty("empresaId");
    expectTypeOf<Cambios>().not.toHaveProperty("empresaId");
    expectTypeOf<Cambios>().not.toHaveProperty("id");
  });
});
