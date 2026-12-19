import { type Sesion, sesionSchema } from "@helpyme/shared";

/**
 * Pregunta al Worker de quién es la cookie. Devuelve null si no hay sesión
 * válida; si la API falla lanza un error, para no mostrar el login como si la
 * sesión se hubiera cerrado.
 */
export async function consultarSesion(
  url: string | undefined,
  cookie: string | null,
  pedir: typeof fetch = fetch,
): Promise<Sesion | null> {
  if (!cookie?.includes("session_token=")) return null;
  if (!url) throw new Error("Falta configurar la URL de la API");

  const res = await pedir(`${url}/v1/sesion`, { headers: { cookie }, cache: "no-store" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`La API respondió ${res.status} al consultar la sesión`);
  return sesionSchema.parse(await res.json());
}
