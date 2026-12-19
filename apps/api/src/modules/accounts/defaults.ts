import type { DbBase } from "@helpyme/db";
import { repos } from "../../repos";

/**
 * Lo que recibe una empresa nueva para poder subir su primer extracto sin
 * configurar nada (#18).
 *
 * Los nombres se compararon con un plan de cuentas para PyMEs y con QuickBooks; las
 * fuentes están en AI-DECISIONS.md.
 *
 * No hay una categoría «Otros» a propósito: lo que no se sabe clasificar queda
 * sin categoría y a la vista (03-modelo-datos §3.3).
 */
export const CUENTA_POR_DEFECTO = { nombre: "Cuenta principal", tipo: "banco" } as const;

export const CATEGORIAS_POR_DEFECTO = {
  ingreso: ["Ventas", "Servicios prestados", "Intereses y rendimientos", "Aportes de socios"],
  egreso: [
    "Mercadería e insumos",
    "Sueldos y cargas sociales",
    "Alquiler",
    "Luz, gas e internet",
    "Impuestos",
    "Comisiones bancarias y de cobro",
    "Intereses pagados",
    "Honorarios profesionales",
    "Seguros",
    "Mantenimiento y reparaciones",
    "Software y suscripciones",
    "Publicidad",
    "Fletes y combustible",
    "Retiros de socios",
  ],
} as const;

/** Escrituras para sumar a la misma `EscrituraAtomica` que crea la empresa. */
export function valoresPorDefecto(tx: DbBase, empresaId: string) {
  const r = repos(tx, empresaId);
  const [primera, ...resto] = (["ingreso", "egreso"] as const).flatMap((tipo) =>
    CATEGORIAS_POR_DEFECTO[tipo].map((nombre) => ({ nombre, tipo })),
  );
  if (!primera) throw new Error("No hay categorías por defecto");
  return [r.cuentas.crear(CUENTA_POR_DEFECTO), r.categorias.crear(primera, ...resto)] as const;
}
