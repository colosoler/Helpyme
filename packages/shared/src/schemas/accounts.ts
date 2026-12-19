import { z } from "zod";
import { fechaSchema, idSchema, montoSchema } from "./common";

/** Cuentas y categorías de una empresa (#18). Los mensajes se muestran al lado de cada campo. */

const nombreSchema = z
  .string("Ingresá un nombre.")
  .trim()
  .min(1, "Ingresá un nombre.")
  .max(80, "El nombre no puede superar los 80 caracteres.");

export const tipoCuentaSchema = z.enum(["banco", "mercadopago", "efectivo"]);
export const tipoCategoriaSchema = z.enum(["ingreso", "egreso"]);

export const nuevaCuentaSchema = z
  .object({
    nombre: nombreSchema,
    tipo: tipoCuentaSchema,
    saldoInicial: montoSchema.optional(),
    fechaSaldoInicial: fechaSchema.optional(),
  })
  // El saldo y su fecha van juntos o no van (03-modelo-datos §3.7).
  .refine((c) => c.saldoInicial === undefined || c.fechaSaldoInicial !== undefined, {
    path: ["fechaSaldoInicial"],
    message: "Indicá a qué fecha corresponde el saldo inicial.",
  })
  .refine((c) => c.fechaSaldoInicial === undefined || c.saldoInicial !== undefined, {
    path: ["saldoInicial"],
    message: "Indicá el saldo de la cuenta a esa fecha.",
  });

export type NuevaCuenta = z.infer<typeof nuevaCuentaSchema>;

export const cuentaSchema = z.object({
  id: idSchema,
  nombre: z.string(),
  tipo: tipoCuentaSchema,
  saldoInicial: montoSchema.nullable(),
  fechaSaldoInicial: fechaSchema.nullable(),
});

export type Cuenta = z.infer<typeof cuentaSchema>;

export const nuevaCategoriaSchema = z.object({ nombre: nombreSchema, tipo: tipoCategoriaSchema });

export type NuevaCategoria = z.infer<typeof nuevaCategoriaSchema>;

/**
 * Solo se cambia el nombre. Es estricto para que un `tipo` dé 400 en lugar de
 * ignorarse: cambiarlo dejaría mal clasificados los movimientos que ya la usan.
 */
export const cambiosCategoriaSchema = z.strictObject({ nombre: nombreSchema });

export type CambiosCategoria = z.infer<typeof cambiosCategoriaSchema>;

export const categoriaSchema = z.object({
  id: idSchema,
  nombre: z.string(),
  tipo: tipoCategoriaSchema,
});

export type Categoria = z.infer<typeof categoriaSchema>;
