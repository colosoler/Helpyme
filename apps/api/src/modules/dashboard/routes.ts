import { periodoSchema } from "@helpyme/shared";
import { Hono } from "hono";
import {
  type BaseCalculo,
  getEvolucionMensual,
  getGastosPorCategoria,
  getMovimientosSinCategoria,
  getResumenFinanciero,
} from "../../calculation/finanzas";
import type { AppEnvAutenticado, Bindings } from "../../env";
import { validar } from "../../middleware/validate";

export type GetBaseCalculo = (env: Bindings) => BaseCalculo;

// shortcut: las rutas llaman directo a calculation porque no hay reglas de negocio que
// agregar; si aparece una (por rol o plan), va en un service.ts del módulo.
export function dashboardRoutes(getDb: GetBaseCalculo) {
  return new Hono<AppEnvAutenticado>()
    .get("/resumen", validar("query", periodoSchema), async (c) => {
      const db = getDb(c.env);
      const empresaId = c.get("empresaId");
      const periodo = c.req.valid("query");
      const [resumen, movimientosSinCategoria] = await Promise.all([
        getResumenFinanciero(db, empresaId, periodo),
        getMovimientosSinCategoria(db, empresaId, periodo),
      ]);
      return c.json({ ...resumen, movimientosSinCategoria });
    })
    .get("/gastos-por-categoria", validar("query", periodoSchema), async (c) =>
      c.json(await getGastosPorCategoria(getDb(c.env), c.get("empresaId"), c.req.valid("query"))),
    )
    .get("/evolucion", validar("query", periodoSchema), async (c) =>
      c.json(await getEvolucionMensual(getDb(c.env), c.get("empresaId"), c.req.valid("query"))),
    );
}
