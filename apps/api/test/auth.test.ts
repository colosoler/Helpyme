/// <reference types="node" />

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { type EscrituraAtomica, schema } from "@helpyme/db";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { configAuth, crearAuth } from "../src/auth";
import type { Bindings } from "../src/env";

/**
 * Registro, login y sesión de punta a punta por la app de Hono, con Better
 * Auth sobre PGlite y las migraciones reales (#14).
 *
 * PGlite no es el driver de producción: no tiene `db.batch`, así que las
 * escrituras atómicas del registro corren en una transacción. Lo que se prueba
 * es nuestro mapeo y nuestros hooks, no el driver HTTP de Neon.
 */

const ORIGEN_WEB = "http://localhost:3000";

const env = {
  ENVIRONMENT: "development",
  CORS_ALLOWED_ORIGINS: ORIGEN_WEB,
  DATABASE_URL: "postgresql://no-se-usa-en-tests",
  BETTER_AUTH_SECRET: "secreto-de-test-que-no-se-usa-en-ningun-entorno",
  BETTER_AUTH_URL: "http://localhost:8787",
} as Bindings;

const cliente = new PGlite();
const db = drizzle({ client: cliente, schema });

/** Con `true`, la próxima escritura atómica falla después de su primera sentencia. */
let fallarProximaEscritura = false;

const escrituraAtomicaPglite: EscrituraAtomica = async (armar) => {
  const fallar = fallarProximaEscritura;
  fallarProximaEscritura = false;
  await db.transaction(async (tx) => {
    for (const [i, escritura] of armar(tx).entries()) {
      await escritura;
      if (fallar && i === 0) throw new Error("falla simulada de la base");
    }
  });
};

const app = createApp({
  pingDatabase: async () => {},
  auth: (bindings) => crearAuth(db, escrituraAtomicaPglite, configAuth(bindings)),
});

let logs: string[] = [];

beforeAll(async () => {
  const migrationsFolder = fileURLToPath(new URL("../../../packages/db/drizzle", import.meta.url));
  await migrate(db, { migrationsFolder });
}, 30_000);

afterAll(async () => {
  await cliente.close();
});

beforeEach(() => {
  logs = [];
  const capturar = (...args: unknown[]) => {
    logs.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  };
  for (const nivel of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, nivel).mockImplementation(capturar);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  fallarProximaEscritura = false;
});

let contador = 0;
function emailNuevo() {
  contador += 1;
  return `usuario${contador}@test.helpyme.local`;
}

