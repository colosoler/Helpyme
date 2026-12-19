import { createDb, escrituraAtomicaNeon } from "@helpyme/db";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { type Auth, configAuth, crearAuth } from "./auth";
import type { AppEnv, AppEnvAutenticado, Bindings } from "./env";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { noStore } from "./middleware/no-store";
import { requestContext } from "./middleware/request-context";
import { requireSesion, type ResolveSesion } from "./middleware/session";
import { categoriasRoutes, cuentasRoutes, type GetReposDeCuentas } from "./modules/accounts/routes";
import { dashboardRoutes, type GetBaseCalculo } from "./modules/dashboard/routes";
import { repos } from "./repos";
import { crearResolveSesion } from "./resolve-session";
import { type DatabasePing, healthRoutes } from "./routes/health";

export interface AppDeps {
  pingDatabase: DatabasePing;
  /** Arma Better Auth para un request; los tests lo arman sobre PGlite. */
  auth: (env: Bindings) => Auth;
  getDb: GetBaseCalculo;
  getRepos: GetReposDeCuentas;
  resolveSesion: ResolveSesion;
}

const authDelWorker = (env: Bindings): Auth => {
  const config = configAuth(env);
  const db = createDb(env.DATABASE_URL);
  return crearAuth(db, escrituraAtomicaNeon(db), config);
};

const defaultDeps: AppDeps = {
  pingDatabase: async (env) => {
    await createDb(env.DATABASE_URL).execute(sql`select 1`);
  },
  auth: authDelWorker,
  getDb: (env) => createDb(env.DATABASE_URL),
  getRepos: (env, empresaId) => repos(createDb(env.DATABASE_URL), empresaId),
  resolveSesion: crearResolveSesion(authDelWorker, (env) => createDb(env.DATABASE_URL)),
};

/** Las dependencias externas se inyectan para poder testear sin red. */
export function createApp(overrides: Partial<AppDeps> = {}) {
  const deps: AppDeps = { ...defaultDeps, ...overrides };
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("*", corsMiddleware);

  app.route("/", healthRoutes(deps.pingDatabase));

  app.use("/api/auth/*", noStore);
  app.use("/v1/*", noStore);

  // SPIKE #14: Better Auth atiende /api/auth/* (ADR-0011: la web lo reenvía).
  app.on(["GET", "POST"], "/api/auth/*", (c) => deps.auth(c.env).handler(c.req.raw));

  // Todo /v1 exige sesión: los módulos se montan en `v1`, nunca en `app`.
  const v1 = new Hono<AppEnvAutenticado>();
  v1.use("*", requireSesion(deps.resolveSesion));
  v1.route("/cuentas", cuentasRoutes(deps.getRepos));
  v1.route("/categorias", categoriasRoutes(deps.getRepos));
  v1.route("/dashboard", dashboardRoutes(deps.getDb));
  app.route("/v1", v1);

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
