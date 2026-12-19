import { createMiddleware } from "hono/factory";

/**
 * La web llega a la API por el rewrite de Vercel: sin esto, su CDN podría
 * guardar una respuesta con datos de un usuario y servírsela a otro (ADR-0011).
 */
export const noStore = createMiddleware(async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});
