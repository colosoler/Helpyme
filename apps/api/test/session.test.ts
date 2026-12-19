/// <reference types="node" />

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { type EscrituraAtomica, schema } from "@helpyme/db";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Hono } from "hono";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { configAuth, crearAuth } from "../src/auth";
import type { BaseCalculo } from "../src/calculation/finanzas";
import type { AppEnv, AppEnvAutenticado, Bindings } from "../src/env";
import { requestContext } from "../src/middleware/request-context";
import { requireSesion } from "../src/middleware/session";
import { repos } from "../src/repos";
import { crearResolveSesion } from "../src/resolve-session";

/**
 * De la cookie de Better Auth al `empresaId` del contexto (#15), sobre PGlite
 * y las migraciones reales. Las sesiones salen de registros de verdad.
 */

const ORIGEN_WEB = "http://localhost:3000";
const DIA = 24 * 60 * 60 * 1000;

const env = {
  ENVIRONMENT: "development",
  CORS_ALLOWED_ORIGINS: ORIGEN_WEB,
  DATABASE_URL: "postgresql://no-se-usa-en-tests",
  BETTER_AUTH_SECRET: "secreto-de-test-que-no-se-usa-en-ningun-entorno",
  BETTER_AUTH_URL: "http://localhost:8787",
} as Bindings;

const cliente = new PGlite();
const db = drizzle({ client: cliente, schema });

// PGlite no tiene `db.batch`: ver auth.test.ts.
const escrituraAtomica: EscrituraAtomica = async (armar) => {
  await db.transaction(async (tx) => {
    for (const escritura of armar(tx)) await escritura;
  });
};

// Los tipos de PGlite no encajan con los de `BaseCalculo`, aunque `execute` sí.
const base = db as unknown as BaseCalculo;

const auth = (bindings: Bindings) => crearAuth(db, escrituraAtomica, configAuth(bindings));
const resolveSesion = crearResolveSesion(auth, () => db);
const app = createApp({ auth, resolveSesion, getDb: () => base });

/** Un módulo mínimo detrás del middleware real, para ver qué llega al contexto. */
const sonda = new Hono<AppEnv>();
sonda.use("*", requestContext);
sonda.route(
  "/v1",
  new Hono<AppEnvAutenticado>()
    .use("*", requireSesion(resolveSesion))
    .get("/yo", (c) => c.json({ empresaId: c.get("empresaId"), usuarioId: c.get("usuarioId") }))
    // A propósito sin validar: pasa el body entero, como lo haría un descuido.
    .post("/contactos", async (c) => {
      const [creado] = await repos(db, c.get("empresaId")).contactos.crear(await c.req.json());
      return c.json(creado, 201);
    }),
);

beforeAll(async () => {
  const migrationsFolder = fileURLToPath(new URL("../../../packages/db/drizzle", import.meta.url));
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
});

