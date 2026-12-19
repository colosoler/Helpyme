/** Llamadas del navegador a Better Auth, por el proxy /api/auth (ADR-0011). */

const SIN_CONEXION = "No pudimos conectarnos. Revisá tu conexión y volvé a intentar.";
const ERROR_GENERAL = "Tuvimos un problema. Volvé a intentar en unos minutos.";
const EMAIL_REGISTRADO = "Ya hay una cuenta con ese email. Iniciá sesión.";

/** Códigos de Better Auth, más los dos nuestros de bajas (02-arquitectura-api §2.1). */
const MENSAJES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "El email o la contraseña no son correctos.",
  INVALID_EMAIL: "El email no es válido.",
  PASSWORD_TOO_SHORT: "La contraseña es demasiado corta.",
  PASSWORD_TOO_LONG: "La contraseña es demasiado larga.",
  USER_ALREADY_EXISTS: EMAIL_REGISTRADO,
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: EMAIL_REGISTRADO,
  USER_DEACTIVATED: "Tu usuario está dado de baja.",
  COMPANY_DEACTIVATED: "Tu empresa está dada de baja.",
};

export type RutaAuth = "/sign-up/email" | "/sign-in/email" | "/sign-out";

/** Nunca muestra el mensaje original: Better Auth los manda en inglés. */
function mensajeDeError(ruta: RutaAuth, status: number, codigo?: string): string {
  const conocido = codigo && MENSAJES[codigo];
  if (conocido) return conocido;
  if (status === 429) return "Demasiados intentos. Esperá un minuto y volvé a probar.";
  // El usuario pudo quedar creado sin su empresa: el login la crea (ADR-0017).
  if (ruta === "/sign-up/email" && status >= 500) {
    return "No pudimos terminar el registro. Probá iniciar sesión con ese email y contraseña; si no funciona, volvé a registrarte.";
  }
  return ERROR_GENERAL;
}

/** Devuelve el mensaje de error para mostrar, o null si salió bien. */
export async function enviarAuth(
  ruta: RutaAuth,
  datos: Record<string, unknown> = {},
  pedir: typeof fetch = fetch,
): Promise<string | null> {
  let res: Response;
  try {
    res = await pedir(`/api/auth${ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
    });
  } catch {
    return SIN_CONEXION;
  }
  if (res.ok) return null;
  // El 500 de un registro fallido llega sin cuerpo.
  const cuerpo = (await res.json().catch(() => null)) as { code?: string } | null;
  return mensajeDeError(ruta, res.status, cuerpo?.code);
}
