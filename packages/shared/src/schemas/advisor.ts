import { z } from "zod";
import { type AdvisorToolInputs, type AdvisorToolName, TIPOS_ESCENARIO } from "../advisor-tools";
import { fechaSchema } from "./common";

/**
 * Validación en el servidor de los argumentos que manda el modelo, antes de
 * ejecutar cualquier herramienta. `VALIDATED` garantiza la forma, pero los
 * rangos (1 a 90 días, 1 a 12 meses) y las fechas reales solo los controla esto.
 */
const rangoFechasSchema = z
  .strictObject({ desde: fechaSchema, hasta: fechaSchema })
  .refine((r) => r.desde <= r.hasta, "desde debe ser anterior o igual a hasta");

const sinParametrosSchema = z.strictObject({});

export const ADVISOR_TOOL_INPUT_SCHEMAS = {
  getResumenFinanciero: rangoFechasSchema,
  getGastosPorCategoria: rangoFechasSchema,
  getGastosPorProveedor: rangoFechasSchema,
  getCuentasPorCobrar: sinParametrosSchema,
  getCuentasPorPagar: sinParametrosSchema,
  getProyeccionCaja: z.strictObject({ dias: z.number().int().min(1).max(90) }),
  simularEscenario: z.strictObject({
    tipo: z.enum(TIPOS_ESCENARIO),
    valor: z.number(),
    meses: z.number().int().min(1).max(12),
  }),
} satisfies { [K in AdvisorToolName]: z.ZodType<AdvisorToolInputs[K]> };
