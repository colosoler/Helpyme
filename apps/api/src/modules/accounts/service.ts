import type { CambiosCategoria, NuevaCategoria, NuevaCuenta } from "@helpyme/shared";
import { esValorRepetido } from "../../lib/db-errors";
import { ErrorDominio, noEncontrado } from "../../lib/errors";
import type { Repos } from "../../repos";

export type ReposDeCuentas = Pick<Repos, "cuentas" | "categorias">;

export const listarCuentas = (r: ReposDeCuentas) => r.cuentas.ordenadas();

export async function crearCuenta(r: ReposDeCuentas, datos: NuevaCuenta) {
  const [creada] = await r.cuentas.crear(datos);
  return creada;
}

export const listarCategorias = (r: ReposDeCuentas) => r.categorias.ordenadas();

export function crearCategoria(r: ReposDeCuentas, datos: NuevaCategoria) {
  return sinRepetirNombre(r, datos.nombre, undefined, async () => {
    const [creada] = await r.categorias.crear(datos);
    return creada;
  });
}

export async function renombrarCategoria(
  r: ReposDeCuentas,
  id: string,
  { nombre }: CambiosCategoria,
) {
  if (!(await r.categorias.obtener(id))) throw noEncontrado();
  return sinRepetirNombre(r, nombre, id, async () => {
    const [cambiada] = await r.categorias.actualizar(id, { nombre });
    if (!cambiada) throw noEncontrado();
    return cambiada;
  });
}

/**
 * Busca antes de escribir para no distinguir mayúsculas, cosa que el índice
 * único no hace. El índice cubre dos pedidos iguales al mismo tiempo.
 */
async function sinRepetirNombre<T>(
  r: ReposDeCuentas,
  nombre: string,
  idPropio: string | undefined,
  escribir: () => Promise<T>,
): Promise<T> {
  const repetida = () =>
    new ErrorDominio("categoria_repetida", 409, "Ya hay una categoría con ese nombre.");

  const conEseNombre = await r.categorias.conNombre(nombre);
  if (conEseNombre.some((c) => c.id !== idPropio)) throw repetida();
  try {
    return await escribir();
  } catch (err) {
    if (esValorRepetido(err, "categoria_empresa_nombre_uq")) throw repetida();
    throw err;
  }
}
