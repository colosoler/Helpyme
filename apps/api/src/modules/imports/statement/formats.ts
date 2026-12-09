import { normalizarDescripcion, type FormatoFecha, type SeparadorDecimal } from "./normalize";

/**
 * Formatos de extracto soportados.
 *
 * Se soportan solo los formatos de bancos de clientes reales, no todos
 * preventivamente (01-arquitectura §3.1 y §7). Hasta tener un extracto real
 * anonimizado, existe solo el formato genérico configurable. Sumar un banco
 * es agregar una entrada a `FORMATOS_CONOCIDOS` con su fixture y su test.
 */

export type ColumnasMonto =
  | { tipo: "unica"; monto: string }
  | { tipo: "debito_credito"; debito: string; credito: string };

export interface FormatoExtracto {
  id: string;
  nombre: string;
  /** Nombres de columna del encabezado, comparados ya normalizados. */
  columnas: {
    fecha: string;
    descripcion: string;
    monto: ColumnasMonto;
  };
  formatoFecha: FormatoFecha;
  separadorDecimal: SeparadorDecimal;
}

/** Índices de cada columna dentro del encabezado de un archivo concreto. */
export interface MapaColumnas {
  fecha: number;
  descripcion: number;
  monto:
    | { tipo: "unica"; monto: number }
    | { tipo: "debito_credito"; debito: number; credito: number };
}

/**
 * Formato genérico: columnas `fecha`, `descripcion` y `monto`, con fecha
 * `DD/MM/YYYY` y coma decimal. Cada parte se puede sobrescribir.
 */
export function crearFormatoGenerico(
  config: Partial<Omit<FormatoExtracto, "id" | "nombre">> = {},
): FormatoExtracto {
  return {
    id: "generico",
    nombre: "Genérico",
    columnas: config.columnas ?? {
      fecha: "fecha",
      descripcion: "descripcion",
      monto: { tipo: "unica", monto: "monto" },
    },
    formatoFecha: config.formatoFecha ?? "DD/MM/YYYY",
    separadorDecimal: config.separadorDecimal ?? ",",
  };
}

/** Formatos de bancos reales. Vacío hasta contar con un extracto anonimizado. */
export const FORMATOS_CONOCIDOS: readonly FormatoExtracto[] = [];

const normalizarEncabezado = (h: string) => normalizarDescripcion(h).toLowerCase();

export type MapeoColumnas =
  | { ok: true; columnas: MapaColumnas }
  | { ok: false; motivo: "faltante" }
  | { ok: false; motivo: "ambiguo"; error: string };

/**
 * Ubica las columnas del formato en el encabezado. Falla si falta alguna o si
 * una columna requerida aparece más de una vez: elegir una en silencio puede
 * leer el importe equivocado.
 */
export function mapearColumnas(
  formato: FormatoExtracto,
  encabezado: readonly string[],
): MapeoColumnas {
  const indices = new Map<string, number[]>();
  encabezado.forEach((h, i) => {
    const k = normalizarEncabezado(h);
    indices.set(k, [...(indices.get(k) ?? []), i]);
  });

  const m = formato.columnas.monto;
  const requeridas =
    m.tipo === "unica"
      ? { fecha: formato.columnas.fecha, descripcion: formato.columnas.descripcion, monto: m.monto }
      : {
          fecha: formato.columnas.fecha,
          descripcion: formato.columnas.descripcion,
          debito: m.debito,
          credito: m.credito,
        };

  const encontrados: Record<string, number> = {};
  for (const [clave, nombre] of Object.entries(requeridas)) {
    const posiciones = indices.get(normalizarEncabezado(nombre));
    if (!posiciones) return { ok: false, motivo: "faltante" };
    if (posiciones.length > 1) {
      return {
        ok: false,
        motivo: "ambiguo",
        error: `la columna «${nombre}» aparece más de una vez en el encabezado`,
      };
    }
    encontrados[clave] = posiciones[0]!;
  }

  const base = { fecha: encontrados.fecha!, descripcion: encontrados.descripcion! };
  return {
    ok: true,
    columnas:
      m.tipo === "unica"
        ? { ...base, monto: { tipo: "unica", monto: encontrados.monto! } }
        : {
            ...base,
            monto: {
              tipo: "debito_credito",
              debito: encontrados.debito!,
              credito: encontrados.credito!,
            },
          },
  };
}

/**
 * Primer formato conocido cuyas columnas estén todas en el encabezado. Un
 * encabezado ambiguo para un formato corta la búsqueda con su error.
 */
export function detectarFormato(
  encabezado: readonly string[],
  candidatos: readonly FormatoExtracto[] = [...FORMATOS_CONOCIDOS, crearFormatoGenerico()],
):
  | { ok: true; formato: FormatoExtracto; columnas: MapaColumnas }
  | { ok: false; error: string }
  | null {
  for (const formato of candidatos) {
    const r = mapearColumnas(formato, encabezado);
    if (r.ok) return { ok: true, formato, columnas: r.columnas };
    if (r.motivo === "ambiguo") return { ok: false, error: r.error };
  }
  return null;
}
