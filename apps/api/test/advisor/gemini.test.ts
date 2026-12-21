import { afterEach, describe, expect, it, vi } from "vitest";
import { crearModeloGemini } from "../../src/advisor/gemini";
import { ErrorProveedor } from "../../src/advisor/modelo";
import { HERRAMIENTAS_DECLARADAS } from "../../src/advisor/orquestador";

const pedido = { sistema: "sistema", contenidos: [], herramientas: HERRAMIENTAS_DECLARADAS };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cliente de Gemini", () => {
  it("manda las declaraciones en modo VALIDATED y la API key en un header, no en la URL", async () => {
    const contenido = { role: "model", parts: [{ text: "hola" }] };
    const fetch = vi.fn(async () => Response.json({ candidates: [{ content: contenido }] }));
    vi.stubGlobal("fetch", fetch);

    expect(await crearModeloGemini("clave", "gemini-3.8-flash").generar(pedido)).toEqual(contenido);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
    );
    expect(init.headers).toMatchObject({ "x-goog-api-key": "clave" });
    expect(JSON.parse(init.body as string)).toEqual({
      systemInstruction: { parts: [{ text: "sistema" }] },
      contents: [],
      tools: [{ functionDeclarations: HERRAMIENTAS_DECLARADAS }],
      toolConfig: { functionCallingConfig: { mode: "VALIDATED" } },
    });
  });

  it("una respuesta no exitosa se convierte en ErrorProveedor con el estado", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 429 }));

    await expect(crearModeloGemini("clave", "m").generar(pedido)).rejects.toEqual(
      new ErrorProveedor(429),
    );
  });

  it("sin API key falla antes de llamar a la red", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await expect(crearModeloGemini(undefined, "m").generar(pedido)).rejects.toThrow(
      "GEMINI_API_KEY",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
