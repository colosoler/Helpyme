/**
 * `hash_dedup` de un movimiento importado (03-modelo-datos §3.2).
 *
 * Entra: cuenta de destino, fecha, monto canónico, descripción normalizada y
 * el número de ocurrencia de esa combinación dentro del archivo. La cuenta
 * entra porque dos cuentas de la misma empresa pueden tener movimientos
 * legítimos idénticos; la empresa no entra porque el índice único ya es
 * `(empresa_id, hash_dedup)`.
 *
 * Usa Web Crypto, disponible igual en Workers y en Node.
 */

export interface ClaveMovimiento {
  /** `cuenta.id` de destino del import. */
  cuentaId: string;
  /** `YYYY-MM-DD` */
  fecha: string;
  /** Monto canónico de `normalizarMonto`, con dos decimales. */
  monto: string;
  /** Salida de `normalizarDescripcion`. */
  descripcion: string;
}

/** Versión del formato del hash. Si cambia la regla, cambia el prefijo. */
const VERSION = "v1";

export function claveSinOcurrencia(c: ClaveMovimiento): string {
  return [c.cuentaId, c.fecha, c.monto, c.descripcion].join("\u001F");
}

export async function calcularHashDedup(c: ClaveMovimiento, ocurrencia: number): Promise<string> {
  if (!Number.isInteger(ocurrencia) || ocurrencia < 1) {
    throw new RangeError(`ocurrencia inválida: ${ocurrencia}`);
  }
  const datos = new TextEncoder().encode(
    `${VERSION}\u001F${claveSinOcurrencia(c)}\u001F${ocurrencia}`,
  );
  const digest = await crypto.subtle.digest("SHA-256", datos);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${VERSION}:${hex}`;
}

/**
 * Numera las ocurrencias de cada combinación en el orden del archivo: la
 * primera vez que aparece lleva 1, la segunda 2. Dos extractos solapados
 * numeran igual las mismas filas.
 */
export function numerarOcurrencias(claves: readonly ClaveMovimiento[]): number[] {
  const vistas = new Map<string, number>();
  return claves.map((c) => {
    const k = claveSinOcurrencia(c);
    const n = (vistas.get(k) ?? 0) + 1;
    vistas.set(k, n);
    return n;
  });
}
