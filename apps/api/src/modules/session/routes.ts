import { Hono } from "hono";
import type { AppEnvAutenticado } from "../../env";
import { noEncontrado } from "../../lib/errors";
import type { GetBaseCalculo } from "../dashboard/routes";
import { leerSesion } from "./repo";

/**
 * Con esto la web decide si hay sesión. Pasa por el mismo middleware que el
 * resto de /v1, así que una baja también da 401 acá; `/api/auth/get-session`
 * no la ve, y usarlo haría un bucle entre el login y el panel.
 */
export function sesionRoutes(getDb: GetBaseCalculo) {
  return new Hono<AppEnvAutenticado>().get("/", async (c) => {
    const sesion = await leerSesion(getDb(c.env), {
      empresaId: c.get("empresaId"),
      usuarioId: c.get("usuarioId"),
    });
    if (!sesion) throw noEncontrado();
    return c.json(sesion);
  });
}
