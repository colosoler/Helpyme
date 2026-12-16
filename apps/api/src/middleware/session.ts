import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";

/** Devuelve la empresa de la sesión del request, o null si no hay sesión. */
export type ResolveEmpresaId = (c: Context<AppEnv>) => Promise<string | null>;

/**
 * Deja en el contexto el `empresaId` de la sesión: ninguna ruta lo lee del
 * request. Sin sesión responde 401 `no_autenticado`.
 */
export function requireEmpresa(resolveEmpresaId: ResolveEmpresaId) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const empresaId = await resolveEmpresaId(c);
    if (!empresaId) {
      return c.json({ error: "no_autenticado", requestId: c.get("requestId") }, 401);
    }
    c.set("empresaId", empresaId);
    await next();
  });
}
