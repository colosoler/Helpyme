import { type DbBase, schema } from "@helpyme/db";
import { and, eq, isNull } from "drizzle-orm";
import type { Auth } from "./auth";
import type { Bindings } from "./env";
import type { ResolveSesion } from "./middleware/session";

const { empresa, membresia, usuario } = schema;

/**
 * Resuelve de qué empresa y de qué usuario es un request, a partir de la
 * sesión de Better Auth (ADR-0012 §3).
 *
 * La organización activa es un dato guardado en la sesión y puede quedar
 * vieja: en cada request se comprueba que la membresía siga existiendo y que
 * ni el usuario ni la empresa estén dados de baja. Better Auth no conoce
 * `deleted_at`. Si algo no se cumple, es como no tener sesión.
 */
export function crearResolveSesion(
  getAuth: (env: Bindings) => Auth,
  getDb: (env: Bindings) => DbBase,
): ResolveSesion {
  return async (req, env) => {
    const sesion = await getAuth(env).api.getSession({
      headers: req.headers,
      // Renovar la sesión también renueva la cookie, y desde acá ese
      // `Set-Cookie` no llega al navegador. La renueva /api/auth/get-session.
      query: { disableRefresh: true },
    });
    const empresaId = sesion?.session.activeOrganizationId;
    if (!sesion || !empresaId) return null;

    const [vigente] = await getDb(env)
      .select({ empresaId: membresia.empresaId, usuarioId: membresia.usuarioId })
      .from(membresia)
      .innerJoin(usuario, and(eq(usuario.id, membresia.usuarioId), isNull(usuario.deletedAt)))
      .innerJoin(empresa, and(eq(empresa.id, membresia.empresaId), isNull(empresa.deletedAt)))
      .where(and(eq(membresia.usuarioId, sesion.user.id), eq(membresia.empresaId, empresaId)))
      .limit(1);
    return vigente ?? null;
  };
}
