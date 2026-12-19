import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Error de una regla del dominio. Lo lanzan los services y el manejador
 * central lo traduce a HTTP (02-arquitectura-api §5). `codigo` es estable: el
 * frontend lo usa en un `switch`. `message` se muestra al usuario.
 */
export class ErrorDominio extends Error {
  override name = "ErrorDominio";

  constructor(
    readonly codigo: string,
    readonly status: ContentfulStatusCode,
    message?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/**
 * El recurso no existe o es de otra empresa. La respuesta es la misma en los
 * dos casos, para no confirmar que el recurso ajeno exista.
 */
export const noEncontrado = (message?: string) => new ErrorDominio("no_encontrado", 404, message);
