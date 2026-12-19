import type { Sesion } from "@helpyme/shared";
import { sql } from "drizzle-orm";
import type { BaseCalculo } from "../../calculation/finanzas";
import type { SesionVariables } from "../../env";

/** Nombres para mostrar del usuario y la empresa de la sesión. */
export async function leerSesion(
  db: BaseCalculo,
  { empresaId, usuarioId }: SesionVariables,
): Promise<Sesion | undefined> {
  const { rows } = await db.execute<{ nombre: string; email: string; empresa: string }>(sql`
    select u.nombre, u.email, e.nombre as empresa
    from membresia m
    join usuario u on u.id = m.usuario_id
    join empresa e on e.id = m.empresa_id
    where m.empresa_id = ${empresaId} and m.usuario_id = ${usuarioId}
  `);
  const [fila] = rows;
  if (!fila) return undefined;
  return {
    usuario: { nombre: fila.nombre, email: fila.email },
    empresa: { nombre: fila.empresa },
  };
}
