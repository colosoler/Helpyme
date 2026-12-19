import type { ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../env";
import { ErrorDominio } from "../lib/errors";

/**
 * Códigos de las `HTTPException` que lanza Hono (un JSON mal formado, por
 * ejemplo). Su `message` es texto libre, así que no sirve como código.
 */
const CODIGO_POR_STATUS: Record<number, string> = {
  400: "validacion",
  401: "no_autenticado",
  403: "sin_permiso",
  404: "no_encontrado",
  429: "limite_alcanzado",
};

/**
 * Manejador de errores centralizado. El detalle queda en el log, asociado al
 * requestId; al cliente nunca le llega el stack ni el mensaje interno.
 */
export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  const requestId = c.get("requestId");

  if (err instanceof ErrorDominio) {
    return c.json(
      {
        error: err.codigo,
        message: err.message || undefined,
        details: err.details,
        requestId,
      },
      err.status,
    );
  }

  if (err instanceof HTTPException) {
    return c.json({ error: CODIGO_POR_STATUS[err.status] ?? "error_http", requestId }, err.status);
  }

  c.get("logger")?.error("unhandled_error", {
    error: err.name,
    message: err.message,
    stack: err.stack,
  });
  return c.json({ error: "error_interno", requestId }, 500);
};

export const notFoundHandler: NotFoundHandler<AppEnv> = (c) =>
  c.json({ error: "no_encontrado", requestId: c.get("requestId") }, 404);
