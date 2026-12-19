/// <reference types="node" />

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { type EscrituraAtomica, schema } from "@helpyme/db";
import type { Categoria, Cuenta } from "@helpyme/shared";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { configAuth, crearAuth } from "../../src/auth";
import type { Bindings } from "../../src/env";
import { CATEGORIAS_POR_DEFECTO } from "../../src/modules/accounts/defaults";
import { crearCategoria, renombrarCategoria } from "../../src/modules/accounts/service";
import { repos } from "../../src/repos";
import { crearResolveSesion } from "../../src/resolve-session";

/**
 * Cuentas y categorías (#18) con la sesión real de Better Auth, sobre PGlite y
 * las migraciones reales. Cada test registra sus propias empresas.
 */

const ORIGEN_WEB = "http://localhost:3000";
const CLAVE = "una-clave-larga";
const INEXISTENTE = "00000000-0000-4000-8000-0000000000ff";
const UUID = expect.stringMatching(/^[0-9a-f-]{36}$/);

const env = {
  ENVIRONMENT: "development",
  CORS_ALLOWED_ORIGINS: ORIGEN_WEB,
  DATABASE_URL: "postgresql://no-se-usa-en-tests",
  BETTER_AUTH_SECRET: "secreto-de-test-que-no-se-usa-en-ningun-entorno",
  BETTER_AUTH_URL: "http://localhost:8787",
} as Bindings;

const cliente = new PGlite();
const db = drizzle({ client: cliente, schema });

/** Con un número, la próxima escritura atómica falla después de esa cantidad de sentencias. */
let fallarDespuesDe: number | undefined;

// PGlite no tiene `db.batch`: ver auth.test.ts.
const escrituraAtomica: EscrituraAtomica = async (armar) => {
  const limite = fallarDespuesDe;
  fallarDespuesDe = undefined;
  await db.transaction(async (tx) => {
    for (const [i, escritura] of armar(tx).entries()) {
      if (i === limite) throw new Error("falla simulada de la base");
      await escritura;
    }
  });
};

const auth = (bindings: Bindings) => crearAuth(db, escrituraAtomica, configAuth(bindings));
const app = createApp({
  auth,
  resolveSesion: crearResolveSesion(auth, () => db),
  getRepos: (_env, empresaId) => repos(db, empresaId),
});

beforeAll(async () => {
  const migrationsFolder = fileURLToPath(
    new URL("../../../../packages/db/drizzle", import.meta.url),
  );
  await migrate(db, { migrationsFolder });
}, 30_000);

afterAll(async () => {
  await cliente.close();
});

beforeEach(() => {
  for (const nivel of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, nivel).mockImplementation(() => {});
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  fallarDespuesDe = undefined;
});

