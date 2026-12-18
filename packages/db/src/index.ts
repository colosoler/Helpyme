import { neon } from "@neondatabase/serverless";
import type { BatchItem } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/**
 * Cliente de base para Workers: driver serverless de Neon sobre HTTP.
 * El driver `pg` abre sockets TCP y no funciona en este runtime (ADR-0002).
 */
export function createDb(databaseUrl: string) {
  return drizzle({ client: neon(databaseUrl), schema });
}

export type Db = ReturnType<typeof createDb>;

/**
 * Lo que el código que escribe necesita de la base, sin atarse al driver: el
 * cliente de Neon en producción y PGlite en los tests cumplen este tipo.
 */
export type DbBase = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Corre varias escrituras como una unidad: o quedan todas, o ninguna.
 * Recibe una función que las arma, porque cada implementación decide sobre
 * qué cliente se construyen (la base o una transacción).
 */
export type EscrituraAtomica = (
  armar: (db: DbBase) => [BatchItem<"pg">, ...BatchItem<"pg">[]],
) => Promise<void>;

/**
 * El driver HTTP de Neon no tiene transacciones interactivas (ADR-0002):
 * `db.batch` manda todo en una sola transacción no interactiva.
 */
export function escrituraAtomicaNeon(db: Db): EscrituraAtomica {
  return async (armar) => {
    await db.batch(armar(db));
  };
}

export { schema };
