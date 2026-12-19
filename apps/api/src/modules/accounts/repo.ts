import { type DbBase, schema } from "@helpyme/db";
import { asc, sql } from "drizzle-orm";
import { repoDeEmpresa } from "../../repos/company-table";

const { cuenta, categoria } = schema;

export function cuentasRepo(db: DbBase, empresaId: string) {
  const repo = repoDeEmpresa(db, empresaId, cuenta);
  return {
    ...repo,
    /** De la más vieja a la más nueva: la cuenta por defecto queda primera. */
    ordenadas: () => repo.listar({ orden: [asc(cuenta.createdAt), asc(cuenta.id)] }),
  };
}

export function categoriasRepo(db: DbBase, empresaId: string) {
  const repo = repoDeEmpresa(db, empresaId, categoria);
  return {
    ...repo,
    ordenadas: () => repo.listar({ orden: [asc(categoria.tipo), asc(categoria.nombre)] }),
    /** Sin distinguir mayúsculas: «alquiler» y «Alquiler» son la misma categoría. */
    conNombre: (nombre: string) =>
      repo.listar({ donde: sql`lower(${categoria.nombre}) = lower(${nombre})` }),
  };
}
