import { describe, expect, it, vi } from "vitest";
import { consultarSesion } from "../src/lib/consultar-sesion";

const URL_API = "http://api.test";
const COOKIE = "__Secure-better-auth.session_token=abc.firma";
const sesion = {
  usuario: { nombre: "Ana", email: "ana@empresa.com" },
  empresa: { nombre: "Ana SA" },
};

const responde = (status: number, body?: unknown) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("consultarSesion", () => {
  it("le pasa la cookie al Worker, sin caché, y devuelve la sesión", async () => {
    const pedir = responde(200, sesion);

    expect(await consultarSesion(URL_API, COOKIE, pedir)).toEqual(sesion);
    expect(pedir).toHaveBeenCalledWith(`${URL_API}/v1/sesion`, {
      headers: { cookie: COOKIE },
      cache: "no-store",
    });
  });

  it("sin cookie de sesión no llama a la API", async () => {
    const pedir = responde(200, sesion);

    expect(await consultarSesion(URL_API, null, pedir)).toBeNull();
    expect(await consultarSesion(URL_API, "tema=oscuro", pedir)).toBeNull();
    expect(pedir).not.toHaveBeenCalled();
  });

  it("un 401 es no tener sesión", async () => {
    expect(await consultarSesion(URL_API, COOKIE, responde(401, {}))).toBeNull();
  });

  it("una falla de la API no se confunde con no tener sesión", async () => {
    await expect(consultarSesion(URL_API, COOKIE, responde(500, {}))).rejects.toThrow("500");
    await expect(consultarSesion(undefined, COOKIE, responde(200, sesion))).rejects.toThrow(
      "URL de la API",
    );
  });
});
