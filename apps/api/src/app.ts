import { createDb, escrituraAtomicaNeon } from "@helpyme/db";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { type Auth, configAuth, crearAuth } from "./auth";
import type { AppEnv, Bindings } from "./env";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { type DatabasePing, healthRoutes } from "./routes/health";

export interface AppDeps {
  pingDatabase: DatabasePing;
  /** Arma Better Auth para un request; los tests lo arman sobre PGlite. */
  auth: (env: Bindings) => Auth;
}

const defaultDeps: AppDeps = {
  pingDatabase: async (env) => {
    await createDb(env.DATABASE_URL).execute(sql`select 1`);
  },
  auth: (env) => {
    const config = configAuth(env);
    const db = createDb(env.DATABASE_URL);
    return crearAuth(db, escrituraAtomicaNeon(db), config);
  },
};

/** Las dependencias externas se inyectan para poder testear sin red. */
export function createApp(overrides: Partial<AppDeps> = {}) {
  const deps: AppDeps = { ...defaultDeps, ...overrides };
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("*", corsMiddleware);

  app.route("/", healthRoutes(deps.pingDatabase));

  // SPIKE #14: Better Auth atiende /api/auth/* (ADR-0011: la web lo reenvía).
  app.on(["GET", "POST"], "/api/auth/*", (c) => deps.auth(c.env).handler(c.req.raw));

  // Rutas de negocio (/v1) con middleware de autenticación: Checkpoint 2.

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
