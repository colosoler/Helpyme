import { ErrorEstructuralCsv, parsearCsv, type LineaCsv } from "./csv";
import {
  detectarFormato,
  mapearColumnas,
  type FormatoExtracto,
  type MapaColumnas,
} from "./formats";
import { calcularHashDedup, numerarOcurrencias } from "./hash";
import {
  limpiarDescripcion,
  montoDesdeDebitoCredito,
  normalizarDescripcion,
  normalizarFecha,
  normalizarMonto,
  type Resultado,
} from "./normalize";

/**
 * Del texto de un extracto a filas listas para `import_fila` (ADR-0014).
 * Una fila inválida se reporta con su número y el motivo, sin abortar el
 * archivo.
 */

export interface FilaValida {
  ok: true;
  /** Línea del archivo, para que el usuario la encuentre. */
  numeroFila: number;
  fecha: string;
  monto: string;
  descripcion: string;
  hashDedup: string;
}

export interface FilaInvalida {
  ok: false;
  numeroFila: number;
  error: string;
}

export type FilaProcesada = FilaValida | FilaInvalida;

export type ResultadoExtracto =
  | { ok: true; formato: FormatoExtracto; filas: FilaProcesada[] }
  | { ok: false; error: string };

const ERROR_COLUMNAS =
  "no se reconocen las columnas de fecha, monto y descripción en el encabezado";

export interface OpcionesExtracto {
  /** Cuenta de destino del import: entra en el `hash_dedup`. */
  cuentaId: string;
  /** Formato a usar; si falta, se detecta por el encabezado. */
  formato?: FormatoExtracto;
}

export async function procesarExtracto(
  texto: string,
  opciones: OpcionesExtracto,
): Promise<ResultadoExtracto> {
  const { cuentaId, formato } = opciones;

  let lineas: LineaCsv[];
  try {
    lineas = parsearCsv(texto);
  } catch (e) {
    if (e instanceof ErrorEstructuralCsv) return { ok: false, error: e.message };
    throw e;
  }
  const [encabezado, ...datos] = lineas;
  if (!encabezado) return { ok: false, error: "el archivo está vacío" };

  let detectado: { formato: FormatoExtracto; columnas: MapaColumnas };
  if (formato) {
    const r = mapearColumnas(formato, encabezado.celdas);
    if (!r.ok) return { ok: false, error: r.motivo === "ambiguo" ? r.error : ERROR_COLUMNAS };
    detectado = { formato, columnas: r.columnas };
  } else {
    const r = detectarFormato(encabezado.celdas);
    if (!r) return { ok: false, error: ERROR_COLUMNAS };
    if (!r.ok) return { ok: false, error: r.error };
    detectado = r;
  }
  const { formato: elegido, columnas } = detectado;
  const cantidadColumnas = encabezado.celdas.length;

  const parciales: Array<
    | {
        ok: true;
        numeroFila: number;
        fecha: string;
        monto: string;
        descripcion: string;
        clave: string;
      }
    | FilaInvalida
  > = datos.map(({ linea, celdas }) => {
    // Una celda de más o de menos suele ser un importe con coma decimal sin
    // comillas: leer la fila igual tomaría un monto equivocado.
    if (celdas.length !== cantidadColumnas) {
      return {
        ok: false,
        numeroFila: linea,
        error: `la fila tiene ${celdas.length} columnas y el encabezado ${cantidadColumnas}`,
      };
    }
    const celda = (i: number) => celdas[i]!;

    const fecha = normalizarFecha(celda(columnas.fecha), elegido.formatoFecha);
    if (!fecha.ok) return { ok: false, numeroFila: linea, error: fecha.error };

    const m = columnas.monto;
    const monto: Resultado<string> =
      m.tipo === "unica"
        ? normalizarMonto(celda(m.monto), elegido.separadorDecimal)
        : montoDesdeDebitoCredito(celda(m.debito), celda(m.credito), elegido.separadorDecimal);
    if (!monto.ok) return { ok: false, numeroFila: linea, error: monto.error };

    const descripcion = limpiarDescripcion(celda(columnas.descripcion));
    if (descripcion === "") return { ok: false, numeroFila: linea, error: "descripción vacía" };

    return {
      ok: true,
      numeroFila: linea,
      fecha: fecha.valor,
      monto: monto.valor,
      descripcion,
      clave: normalizarDescripcion(descripcion),
    };
  });

  const validas = parciales.filter((f) => f.ok);
  const ocurrencias = numerarOcurrencias(
    validas.map((f) => ({ cuentaId, fecha: f.fecha, monto: f.monto, descripcion: f.clave })),
  );
  const hashes = await Promise.all(
    validas.map((f, i) =>
      calcularHashDedup(
        { cuentaId, fecha: f.fecha, monto: f.monto, descripcion: f.clave },
        ocurrencias[i]!,
      ),
    ),
  );
  const hashPorFila = new Map(validas.map((f, i) => [f.numeroFila, hashes[i]!]));

  const filas: FilaProcesada[] = parciales.map((f) =>
    f.ok
      ? {
          ok: true,
          numeroFila: f.numeroFila,
          fecha: f.fecha,
          monto: f.monto,
          descripcion: f.descripcion,
          hashDedup: hashPorFila.get(f.numeroFila)!,
        }
      : f,
  );

  return { ok: true, formato: elegido, filas };
}
