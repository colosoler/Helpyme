import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import {
  ErrorProveedor,
  type Contenido,
  type ModeloAsesor,
  type PedidoModelo,
} from "../../src/advisor/modelo";
import {
  HERRAMIENTAS_DECLARADAS,
  MAX_ITERACIONES,
  RESPUESTA_DEGRADADA,
  responderTurno,
  SYSTEM_PROMPT,
} from "../../src/advisor/orquestador";
import type { BaseCalculo } from "../../src/calculation/finanzas";
import type { Logger } from "../../src/lib/logger";

const empresaSesion = "00000000-0000-4000-8000-000000000001";
const empresaAjena = "00000000-0000-4000-8000-000000000002";
const octubre = { desde: "2026-10-01", hasta: "2026-10-31" };

/** Base falsa: registra los parámetros de cada consulta y no devuelve filas de gastos. */
function baseFalsa() {
  const dialecto = new PgDialect();
  const consultas: unknown[][] = [];
  const db: BaseCalculo = {
    async execute<Fila extends Record<string, unknown>>(consulta: SQL) {
      consultas.push(dialecto.sqlToQuery(consulta).params);
      return { rows: [] as Fila[] };
    },
  };
  return { db, consultas };
}

/** Modelo falso que responde en orden y guarda una copia de cada pedido. */
function modeloFalso(...respuestas: (Contenido | Error)[]) {
  const pedidos: PedidoModelo[] = [];
  const modelo: ModeloAsesor = {
    async generar(pedido) {
      pedidos.push(structuredClone(pedido));
      const r = respuestas.shift();
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return { modelo, pedidos };
}

const llamada = (name: string, args: Record<string, unknown>, id = name) => ({
  role: "model" as const,
  parts: [{ functionCall: { id, name, args } }],
});
const texto = (t: string): Contenido => ({ role: "model", parts: [{ text: t }] });

function loggerFalso(): Logger {
  const l: Logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: () => l,
  };
  return l;
}

const turno = (modelo: ModeloAsesor, db: BaseCalculo, logger = loggerFalso()) => ({
  modelo,
  db,
  logger,
  empresaId: empresaSesion,
  historial: [],
  mensaje: "¿por qué gané menos este mes?",
  hoy: "2026-12-20",
});

describe("orquestador del asesor", () => {
  it("el cálculo recibe el empresaId de la sesión aunque el modelo pida otro", async () => {
    const { db, consultas } = baseFalsa();
    const { modelo, pedidos } = modeloFalso(
      // Dos llamadas en paralelo: una intenta colar otra empresa, la otra es válida.
      {
        role: "model",
        parts: [
          {
            functionCall: {
              id: "a",
              name: "getGastosPorCategoria",
              args: { ...octubre, empresaId: empresaAjena },
            },
          },
          { functionCall: { id: "b", name: "getGastosPorProveedor", args: octubre } },
        ],
      },
      texto("No hay gastos en octubre."),
    );

    const respuesta = await responderTurno(turno(modelo, db));

    expect(respuesta).toMatchObject({ texto: "No hay gastos en octubre.", degradada: false });
    expect(consultas).toHaveLength(1);
    expect(consultas[0]).toContain(empresaSesion);
    expect(consultas.flat()).not.toContain(empresaAjena);

    const devuelto = pedidos[1]!.contenidos.at(-1)!.parts.map((p) => p.functionResponse);
    expect(devuelto[0]).toMatchObject({
      id: "a",
      response: { error: expect.stringContaining("inválidos") },
    });
    expect(devuelto[1]).toMatchObject({ id: "b", response: { output: { estado: "sin_datos" } } });
    expect(respuesta.llamadas).toEqual([
      {
        nombre: "getGastosPorCategoria",
        args: { ...octubre, empresaId: empresaAjena },
        error: expect.any(String),
      },
      { nombre: "getGastosPorProveedor", args: octubre },
    ]);
  });

  it("un argumento inválido vuelve al modelo como error y no se ejecuta", async () => {
    const { db, consultas } = baseFalsa();
    const { modelo, pedidos } = modeloFalso(
      llamada("getResumenFinanciero", { desde: "2026-10-31", hasta: "2026-10-01" }),
      texto("¿Qué período querés ver?"),
    );

    await responderTurno(turno(modelo, db));

    expect(consultas).toHaveLength(0);
    expect(pedidos[1]!.contenidos.at(-1)!.parts[0]!.functionResponse!.response).toEqual({
      error: expect.stringContaining("desde debe ser anterior o igual a hasta"),
    });
  });

  it("solo declara las herramientas implementadas y rechaza las demás", async () => {
    expect(HERRAMIENTAS_DECLARADAS.map((t) => t.name)).toEqual([
      "getResumenFinanciero",
      "getGastosPorCategoria",
      "getGastosPorProveedor",
    ]);
    const { db, consultas } = baseFalsa();
    const { modelo, pedidos } = modeloFalso(
      llamada("getProyeccionCaja", { dias: 30 }),
      llamada("toString", {}),
      texto("No tengo la proyección."),
    );

    await responderTurno(turno(modelo, db));

    expect(consultas).toHaveLength(0);
    expect(pedidos[0]!.herramientas).toEqual(HERRAMIENTAS_DECLARADAS);
    for (const p of pedidos.slice(1)) {
      expect(p.contenidos.at(-1)!.parts[0]!.functionResponse!.response).toEqual({
        error: expect.stringContaining("no está disponible"),
      });
    }
  });

  it("la fecha viaja en el turno y el mensaje del usuario no entra al system prompt", async () => {
    const { db } = baseFalsa();
    const { modelo, pedidos } = modeloFalso(texto("Hola."));

    await responderTurno(turno(modelo, db));

    expect(pedidos[0]!.sistema).toBe(SYSTEM_PROMPT);
    expect(SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(pedidos[0]!.contenidos).toEqual([
      {
        role: "user",
        parts: [{ text: "Fecha actual: 2026-12-20" }, { text: "¿por qué gané menos este mes?" }],
      },
    ]);
  });

  it("corta en el tope de iteraciones con una respuesta degradada", async () => {
    const { db } = baseFalsa();
    const { modelo, pedidos } = modeloFalso(
      ...Array.from({ length: MAX_ITERACIONES + 1 }, () =>
        llamada("getGastosPorCategoria", octubre),
      ),
    );
    const logger = loggerFalso();

    const respuesta = await responderTurno(turno(modelo, db, logger));

    expect(pedidos).toHaveLength(MAX_ITERACIONES);
    expect(respuesta).toMatchObject({ texto: RESPUESTA_DEGRADADA, degradada: true });
    expect(logger.warn).toHaveBeenCalledWith("asesor.tope_de_iteraciones", expect.anything());
  });

  it.each([
    new ErrorProveedor(429),
    new ErrorProveedor(503),
    new DOMException("timeout", "TimeoutError"),
  ])(
    "un error del proveedor (%s) degrada la respuesta, se loguea y no se reintenta",
    async (error) => {
      const { db } = baseFalsa();
      const { modelo, pedidos } = modeloFalso(error, texto("no debería llegar"));
      const logger = loggerFalso();

      const respuesta = await responderTurno(turno(modelo, db, logger));

      expect(pedidos).toHaveLength(1);
      expect(respuesta).toEqual({ texto: RESPUESTA_DEGRADADA, degradada: true, llamadas: [] });
      expect(logger.error).toHaveBeenCalledWith(
        "asesor.proveedor_fallo",
        expect.objectContaining({ motivo: error.name }),
      );
    },
  );
});
