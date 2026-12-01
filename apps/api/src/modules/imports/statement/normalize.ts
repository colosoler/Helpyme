import { esFechaValida } from "@helpyme/shared";

/**
 * Normalización de celdas de un extracto. Funciones puras: reciben texto y
 * devuelven el valor normalizado o un motivo de error.
 *
 * Los montos se tratan como texto de punta a punta: ninguna cifra pasa por
 * `number` (03-modelo-datos §3.1).
 */

export type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };

const ok = <T>(valor: T): Resultado<T> => ({ ok: true, valor });
const error = <T>(mensaje: string): Resultado<T> => ({ ok: false, error: mensaje });

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

export type FormatoFecha = "DD/MM/YYYY" | "YYYY-MM-DD";

/**
 * Convierte una fecha a `YYYY-MM-DD`. En `DD/MM/YYYY` acepta `/`, `-` o `.`
 * como separador, día y mes de uno o dos dígitos, año de dos o cuatro dígitos
 * (dos dígitos se interpretan como 20xx) y una hora opcional, que se descarta.
 */
export function normalizarFecha(valor: string, formato: FormatoFecha): Resultado<string> {
  const texto = valor.trim();
  if (texto === "") return error("fecha vacía");

  let anio: string;
  let mes: string;
  let dia: string;

  if (formato === "DD/MM/YYYY") {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(texto);
    if (!m) return error(`fecha con formato inesperado: «${texto}»`);
    dia = m[1]!.padStart(2, "0");
    mes = m[2]!.padStart(2, "0");
    anio = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
  } else {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(texto);
    if (!m) return error(`fecha con formato inesperado: «${texto}»`);
    [anio, mes, dia] = [m[1]!, m[2]!, m[3]!];
  }

  const iso = `${anio}-${mes}-${dia}`;
  return esFechaValida(iso) ? ok(iso) : error(`fecha inexistente: «${texto}»`);
}

// ---------------------------------------------------------------------------
// Montos
// ---------------------------------------------------------------------------

export type SeparadorDecimal = "," | ".";

const MAX_DIGITOS_ENTEROS = 12; // numeric(14, 2)

/**
 * Convierte un importe a string decimal canónico con dos decimales:
 * `"-1.234,5"` → `"-1234.50"`.
 *
 * Acepta signo `-` adelante o atrás, paréntesis contables `(1.234,56)`, el
 * símbolo `$` o `ARS`, espacios y separadores de miles. Rechaza más de dos
 * decimales en lugar de redondear: un redondeo silencioso es un total que no
 * cierra contra el banco.
 */
export function normalizarMonto(valor: string, decimal: SeparadorDecimal): Resultado<string> {
  let texto = valor.trim().replace(/ /g, " ");
  if (texto === "") return error("monto vacío");

  let negativo = false;

  if (/^\(.*\)$/.test(texto)) {
    negativo = true;
    texto = texto.slice(1, -1).trim();
  }

  texto = texto.replace(/^(ARS|U\$S|\$)\s*/i, "").trim();

  if (texto.startsWith("-")) {
    negativo = !negativo;
    texto = texto.slice(1).trim();
  } else if (texto.endsWith("-")) {
    negativo = !negativo;
    texto = texto.slice(0, -1).trim();
  } else if (texto.startsWith("+")) {
    texto = texto.slice(1).trim();
  }

  texto = texto.replace(/^(ARS|U\$S|\$)\s*/i, "").trim();

  const miles = decimal === "," ? "." : ",";
  const patron =
    decimal === ","
      ? /^(\d{1,3}(?:[. ]\d{3})+|\d+)(?:,(\d+))?$/
      : /^(\d{1,3}(?:[, ]\d{3})+|\d+)(?:\.(\d+))?$/;

  const m = patron.exec(texto);
  if (!m) return error(`monto con formato inesperado: «${valor.trim()}»`);

  const entero = m[1]!.replaceAll(miles, "").replaceAll(" ", "").replace(/^0+(?=\d)/, "");
  let fraccion = m[2] ?? "";

  if (fraccion.length > 2) {
    if (/^\d{2}0+$/.test(fraccion)) {
      fraccion = fraccion.slice(0, 2);
    } else {
      return error(`monto con más de dos decimales: «${valor.trim()}»`);
    }
  }
  if (entero.length > MAX_DIGITOS_ENTEROS) {
    return error(`monto fuera de rango: «${valor.trim()}»`);
  }

  const canonico = `${entero}.${fraccion.padEnd(2, "0")}`;
  const esCero = /^0\.00$/.test(canonico);
  return ok(negativo && !esCero ? `-${canonico}` : canonico);
}

/**
 * Suma un crédito y resta un débito, para extractos con dos columnas.
 * Exactamente una de las dos tiene que tener valor.
 */
export function montoDesdeDebitoCredito(
  debito: string,
  credito: string,
  decimal: SeparadorDecimal,
): Resultado<string> {
  const d = debito.trim();
  const c = credito.trim();
  const dVacio = d === "" || /^0+([.,]0+)?$/.test(d);
  const cVacio = c === "" || /^0+([.,]0+)?$/.test(c);

  if (dVacio && cVacio) return error("la fila no tiene débito ni crédito");
  if (!dVacio && !cVacio) return error("la fila tiene débito y crédito a la vez");

  if (!cVacio) return normalizarMonto(c, decimal);

  const r = normalizarMonto(d, decimal);
  if (!r.ok) return r;
  // Un débito se informa en positivo en el extracto; en Helpyme es un egreso.
  return ok(r.valor.startsWith("-") ? r.valor.slice(1) : `-${r.valor}`);
}

// ---------------------------------------------------------------------------
// Descripciones
// ---------------------------------------------------------------------------

/** Descripción para mostrar: sin espacios de más, con el texto original. */
export function limpiarDescripcion(valor: string): string {
  return valor.replace(/\s+/g, " ").trim();
}

/**
 * Descripción para comparar y para el hash: mayúsculas, sin tildes y con los
 * espacios colapsados. «Pago  Proveedor Núñez» y «PAGO PROVEEDOR NUNEZ» son la
 * misma descripción.
 */
export function normalizarDescripcion(valor: string): string {
  return limpiarDescripcion(valor)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase();
}