function post(ruta: string, body: unknown, cookie = "") {
  return app.request(
    `/api/auth${ruta}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGEN_WEB, cookie },
      body: JSON.stringify(body),
    },
    env,
  );
}

let contador = 0;
/** Registra un usuario con su empresa y devuelve su cookie y sus ids. */
async function registrar() {
  contador += 1;
  const email = `sesion${contador}@test.helpyme.local`;
  const res = await post("/sign-up/email", { email, password: "una-clave-larga", name: "Ana" });
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const [fila] = await db
    .select({ usuarioId: schema.usuario.id, empresaId: schema.membresia.empresaId })
    .from(schema.usuario)
    .innerJoin(schema.membresia, eq(schema.membresia.usuarioId, schema.usuario.id))
    .where(eq(schema.usuario.email, email));
  if (!fila) throw new Error("el registro no creó la membresía");
  return { cookie, email, ...fila };
}

const yo = (cookie = "") => sonda.request("/v1/yo", { headers: { cookie } }, env);

async function esperar401(res: Response) {
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "no_autenticado", requestId: expect.any(String) });
}

describe("sesión válida", () => {
  it("deja en el contexto la empresa activa y el usuario de la sesión", async () => {
    const ana = await registrar();
    const beto = await registrar();

    const deAna = await yo(ana.cookie);
    const deBeto = await yo(beto.cookie);

    expect(await deAna.json()).toEqual({ empresaId: ana.empresaId, usuarioId: ana.usuarioId });
    expect(await deBeto.json()).toEqual({ empresaId: beto.empresaId, usuarioId: beto.usuarioId });
  });

  it("ignora un empresaId ajeno en el body: la fila queda en la empresa de la sesión", async () => {
    const ana = await registrar();
    const beto = await registrar();

    const res = await sonda.request(
      `/v1/contactos?empresaId=${beto.empresaId}`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ana.cookie },
        body: JSON.stringify({ empresaId: beto.empresaId, nombre: "Proveedor", tipo: "proveedor" }),
      },
      env,
    );

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ empresaId: ana.empresaId });
    expect(await repos(db, beto.empresaId).contactos.listar()).toEqual([]);
  });

  it("no renueva la sesión: la cookie renovada no llegaría al navegador", async () => {
    const ana = await registrar();
    // Le quedan 2 de 7 días: Better Auth la renovaría en /api/auth/get-session.
    const vence = new Date(Date.now() + 2 * DIA);
    const deAna = eq(schema.sesion.usuarioId, ana.usuarioId);
    await db.update(schema.sesion).set({ expiresAt: vence }).where(deAna);

    expect((await yo(ana.cookie)).status).toBe(200);

    const [sesion] = await db.select().from(schema.sesion).where(deAna);
    expect(sesion?.expiresAt).toEqual(vence);
  });
});

describe("GET /v1/sesion", () => {
  const sesionDe = (cookie = "") => app.request("/v1/sesion", { headers: { cookie } }, env);

  it("devuelve los nombres del usuario y de la empresa de la sesión", async () => {
    const ana = await registrar();
    await registrar();
    await db
      .update(schema.empresa)
      .set({ nombre: "Taller Ana" })
      .where(eq(schema.empresa.id, ana.empresaId));

    const res = await sesionDe(ana.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      usuario: { nombre: "Ana", email: ana.email },
      empresa: { nombre: "Taller Ana" },
    });
  });

  it("da 401 con una baja posterior al login, aunque Better Auth conserve la sesión", async () => {
    const ana = await registrar();
    await db
      .update(schema.usuario)
      .set({ deletedAt: new Date() })
      .where(eq(schema.usuario.id, ana.usuarioId));

    const deBetterAuth = await app.request(
      "/api/auth/get-session",
      { headers: { cookie: ana.cookie } },
      env,
    );

    expect(await deBetterAuth.json()).not.toBeNull();
    await esperar401(await sesionDe(ana.cookie));
  });
});

describe("401 no_autenticado", () => {
  it("sin cookie, o con una cookie inventada", async () => {
    await esperar401(await yo());
    await esperar401(await yo("__Secure-better-auth.session_token=inventado.firma"));
  });

  it("después del logout, aunque se reenvíe la cookie vieja", async () => {
    const ana = await registrar();
    expect((await post("/sign-out", {}, ana.cookie)).status).toBe(200);

    await esperar401(await yo(ana.cookie));
  });

  it("con la sesión vencida", async () => {
    const ana = await registrar();
    await db
      .update(schema.sesion)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.sesion.usuarioId, ana.usuarioId));

    await esperar401(await yo(ana.cookie));
  });

  it("si la membresía ya no existe", async () => {
    const ana = await registrar();
    await db.delete(schema.membresia).where(eq(schema.membresia.usuarioId, ana.usuarioId));

    await esperar401(await yo(ana.cookie));
  });

  it("si la empresa activa es una a la que el usuario no pertenece", async () => {
    const ana = await registrar();
    const beto = await registrar();
    await db
      .update(schema.sesion)
      .set({ empresaActivaId: beto.empresaId })
      .where(eq(schema.sesion.usuarioId, ana.usuarioId));

    await esperar401(await yo(ana.cookie));
  });

  it("si la sesión no tiene empresa activa", async () => {
    const ana = await registrar();
    await db
      .update(schema.sesion)
      .set({ empresaActivaId: null })
      .where(eq(schema.sesion.usuarioId, ana.usuarioId));

    await esperar401(await yo(ana.cookie));
  });

  it("si el usuario está dado de baja", async () => {
    const ana = await registrar();
    await db
      .update(schema.usuario)
      .set({ deletedAt: new Date() })
      .where(eq(schema.usuario.id, ana.usuarioId));

    await esperar401(await yo(ana.cookie));
  });

  it("si la empresa está dada de baja", async () => {
    const ana = await registrar();
    await db
      .update(schema.empresa)
      .set({ deletedAt: new Date() })
      .where(eq(schema.empresa.id, ana.empresaId));

    await esperar401(await yo(ana.cookie));
  });

  it("en cualquier ruta de /v1 de la app, también en una que no existe", async () => {
    await esperar401(await app.request("/v1/dashboard/resumen", {}, env));
    await esperar401(await app.request("/v1/no-existe", {}, env));
  });
});

describe("Cache-Control: no-store (ADR-0011)", () => {
  const cacheDe = (res: Response) => res.headers.get("Cache-Control");

  it("en autenticación, sin perder las cookies de la respuesta", async () => {
    const credenciales = { email: "cache@test.helpyme.local", password: "una-clave-larga" };
    const registro = await post("/sign-up/email", { ...credenciales, name: "Ana" });
    const rechazado = await post("/sign-in/email", { ...credenciales, password: "otra-clave" });
    const sesion = await app.request("/api/auth/get-session", {}, env);

    expect(registro.headers.getSetCookie().join()).toMatch(/session_token=/);
    expect(rechazado.status).toBe(401);
    expect([registro, rechazado, sesion].map(cacheDe)).toEqual(Array(3).fill("no-store"));
  });

  it("en /v1, tanto en un 200 como en un 400, un 401, un 404 y un 500", async () => {
    const { cookie } = await registrar();
    const conBase = createApp({ auth, resolveSesion, getDb: () => base });
    const rota = createApp({
      resolveSesion: async () => {
        throw new Error("la base no responde");
      },
    });
    const periodo = "desde=2026-10-01&hasta=2026-10-31";
    const pedir = (a: typeof app, ruta: string) => a.request(ruta, { headers: { cookie } }, env);

    const respuestas = [
      await pedir(conBase, `/v1/dashboard/resumen?${periodo}`),
      await pedir(conBase, "/v1/dashboard/resumen"),
      await conBase.request("/v1/dashboard/resumen", {}, env),
      await pedir(conBase, "/v1/no-existe"),
      await pedir(rota, "/v1/dashboard/resumen"),
    ];

    expect(respuestas.map((r) => r.status)).toEqual([200, 400, 401, 404, 500]);
    expect(respuestas.map(cacheDe)).toEqual(Array(5).fill("no-store"));
  });
});
