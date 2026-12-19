import { errorApiSchema } from "@helpyme/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv, Bindings } from "../src/env";
import { ErrorDominio, noEncontrado } from "../src/lib/errors";
import { errorHandler, notFoundHandler } from "../src/middleware/error-handler";
import { requestContext } from "../src/middleware/request-context";

const env = { ENVIRONMENT: "development", CORS_ALLOWED_ORIGINS: "" } as Bindings;

/** Respuesta de la API cuando un handler lanza `error`. */
async function alLanzar(error: Error) {
  const app = new Hono<AppEnv>();
  app.use("*", requestContext);
  app.get("/", () => {
    throw error;
  });
  app.onError(errorHandler);
  app.notFound(notFoundHandler);
  const res = await app.request("/", {}, env);
  return { status: res.status, body: errorApiSchema.parse(await res.json()) };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("manejador de errores (02-arquitectura-api §5)", () => {
  it("un error de dominio sale con su código, su mensaje y su detalle", async () => {
    const error = new ErrorDominio("import_no_confirmable", 409, "El import ya se confirmó.", {
      estado: "confirmado",
    });

    expect(await alLanzar(error)).toEqual({
      status: 409,
      body: {
        error: "import_no_confirmable",
        message: "El import ya se confirmó.",
        details: { estado: "confirmado" },
        requestId: expect.any(String),
      },
    });
  });

  it("noEncontrado() responde igual que una ruta inexistente", async () => {
    expect(await alLanzar(noEncontrado())).toEqual({
      status: 404,
      body: { error: "no_encontrado", requestId: expect.any(String) },
    });
  });

  it("una HTTPException usa un código estable, no su mensaje", async () => {
    const { status, body } = await alLanzar(
      new HTTPException(400, { message: "Malformed JSON in request body" }),
    );

    expect(status).toBe(400);
    expect(body).toEqual({ error: "validacion", requestId: expect.any(String) });
  });

  it("un error inesperado responde 500 sin filtrar el detalle", async () => {
    const { status, body } = await alLanzar(new Error("password=secreta"));

    expect(status).toBe(500);
    expect(body).toEqual({ error: "error_interno", requestId: expect.any(String) });
  });
});
