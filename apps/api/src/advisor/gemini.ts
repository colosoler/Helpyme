import { ADVISOR_TOOL_CONFIG } from "@helpyme/shared";
import { type Contenido, ErrorProveedor, type ModeloAsesor } from "./modelo";

const TIMEOUT_MS = 30_000;

/** Cliente de la API REST de Gemini. Sin reintentos: un fallo degrada el turno. */
export function crearModeloGemini(apiKey: string | undefined, modelo: string): ModeloAsesor {
  return {
    async generar({ sistema, contenidos, herramientas }) {
      if (!apiKey) throw new Error("GEMINI_API_KEY no está configurada");
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sistema }] },
            contents: contenidos,
            tools: [{ functionDeclarations: herramientas }],
            toolConfig: ADVISOR_TOOL_CONFIG,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!res.ok) throw new ErrorProveedor(res.status);
      const cuerpo = (await res.json()) as { candidates?: { content?: Contenido }[] };
      return cuerpo.candidates?.[0]?.content;
    },
  };
}
