import { describe, expect, it, vi } from "vitest";
import { enviarAuth } from "../src/lib/auth-client";

const responde = (status: number, body: string | null) =>
  vi.fn<typeof fetch>(async () => new Response(body, { status }));
const error = (status: number, code: string) =>
  responde(status, JSON.stringify({ code, message: "Some English message" }));

describe("enviarAuth", () => {
  it("manda los datos por el proxy /api/auth y devuelve null si salió bien", async () => {
    const pedir = responde(200, "{}");

    expect(await enviarAuth("/sign-in/email", { email: "a@b.com" }, pedir)).toBeNull();
    expect(pedir).toHaveBeenCalledWith(
      "/api/auth/sign-in/email",
      expect.objectContaining({ method: "POST", body: '{"email":"a@b.com"}' }),
    );
  });

  it.each([
    [401, "INVALID_EMAIL_OR_PASSWORD", /no son correctos/],
    [422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", /Ya hay una cuenta/],
    [403, "USER_DEACTIVATED", /usuario está dado de baja/],
    [403, "COMPANY_DEACTIVATED", /empresa está dada de baja/],
  ])("traduce %i %s", async (status, codigo, esperado) => {
    expect(await enviarAuth("/sign-in/email", {}, error(status, codigo))).toMatch(esperado);
  });

  it("un código desconocido da un mensaje general, nunca el original en inglés", async () => {
    const mensaje = await enviarAuth("/sign-in/email", {}, error(400, "SOMETHING_NEW"));

    expect(mensaje).toMatch(/Tuvimos un problema/);
  });

  it("avisa si hubo demasiados intentos", async () => {
    expect(await enviarAuth("/sign-in/email", {}, responde(429, "{}"))).toMatch(/Demasiados/);
  });

  it("si el registro falla con un 500 sin cuerpo, sugiere iniciar sesión (ADR-0017)", async () => {
    const pedir = responde(500, null);

    expect(await enviarAuth("/sign-up/email", {}, pedir)).toMatch(/iniciar sesión/);
    expect(await enviarAuth("/sign-in/email", {}, pedir)).toMatch(/Tuvimos un problema/);
  });

  it("sin conexión lo dice", async () => {
    const pedir = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await enviarAuth("/sign-in/email", {}, pedir)).toMatch(/conectarnos/);
  });
});
