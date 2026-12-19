import type { DbBase } from "@helpyme/db";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

/** Una tabla de negocio: toda fila es de una empresa (03-modelo-datos, regla de oro). */
export type TablaDeEmpresa = PgTable & { id: PgColumn; empresaId: PgColumn };

type Fila<T extends TablaDeEmpresa> = T["$inferSelect"];
type Nueva<T extends TablaDeEmpresa> = Omit<T["$inferInsert"], "empresaId">;
type Cambios<T extends TablaDeEmpresa> = Partial<Omit<T["$inferInsert"], "empresaId" | "id">>;

/** Escritura que se puede esperar sola o sumar a una `EscrituraAtomica`. */
export type Escritura<F> = PromiseLike<F[]> & BatchItem<"pg">;

export interface OpcionesListado {
  /** Se suma al filtro por empresa; no lo reemplaza. */
  donde?: SQL;
  orden?: SQL[];
  limite?: number;
}

export interface RepoDeEmpresa<T extends TablaDeEmpresa> {
  listar(opciones?: OpcionesListado): Promise<Fila<T>[]>;
  /** `undefined` si el id no existe o es de otra empresa. */
  obtener(id: string): Promise<Fila<T> | undefined>;
  /** Devuelve las filas creadas, siempre de la empresa del repo. */
  crear(...filas: [Nueva<T>, ...Nueva<T>[]]): Escritura<Fila<T>>;
  /** Devuelve la fila cambiada, o ninguna si no existe o es de otra empresa. */
  actualizar(id: string, cambios: Cambios<T>): Escritura<Fila<T>>;
  /** Devuelve la fila borrada, o ninguna si no existe o es de otra empresa. */
  eliminar(id: string): Escritura<Fila<T>>;
}

/**
 * Operaciones de una tabla atadas a una empresa: el filtro por `empresa_id` lo
 * pone siempre esta función, y ninguna operación permite sacarlo ni cambiarlo.
 *
 * No comprueba las referencias: antes de guardar un id que llega del cliente,
 * el service lo busca con el repo de esa tabla (02-arquitectura-api §2.1).
 */
export function repoDeEmpresa<T extends TablaDeEmpresa>(
  db: DbBase,
  empresaId: string,
  tabla: T,
): RepoDeEmpresa<T> {
  // Drizzle no resuelve los tipos de una tabla genérica: adentro se usa el tipo
  // base y la interfaz de arriba devuelve los tipos de cada tabla.
  const base: TablaDeEmpresa = tabla;
  // Los paréntesis importan: sin ellos, un `a or b` escrito a mano en `donde`
  // quedaría fuera del filtro por empresa.
  const propias = (donde?: SQL) =>
    and(eq(base.empresaId, empresaId), donde ? sql`(${donde})` : undefined);
  const propia = (id: string) => propias(eq(base.id, id));

  return {
    async listar({ donde, orden = [], limite } = {}) {
      const consulta = db
        .select()
        .from(base)
        .where(propias(donde))
        .orderBy(...orden)
        .$dynamic();
      return (await (limite === undefined ? consulta : consulta.limit(limite))) as Fila<T>[];
    },

    async obtener(id) {
      const [fila] = await db.select().from(base).where(propia(id)).limit(1);
      return fila as Fila<T> | undefined;
    },

    crear(...filas) {
      // `empresaId` va último: pisa el que pudiera venir en la fila.
      const valores = filas.map((fila) => ({ ...fila, empresaId }));
      return db.insert(base).values(valores).returning() as unknown as Escritura<Fila<T>>;
    },

    actualizar(id, cambios) {
      // El tipo ya los excluye; esto cubre un objeto armado con datos del cliente.
      const { id: _id, empresaId: _empresaId, ...resto } = cambios as Record<string, unknown>;
      return db.update(base).set(resto).where(propia(id)).returning() as unknown as Escritura<
        Fila<T>
      >;
    },

    eliminar(id) {
      return db.delete(base).where(propia(id)).returning() as unknown as Escritura<Fila<T>>;
    },
  };
}
