import { createDb } from "@helpyme/db";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { crearAuth } from "./auth";
import type { AppEnv } from "./env";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { type DatabasePing, healthRoutes } from "./routes/health";

export interface AppDeps {
  pingDatabase: DatabasePing;
}

const defaultDeps: AppDeps = {
  pingDatabase: async (env) => {
    await createDb(env.DATABASE_URL).execute(sql`select 1`);
  },
};

/** Las dependencias externas se inyectan para poder testear sin red. */
export function createApp(deps: AppDeps = defaultDeps) {
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("*", corsMiddleware);

  app.route("/", healthRoutes(deps.pingDatabase));

  // SPIKE #14: Better Auth atiende /api/auth/* (ADR-0011: la web lo reenvía).
  app.on(["GET", "POST"], "/api/auth/*", (c) => {
    if (!c.env.BETTER_AUTH_SECRET || !c.env.BETTER_AUTH_URL) {
      throw new Error("Falta BETTER_AUTH_SECRET o BETTER_AUTH_URL");
    }
    const auth = crearAuth(createDb(c.env.DATABASE_URL), {
      BETTER_AUTH_SECRET: c.env.BETTER_AUTH_SECRET,
      BETTER_AUTH_URL: c.env.BETTER_AUTH_URL,
      trustedOrigins: c.env.CORS_ALLOWED_ORIGINS.split(",")
        .map((o) => o.trim())
        .filter(Boolean),
    });
    return auth.handler(c.req.raw);
  });

  // Rutas de negocio (/v1) con middleware de autenticación: Checkpoint 2.

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
