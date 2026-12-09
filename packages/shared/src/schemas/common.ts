import { z } from "zod";

/**
 * Esquemas comunes a toda la API y al frontend (02-arquitectura-api §3).
 * Solo validación de forma: nada que dependa de la base ni de la sesión.
 */

/**
 * Dinero como string decimal, nunca `number` (03-modelo-datos §3.1).
 * Entra en `numeric(14, 2)`: hasta 12 dígitos enteros y 2 decimales.
 */
export const MONTO_REGEX = /^-?\d{1,12}(\.\d{1,2})?$/;

export const montoSchema = z
  .string()
  .regex(MONTO_REGEX, "Monto inválido: se espera un decimal con hasta 2 decimales, como -1520.50");

export type Monto = z.infer<typeof montoSchema>;

/** Fecha contable `YYYY-MM-DD` que además existe en el calendario. */
export const FECHA_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esFechaValida(valor: string): boolean {
  const m = FECHA_REGEX.exec(valor);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

export const fechaSchema = z
  .string()
  .refine(esFechaValida, "Fecha inválida: se espera YYYY-MM-DD");

export type Fecha = z.infer<typeof fechaSchema>;

export const idSchema = z.uuid();

export const paginacionSchema = z.object({
  cursor: z.string().min(1).optional(),
  limite: z.coerce.number().int().min(1).max(100).default(50),
});

/** Forma única de error de la API (02-arquitectura-api §5). */
export const errorApiSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  requestId: z.string(),
});

export type ErrorApi = z.infer<typeof errorApiSchema>;
