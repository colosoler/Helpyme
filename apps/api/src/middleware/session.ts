import { createMiddleware } from "hono/factory";
import type { AppEnvAutenticado, Bindings, SesionVariables } from "../env";

/** Devuelve la sesión del request (empresa activa y usuario), o null si no hay sesión. */
export type ResolveSesion = (req: Request, env: Bindings) => Promise<SesionVariables | null>;

/**
 * Deja en el contexto el `empresaId` y el `usuarioId` de la sesión: ninguna
 * ruta los lee del request. Sin sesión responde 401 `no_autenticado`.
 */
export function requireSesion(resolveSesion: ResolveSesion) {
  return createMiddleware<AppEnvAutenticado>(async (c, next) => {
    const sesion = await resolveSesion(c.req.raw, c.env);
    if (!sesion) {
      return c.json({ error: "no_autenticado", requestId: c.get("requestId") }, 401);
    }
    c.set("empresaId", sesion.empresaId);
    c.set("usuarioId", sesion.usuarioId);
    await next();
  });
}