function pedir(method: string, ruta: string, cookie = "", body?: unknown) {
  return app.request(
    ruta,
    {
      method,
      headers: { "content-type": "application/json", origin: ORIGEN_WEB, cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

let contador = 0;
const emailNuevo = () => `cuentas${++contador}@test.helpyme.local`;

const cookieDe = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** Registra un usuario con su empresa y devuelve su cookie. */
async function registrar(email = emailNuevo()) {
  const body = { email, password: CLAVE, name: "Ana", nombreEmpresa: "Ana SA" };
  const res = await pedir("POST", "/api/auth/sign-up/email", "", body);
  expect(res.status).toBe(200);
  return cookieDe(res);
}

async function items<T>(ruta: string, cookie: string): Promise<T[]> {
  const res = await pedir("GET", ruta, cookie);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { items: T[]; siguienteCursor: null };
  expect(body.siguienteCursor).toBeNull();
  return body.items;
}
const cuentasDe = (cookie: string) => items<Cuenta>("/v1/cuentas", cookie);
const categoriasDe = (cookie: string) => items<Categoria>("/v1/categorias", cookie);

async function crear<T>(ruta: string, cookie: string, body: unknown): Promise<T> {
  const res = await pedir("POST", ruta, cookie, body);
  expect(res.status).toBe(201);
  return (await res.json()) as T;
}

async function esperarError(res: Response, status: number, error: string) {
  expect(res.status).toBe(status);
  expect(await res.json()).toMatchObject({ error, requestId: expect.any(String) });
}

const empresasYMembresias = async () => [
  await db.$count(schema.empresa),
  await db.$count(schema.membresia),
];

describe("valores por defecto al crear la empresa", () => {
  it("el registro deja una cuenta sin saldo declarado y las categorías base", async () => {
    const ana = await registrar();

    expect(await cuentasDe(ana)).toEqual([
      {
        id: UUID,
        nombre: "Cuenta principal",
        tipo: "banco",
        saldoInicial: null,
        fechaSaldoInicial: null,
      },
    ]);
    const categorias = await categoriasDe(ana);
    for (const tipo of ["ingreso", "egreso"] as const) {
      const nombres = categorias.filter((c) => c.tipo === tipo).map((c) => c.nombre);
      expect(nombres.sort()).toEqual([...CATEGORIAS_POR_DEFECTO[tipo]].sort());
    }
  });

  it("un login posterior no los duplica", async () => {
    const email = emailNuevo();
    const ana = await registrar(email);
    const antes = [await cuentasDe(ana), await categoriasDe(ana)];

    const login = await pedir("POST", "/api/auth/sign-in/email", "", { email, password: CLAVE });
    const otra = cookieDe(login);

    expect([await cuentasDe(otra), await categoriasDe(otra)]).toEqual(antes);
  });

  it.each([2, 3])(
    "si el alta falla después de %i escrituras no queda nada, y el login crea todo",
    async (cantidad) => {
      const email = emailNuevo();
      const antes = await empresasYMembresias();
      fallarDespuesDe = cantidad;
      const registro = { email, password: CLAVE, name: "Ana" };
      const fallido = await pedir("POST", "/api/auth/sign-up/email", "", registro);
      expect(fallido.status).toBeGreaterThanOrEqual(500);
      expect(await empresasYMembresias()).toEqual(antes);

      const login = await pedir("POST", "/api/auth/sign-in/email", "", { email, password: CLAVE });

      expect(login.status).toBe(200);
      expect(await cuentasDe(cookieDe(login))).toHaveLength(1);
      expect(await categoriasDe(cookieDe(login))).toHaveLength(
        CATEGORIAS_POR_DEFECTO.ingreso.length + CATEGORIAS_POR_DEFECTO.egreso.length,
      );
    },
  );

  it("Better Auth no crea empresas por su cuenta: nacerían sin estos valores", async () => {
    const ana = await registrar();
    const antes = await empresasYMembresias();

    const res = await pedir("POST", "/api/auth/organization/create", ana, {
      name: "Otra SA",
      slug: "otra-sa",
    });

    expect(res.status).toBe(403);
    expect(await empresasYMembresias()).toEqual(antes);
  });

  it("Better Auth no borra la empresa ni le quita la membresía", async () => {
    const ana = await registrar();
    const sesion = await (await pedir("GET", "/api/auth/get-session", ana)).json();
    const organizationId = (sesion as { session: { activeOrganizationId: string } }).session
      .activeOrganizationId;

    const res = await pedir("POST", "/api/auth/organization/delete", ana, { organizationId });

    expect(res.status).toBe(404);
    expect(await cuentasDe(ana)).toHaveLength(1);
  });
});

describe("/v1/cuentas", () => {
  it("crea una cuenta con saldo inicial y la lista después de la existente", async () => {
    const ana = await registrar();
    const datos = {
      nombre: "Caja chica",
      tipo: "efectivo",
      saldoInicial: "1520.50",
      fechaSaldoInicial: "2026-12-01",
    };

    const creada = await crear<Cuenta>("/v1/cuentas", ana, datos);

    expect(creada).toEqual({ id: UUID, ...datos });
    expect((await cuentasDe(ana)).map((c) => c.nombre)).toEqual(["Cuenta principal", "Caja chica"]);
  });

  it("una entrada inválida da 400 con el campo y no crea nada", async () => {
    const ana = await registrar();

    const res = await pedir("POST", "/v1/cuentas", ana, {
      nombre: "Banco",
      tipo: "banco",
      saldoInicial: "10.00",
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: "validacion",
      details: { campos: [{ campo: "fechaSaldoInicial" }] },
    });
    expect(await cuentasDe(ana)).toHaveLength(1);
  });
});

describe("/v1/categorias", () => {
  it("crea una categoría", async () => {
    const ana = await registrar();
    const datos = { nombre: "Capacitación", tipo: "egreso" };

    const creada = await crear<Categoria>("/v1/categorias", ana, datos);

    expect(creada).toEqual({ id: UUID, ...datos });
    expect(await categoriasDe(ana)).toContainEqual(creada);
  });

  it.each([
    ["igual", "Alquiler", "egreso"],
    ["con otras mayúsculas y espacios", "  ALQUILER ", "egreso"],
    ["con tilde y otras mayúsculas", "MERCADERÍA E INSUMOS", "egreso"],
    ["del otro tipo", "Alquiler", "ingreso"],
  ])("un nombre repetido da 409: %s", async (_caso, nombre, tipo) => {
    const ana = await registrar();
    const antes = await categoriasDe(ana);

    const res = await pedir("POST", "/v1/categorias", ana, { nombre, tipo });

    await esperarError(res, 409, "categoria_repetida");
    expect(await categoriasDe(ana)).toEqual(antes);
  });

  it("si otro pedido gana la carrera, el índice único también da 409", async () => {
    const ana = await registrar();
    const luz = await crear<Categoria>("/v1/categorias", ana, { nombre: "Luz", tipo: "egreso" });
    const [fila] = await db.select().from(schema.categoria).where(eq(schema.categoria.id, luz.id));
    const reales = repos(db, fila?.empresaId as string);
    // La búsqueda previa no ve nada, como si la otra categoría entrara justo después.
    const r = { ...reales, categorias: { ...reales.categorias, conNombre: async () => [] } };
    const repetida = { codigo: "categoria_repetida", status: 409 };

    await expect(crearCategoria(r, { nombre: "Alquiler", tipo: "egreso" })).rejects.toMatchObject(
      repetida,
    );
    await expect(renombrarCategoria(r, luz.id, { nombre: "Alquiler" })).rejects.toMatchObject(
      repetida,
    );
  });

  it("renombra una categoría, también si solo cambian las mayúsculas", async () => {
    const ana = await registrar();
    const { id } = await crear<Categoria>("/v1/categorias", ana, { nombre: "luz", tipo: "egreso" });

    const res = await pedir("PATCH", `/v1/categorias/${id}`, ana, { nombre: "Luz" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, nombre: "Luz", tipo: "egreso" });
    expect(await categoriasDe(ana)).toContainEqual({ id, nombre: "Luz", tipo: "egreso" });
  });

  it("renombrar con el nombre de otra da 409 y no la cambia", async () => {
    const ana = await registrar();
    const luz = await crear<Categoria>("/v1/categorias", ana, { nombre: "Luz", tipo: "egreso" });

    const res = await pedir("PATCH", `/v1/categorias/${luz.id}`, ana, { nombre: "alquiler" });

    await esperarError(res, 409, "categoria_repetida");
    expect(await categoriasDe(ana)).toContainEqual(luz);
  });

  it("no permite cambiar el tipo, y un id mal formado da 400", async () => {
    const ana = await registrar();
    const luz = await crear<Categoria>("/v1/categorias", ana, { nombre: "Luz", tipo: "egreso" });
    const cambios = { nombre: "Luz", tipo: "ingreso" };

    await esperarError(
      await pedir("PATCH", `/v1/categorias/${luz.id}`, ana, cambios),
      400,
      "validacion",
    );
    await esperarError(
      await pedir("PATCH", "/v1/categorias/no-es-uuid", ana, { nombre: "Luz" }),
      400,
      "validacion",
    );
    expect(await categoriasDe(ana)).toContainEqual(luz);
  });
});

describe("aislamiento entre empresas", () => {
  it("una empresa no ve las cuentas ni las categorías de otra", async () => {
    const ana = await registrar();
    const beto = await registrar();
    const antes = [await cuentasDe(beto), await categoriasDe(beto)];

    const cuenta = await crear<Cuenta>("/v1/cuentas", ana, { nombre: "De Ana", tipo: "banco" });
    const categoria = { nombre: "Solo de Ana", tipo: "egreso" };
    await crear<Categoria>("/v1/categorias", ana, categoria);

    expect(await cuentasDe(ana)).toContainEqual(cuenta);
    expect([await cuentasDe(beto), await categoriasDe(beto)]).toEqual(antes);
    // El nombre es único por empresa, no en todo el sistema.
    await crear<Categoria>("/v1/categorias", beto, categoria);
  });

  it("renombrar una categoría ajena da 404, igual que una inexistente, y no la toca", async () => {
    const ana = await registrar();
    const beto = await registrar();
    const deBeto = (await categoriasDe(beto))[0] as Categoria;

    for (const id of [deBeto.id, INEXISTENTE]) {
      // «Alquiler» ya existe en Ana: el 404 va antes que el 409.
      for (const nombre of ["Robada", "Alquiler"]) {
        const res = await pedir("PATCH", `/v1/categorias/${id}`, ana, { nombre });
        await esperarError(res, 404, "no_encontrado");
      }
    }
    expect(await categoriasDe(beto)).toContainEqual(deBeto);
  });

  it("ignora un empresaId enviado por el cliente", async () => {
    const ana = await registrar();
    const beto = await registrar();
    const [membresia] = await db
      .select({ empresaId: schema.membresia.empresaId })
      .from(schema.membresia)
      .innerJoin(schema.usuario, eq(schema.usuario.id, schema.membresia.usuarioId))
      .where(eq(schema.usuario.email, `cuentas${contador}@test.helpyme.local`));
    const empresaId = membresia?.empresaId;
    expect(empresaId).toBeDefined();

    await crear(`/v1/cuentas?empresaId=${empresaId}`, ana, {
      empresaId,
      nombre: "Intrusa",
      tipo: "banco",
    });

    expect((await cuentasDe(beto)).map((c) => c.nombre)).not.toContain("Intrusa");
    expect((await cuentasDe(ana)).map((c) => c.nombre)).toContain("Intrusa");
  });

  it.each([
    ["GET", "/v1/cuentas"],
    ["POST", "/v1/cuentas"],
    ["GET", "/v1/categorias"],
    ["POST", "/v1/categorias"],
    ["PATCH", `/v1/categorias/${INEXISTENTE}`],
  ])("sin sesión da 401: %s %s", async (method, ruta) => {
    const body = method === "GET" ? undefined : { nombre: "X", tipo: "banco" };
    await esperarError(await pedir(method, ruta, "", body), 401, "no_autenticado");
  });
});
