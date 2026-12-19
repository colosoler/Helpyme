import type { z } from "zod";

export type ResultadoFormulario<T> =
  | { ok: true; datos: T }
  | { ok: false; errores: Record<string, string> };

/** Valida un formulario y devuelve el primer error de cada campo, listo para mostrar. */
export function validarFormulario<S extends z.ZodType>(
  esquema: S,
  valores: unknown,
): ResultadoFormulario<z.output<S>> {
  const resultado = esquema.safeParse(valores);
  if (resultado.success) return { ok: true, datos: resultado.data };

  const errores: Record<string, string> = {};
  for (const { path, message } of resultado.error.issues) {
    const campo = path.join(".");
    errores[campo] ??= message;
  }
  return { ok: false, errores };
}
