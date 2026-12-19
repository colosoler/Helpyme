/** Código de PostgreSQL para la violación de un índice único. */
const VALOR_REPETIDO = "23505";

/**
 * Dice si una escritura falló por el índice único `indice`. Drizzle envuelve
 * el error del driver en `cause`, así que se recorre la cadena.
 */
export function esValorRepetido(err: unknown, indice: string): boolean {
  for (let e = err; e instanceof Error; e = e.cause) {
    const { code, constraint } = e as { code?: unknown; constraint?: unknown };
    if (code === VALOR_REPETIDO && constraint === indice) return true;
  }
  return false;
}
