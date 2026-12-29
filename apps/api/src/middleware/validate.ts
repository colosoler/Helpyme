import type { ValidationTargets } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";

/**
 * Valida una parte del request con un esquema de `shared`. Un error responde
 * 400 `validacion` con la forma de error de la API y el detalle por campo.
 */
export function validar<T extends z.ZodType>(target: keyof ValidationTargets, schema: T) {
  return validator(target, (valor, c) => {
    const resultado = schema.safeParse(valor);
    if (resultado.success) return resultado.data as z.output<T>;
    return c.json(
      {
        error: "validacion",
        message: "La entrada no es válida.",
        details: {
          campos: resultado.error.issues.map((i) => ({
            campo: i.path.join("."),
            mensaje: i.message,
          })),
        },
        requestId: c.get("requestId"),
      },
      400,
    );
  });
}
