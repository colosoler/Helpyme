import { createDb } from "@helpyme/db";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "./env";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { requireEmpresa, type ResolveEmpresaId } from "./middleware/session";
import { dashboardRoutes, type GetBaseCalculo } from "./modules/dashboard/routes";
import { type DatabasePing, healthRoutes } from "./routes/health";

export interface AppDeps {
  pingDatabase: DatabasePing;
  getDb: GetBaseCalculo;
  resolveEmpresaId: ResolveEmpresaId;
}

const defaultDeps: AppDeps = {
  pingDatabase: async (env) => {
    await createDb(env.DATABASE_URL).execute(sql`select 1`);
  },
  getDb: (env) => createDb(env.DATABASE_URL),
  // shortcut: sin Better Auth (#14, #15) no hay sesión y todo /v1 responde 401; #15 reemplaza esta función.
  resolveEmpresaId: async () => null,
};

/** Las dependencias externas se inyectan para poder testear sin red. */
export function createApp(overrides: Partial<AppDeps> = {}) {
  const deps = { ...defaultDeps, ...overrides };
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("*", corsMiddleware);

  app.route("/", healthRoutes(deps.pingDatabase));

  app.use("/v1/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  app.use("/v1/*", requireEmpresa(deps.resolveEmpresaId));
  app.route("/v1/dashboard", dashboardRoutes(deps.getDb));

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
