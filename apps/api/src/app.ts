import { createDb } from "@helpyme/db";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { crearModeloGemini } from "./advisor/gemini";
import type { ModeloAsesor } from "./advisor/modelo";
import type { AppEnv, Bindings } from "./env";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { type DatabasePing, healthRoutes } from "./routes/health";

export interface AppDeps {
  pingDatabase: DatabasePing;
  /** Modelo del asesor; lo consume `POST /v1/chat` (#28). */
  crearModeloAsesor: (env: Bindings) => ModeloAsesor;
}

const defaultDeps: AppDeps = {
  pingDatabase: async (env) => {
    await createDb(env.DATABASE_URL).execute(sql`select 1`);
  },
  crearModeloAsesor: (env) => crearModeloGemini(env.GEMINI_API_KEY, env.GEMINI_MODEL),
};

/** Las dependencias externas se inyectan para poder testear sin red. */
export function createApp(deps: AppDeps = defaultDeps) {
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("*", corsMiddleware);

  app.route("/", healthRoutes(deps.pingDatabase));
  // Rutas de negocio (/v1) con middleware de autenticación: Checkpoint 2.

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
