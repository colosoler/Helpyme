import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { AppEnv, AppEnvAutenticado, Bindings, SesionVariables } from "../src/env";
import { requestContext } from "../src/middleware/request-context";

/**
 * Contrato del contexto autenticado (#15). Muestra cómo un módulo de `/v1` lee
 * `empresaId` y `usuarioId`. El middleware real, con la sesión de Better Auth,
 * llega en #15; acá una sesión falsa los deja en el contexto.
 */

const env = { ENVIRONMENT: "development", CORS_ALLOWED_ORIGINS: "" } as Bindings;

const sesionFalsa = createMiddleware<AppEnvAutenticado>(async (c, next) => {
  c.set("empresaId", "empresa-de-la-sesion");
  c.set("usuarioId", "usuario-de-la-sesion");
  await next();
});

describe("AppEnvAutenticado: la sesión (empresaId, usuarioId) en el contexto de /v1", () => {
  it("un módulo montado detrás del middleware de sesión lee empresaId y usuarioId con c.get", async () => {
    const modulo = new Hono<AppEnvAutenticado>().get("/yo", (c) =>
      c.json({ empresaId: c.get("empresaId"), usuarioId: c.get("usuarioId") }),
    );

    const app = new Hono<AppEnv>();
    app.use("*", requestContext);
    const v1 = new Hono<AppEnvAutenticado>();
    v1.use("*", sesionFalsa);
    v1.route("/", modulo);
    app.route("/v1", v1);

    const res = await app.request("/v1/yo", {}, env);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      empresaId: "empresa-de-la-sesion",
      usuarioId: "usuario-de-la-sesion",
    });
  });

  it("AppEnv (el de /health y /ready) no declara empresaId ni usuarioId; solo AppEnvAutenticado", () => {
    expectTypeOf<AppEnvAutenticado["Variables"]>().toExtend<SesionVariables>();
    expectTypeOf<AppEnv["Variables"]>().not.toHaveProperty("empresaId");
    expectTypeOf<AppEnv["Variables"]>().not.toHaveProperty("usuarioId");
  });
});
