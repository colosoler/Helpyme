import {
  cambiosCategoriaSchema,
  categoriaSchema,
  cuentaSchema,
  idSchema,
  nuevaCategoriaSchema,
  nuevaCuentaSchema,
} from "@helpyme/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnvAutenticado, Bindings } from "../../env";
import { validar } from "../../middleware/validate";
import {
  crearCategoria,
  crearCuenta,
  listarCategorias,
  listarCuentas,
  type ReposDeCuentas,
  renombrarCategoria,
} from "./service";

export type GetReposDeCuentas = (env: Bindings, empresaId: string) => ReposDeCuentas;

/**
 * Los listados van completos, sin paginar: alimentan los selectores y son
 * pocas filas. `siguienteCursor` mantiene la forma común de los listados.
 */
const completo = <T>(items: T[]) => ({ items, siguienteCursor: null });

// Las respuestas pasan por el esquema de salida, que descarta las columnas internas.

export function cuentasRoutes(getRepos: GetReposDeCuentas) {
  return new Hono<AppEnvAutenticado>()
    .get("/", async (c) => {
      const cuentas = await listarCuentas(getRepos(c.env, c.get("empresaId")));
      return c.json(completo(cuentas.map((fila) => cuentaSchema.parse(fila))));
    })
    .post("/", validar("json", nuevaCuentaSchema), async (c) => {
      const r = getRepos(c.env, c.get("empresaId"));
      return c.json(cuentaSchema.parse(await crearCuenta(r, c.req.valid("json"))), 201);
    });
}

export function categoriasRoutes(getRepos: GetReposDeCuentas) {
  return new Hono<AppEnvAutenticado>()
    .get("/", async (c) => {
      const categorias = await listarCategorias(getRepos(c.env, c.get("empresaId")));
      return c.json(completo(categorias.map((fila) => categoriaSchema.parse(fila))));
    })
    .post("/", validar("json", nuevaCategoriaSchema), async (c) => {
      const r = getRepos(c.env, c.get("empresaId"));
      return c.json(categoriaSchema.parse(await crearCategoria(r, c.req.valid("json"))), 201);
    })
    .patch(
      "/:id",
      validar("param", z.object({ id: idSchema })),
      validar("json", cambiosCategoriaSchema),
      async (c) => {
        const r = getRepos(c.env, c.get("empresaId"));
        const { id } = c.req.valid("param");
        return c.json(categoriaSchema.parse(await renombrarCategoria(r, id, c.req.valid("json"))));
      },
    );
}
