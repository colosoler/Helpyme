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
  monto: { tipo: "unica"; monto: number } | { tipo: "debito_credito"; debito: number; credito: number };
}

/**
 * Formato genérico: columnas `fecha`, `descripcion` y `monto`, con fecha
 * `DD/MM/YYYY` y coma decimal. Cada parte se puede sobrescribir.
 */
export function crearFormatoGenerico(config: Partial<Omit<FormatoExtracto, "id" | "nombre">> = {}): FormatoExtracto {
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

/** Ubica las columnas del formato en el encabezado, o `null` si falta alguna. */
export function mapearColumnas(formato: FormatoExtracto, encabezado: readonly string[]): MapaColumnas | null {
  const indices = new Map<string, number>();
  encabezado.forEach((h, i) => {
    const k = normalizarEncabezado(h);
    if (!indices.has(k)) indices.set(k, i);
  });
  const buscar = (nombre: string) => indices.get(normalizarEncabezado(nombre));

  const fecha = buscar(formato.columnas.fecha);
  const descripcion = buscar(formato.columnas.descripcion);
  if (fecha === undefined || descripcion === undefined) return null;

  const m = formato.columnas.monto;
  if (m.tipo === "unica") {
    const monto = buscar(m.monto);
    return monto === undefined ? null : { fecha, descripcion, monto: { tipo: "unica", monto } };
  }
  const debito = buscar(m.debito);
  const credito = buscar(m.credito);
  return debito === undefined || credito === undefined
    ? null
    : { fecha, descripcion, monto: { tipo: "debito_credito", debito, credito } };
}

/** Primer formato conocido cuyas columnas estén todas en el encabezado. */
export function detectarFormato(
  encabezado: readonly string[],
  candidatos: readonly FormatoExtracto[] = [...FORMATOS_CONOCIDOS, crearFormatoGenerico()],
): { formato: FormatoExtracto; columnas: MapaColumnas } | null {
  for (const formato of candidatos) {
    const columnas = mapearColumnas(formato, encabezado);
    if (columnas) return { formato, columnas };
  }
  return null;
}