/** POST a una ruta de auth como lo haría el navegador desde la web. */
function post(ruta: string, body: unknown, cookie?: string) {
  return app.request(
    `/api/auth${ruta}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGEN_WEB,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

function getSesion(cookie?: string) {
  return app.request(
    "/api/auth/get-session",
    { headers: { origin: ORIGEN_WEB, ...(cookie ? { cookie } : {}) } },
    env,
  );
}

/** Los `Set-Cookie` de la respuesta, convertidos al header `Cookie` del siguiente request. */
function cookieDe(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

function cookieDeSesion(res: Response): string | undefined {
  return res.headers.getSetCookie().find((c) => /session_token=/.test(c));
}

async function registrar(email: string, password: string, nombreEmpresa?: string) {
  const res = await post("/sign-up/email", {
    email,
    password,
    name: "Ana Pérez",
    ...(nombreEmpresa ? { nombreEmpresa } : {}),
  });
  expect(res.status).toBe(200);
  return res;
}

async function contarEmpresas() {
  return (await db.select({ id: schema.empresa.id }).from(schema.empresa)).length;
}

async function usuarioPorEmail(email: string) {
  const [usuario] = await db.select().from(schema.usuario).where(eq(schema.usuario.email, email));
  return usuario;
}

async function membresiasDe(email: string) {
  return db
    .select({ empresaId: schema.membresia.empresaId })
    .from(schema.membresia)
    .innerJoin(schema.usuario, eq(schema.usuario.id, schema.membresia.usuarioId))
    .where(eq(schema.usuario.email, email));
}

async function empresaDe(email: string) {
  const [fila] = await db
    .select({ empresa: schema.empresa, rol: schema.membresia.rol })
    .from(schema.usuario)
    .innerJoin(schema.membresia, eq(schema.membresia.usuarioId, schema.usuario.id))
    .innerJoin(schema.empresa, eq(schema.empresa.id, schema.membresia.empresaId))
    .where(eq(schema.usuario.email, email));
  return fila;
}

describe("registro", () => {
  it("crea el usuario, su empresa y la membresía owner, y deja la empresa activa en la sesión", async () => {
    const email = emailNuevo();
    const res = await registrar(email, "una-clave-larga-1", "Taller Ana SRL");

    const fila = await empresaDe(email);
    expect(fila).toMatchObject({ rol: "owner", empresa: { nombre: "Taller Ana SRL" } });

    const sesion = await getSesion(cookieDe(res));
    expect(sesion.status).toBe(200);
    expect(await sesion.json()).toMatchObject({
      user: { email },
      session: { activeOrganizationId: fila?.empresa.id },
    });
  });

  it("sin nombre de empresa, usa el nombre del usuario", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1");

    expect(await empresaDe(email)).toMatchObject({ empresa: { nombre: "Ana Pérez" } });
  });

  it("la cookie de sesión es HttpOnly, Secure y SameSite=Lax", async () => {
    const res = await registrar(emailNuevo(), "una-clave-larga-1");

    const cookie = cookieDeSesion(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
  });

  it("no guarda la contraseña en claro", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1");

    const cuentas = await db
      .select({ password: schema.cuentaAcceso.password })
      .from(schema.cuentaAcceso)
      .innerJoin(schema.usuario, eq(schema.usuario.id, schema.cuentaAcceso.usuarioId))
      .where(eq(schema.usuario.email, email));
    expect(cuentas).toHaveLength(1);
    expect(cuentas[0]?.password).toBeTruthy();
    expect(cuentas[0]?.password).not.toContain("una-clave-larga-1");
  });

  it("un email ya registrado no crea otro usuario ni otra empresa", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1");
    const empresasAntes = (await db.select().from(schema.empresa)).length;

    const res = await post("/sign-up/email", {
      email,
      password: "otra-clave-larga-2",
      name: "Otra",
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await db.select().from(schema.empresa)).length).toBe(empresasAntes);
  });
});

describe("login", () => {
  it("con la contraseña correcta abre una sesión con la empresa activa", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1", "Comercio Ana");
    const fila = await empresaDe(email);

    const res = await post("/sign-in/email", { email, password: "una-clave-larga-1" });

    expect(res.status).toBe(200);
    expect(cookieDeSesion(res)).toBeDefined();
    const sesion = await getSesion(cookieDe(res));
    expect(await sesion.json()).toMatchObject({
      session: { activeOrganizationId: fila?.empresa.id },
    });
  });

  it("con la contraseña incorrecta responde 401 y no abre sesión", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1");

    const res = await post("/sign-in/email", { email, password: "clave-equivocada" });

    expect(res.status).toBe(401);
    expect(cookieDeSesion(res)).toBeUndefined();
  });

  it("un email inexistente responde igual que una contraseña incorrecta", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1");

    const malaClave = await post("/sign-in/email", { email, password: "clave-equivocada" });
    const inexistente = await post("/sign-in/email", {
      email: "nadie@test.helpyme.local",
      password: "clave-equivocada",
    });

    expect(inexistente.status).toBe(malaClave.status);
    expect(await inexistente.json()).toEqual(await malaClave.json());
  });

  it("el logout invalida la sesión", async () => {
    const res = await registrar(emailNuevo(), "una-clave-larga-1");
    const cookie = cookieDe(res);

    expect((await post("/sign-out", {}, cookie)).status).toBe(200);
    expect(await (await getSesion(cookie)).json()).toBeNull();
  });
});

describe("usuario sin empresa", () => {
  it("el registro crea una sola empresa", async () => {
    const antes = await contarEmpresas();
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1", "Única SA");

    expect(await contarEmpresas()).toBe(antes + 1);
    expect(await membresiasDe(email)).toHaveLength(1);
  });

  it("un login normal no crea otra empresa", async () => {
    const email = emailNuevo();
    await registrar(email, "una-clave-larga-1");
    const antes = await contarEmpresas();

    await post("/sign-in/email", { email, password: "una-clave-larga-1" });
    await post("/sign-in/email", { email, password: "una-clave-larga-1" });

    expect(await contarEmpresas()).toBe(antes);
    expect(await membresiasDe(email)).toHaveLength(1);
  });

  it("si el alta de la empresa falla, el registro responde error sin dejar una empresa a medias", async () => {
    const antes = await contarEmpresas();
    const email = emailNuevo();
    fallarProximaEscritura = true;

    const res = await post("/sign-up/email", {
      email,
      password: "una-clave-larga-1",
      name: "Ana Pérez",
      nombreEmpresa: "Empresa Fallida",
    });

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(cookieDeSesion(res)).toBeUndefined();
    // Better Auth ya insertó el usuario, sin transacción: queda sin empresa.
    expect(await usuarioPorEmail(email)).toBeDefined();
    expect(await membresiasDe(email)).toHaveLength(0);
    expect(await contarEmpresas()).toBe(antes);
  });

  it("el login siguiente le crea la empresa con su nombre y la deja activa", async () => {
    const email = emailNuevo();
    fallarProximaEscritura = true;
    await post("/sign-up/email", { email, password: "una-clave-larga-1", name: "Ana Pérez" });
    expect(await membresiasDe(email)).toHaveLength(0);

    const res = await post("/sign-in/email", { email, password: "una-clave-larga-1" });

    expect(res.status).toBe(200);
    const fila = await empresaDe(email);
    expect(fila).toMatchObject({ rol: "owner", empresa: { nombre: "Ana Pérez" } });
    expect(await (await getSesion(cookieDe(res))).json()).toMatchObject({
      session: { activeOrganizationId: fila?.empresa.id },
    });
  });

  it("si la reparación falla, el login responde error y el siguiente la vuelve a intentar", async () => {
    const email = emailNuevo();
    fallarProximaEscritura = true;
    await post("/sign-up/email", { email, password: "una-clave-larga-1", name: "Ana Pérez" });

    fallarProximaEscritura = true;
    const fallido = await post("/sign-in/email", { email, password: "una-clave-larga-1" });
    expect(fallido.status).toBeGreaterThanOrEqual(500);
    expect(cookieDeSesion(fallido)).toBeUndefined();

    const res = await post("/sign-in/email", { email, password: "una-clave-larga-1" });
    expect(res.status).toBe(200);
    expect(await membresiasDe(email)).toHaveLength(1);
  });
});

describe("sin sesión", () => {
  it("get-session sin cookie no devuelve sesión", async () => {
    const res = await getSesion();

    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });

  it("una cookie inventada no devuelve sesión", async () => {
    const res = await getSesion("better-auth.session_token=inventado.firma");

    expect(await res.json()).toBeNull();
  });
});

describe("logs", () => {
  it("ni contraseñas, ni tokens, ni cookies aparecen en los logs", async () => {
    const email = emailNuevo();
    const registro = await registrar(email, "una-clave-larga-1");
    const login = await post("/sign-in/email", { email, password: "una-clave-larga-1" });
    await post("/sign-in/email", { email, password: "clave-equivocada" });
    await getSesion(cookieDe(login));

    const secretos = [
      "una-clave-larga-1",
      "clave-equivocada",
      env.BETTER_AUTH_SECRET as string,
      ...[registro, login].flatMap((r) =>
        r.headers.getSetCookie().map((c) => c.split(";")[0]?.split("=").slice(1).join("=") ?? ""),
      ),
    ].filter((s) => s.length > 0);

    expect(logs.length).toBeGreaterThan(0);
    const todo = logs.join("\n");
    for (const secreto of secretos) expect(todo).not.toContain(secreto);
    // El token puede aparecer url-encodeado en una cookie.
    for (const secreto of secretos) expect(todo).not.toContain(encodeURIComponent(secreto));
  });
});
