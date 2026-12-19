import { type DbBase, schema } from "@helpyme/db";
import { categoriasRepo, cuentasRepo } from "../modules/accounts/repo";
import { repoDeEmpresa } from "./company-table";

/**
 * Acceso a los datos de una empresa. `empresaId` sale de la sesión
 * (`c.get("empresaId")`) o, en los jobs, del mensaje de la cola; nunca del
 * cliente.
 *
 * Un módulo que necesita una consulta propia la escribe en su `repo.ts`, como
 * función que recibe `(db, empresaId)`, extiende `repoDeEmpresa` y reemplaza
 * acá a la entrada de su tabla.
 *
 * `membresia` e `invitacion` no están a propósito: las maneja Better Auth.
 */
export function repos(db: DbBase, empresaId: string) {
  return {
    cuentas: cuentasRepo(db, empresaId),
    categorias: categoriasRepo(db, empresaId),
    reglasCategoria: repoDeEmpresa(db, empresaId, schema.reglaCategoria),
    imports: repoDeEmpresa(db, empresaId, schema.imports),
    importFilas: repoDeEmpresa(db, empresaId, schema.importFila),
    movimientos: repoDeEmpresa(db, empresaId, schema.movimiento),
    documentos: repoDeEmpresa(db, empresaId, schema.documento),
    contactos: repoDeEmpresa(db, empresaId, schema.contacto),
    cuentasCorrientes: repoDeEmpresa(db, empresaId, schema.cuentaCorriente),
    alertas: repoDeEmpresa(db, empresaId, schema.alerta),
    conversaciones: repoDeEmpresa(db, empresaId, schema.conversacion),
    mensajes: repoDeEmpresa(db, empresaId, schema.mensaje),
  };
}

export type Repos = ReturnType<typeof repos>;
