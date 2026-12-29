import { z } from "zod";
import { fechaSchema } from "./common";

/** Período de las lecturas del dashboard, con ambos extremos incluidos. */
export const periodoSchema = z
  .object({ desde: fechaSchema, hasta: fechaSchema })
  .refine((p) => p.desde <= p.hasta, {
    message: "desde debe ser anterior o igual a hasta",
    path: ["hasta"],
  });

export type Periodo = z.infer<typeof periodoSchema>;
