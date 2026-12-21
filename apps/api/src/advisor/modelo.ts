import type { AdvisorToolDefinition } from "@helpyme/shared";

/**
 * Interfaz propia del modelo del asesor (06-seguridad §6): el orquestador no
 * conoce al proveedor, y los tests usan un modelo falso. Los contenidos tienen
 * la forma de la API de Gemini (ADR-0010) para no convertirlos en cada turno.
 */
export interface LlamadaFuncion {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface Parte {
  text?: string;
  functionCall?: LlamadaFuncion;
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
  /** Otros campos del proveedor (como `thoughtSignature`) viajan intactos. */
  [campo: string]: unknown;
}

export interface Contenido {
  role: "user" | "model";
  parts: Parte[];
}

export interface PedidoModelo {
  sistema: string;
  contenidos: Contenido[];
  herramientas: readonly AdvisorToolDefinition[];
}

export interface ModeloAsesor {
  /** Devuelve el contenido del primer candidato, o `undefined` si no hubo. */
  generar(pedido: PedidoModelo): Promise<Contenido | undefined>;
}

/** Respuesta HTTP no exitosa del proveedor: `429`, `5xx`, etc. */
export class ErrorProveedor extends Error {
  constructor(readonly estado: number) {
    super(`El proveedor del modelo respondió ${estado}`);
    this.name = "ErrorProveedor";
  }
}
