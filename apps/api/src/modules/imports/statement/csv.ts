/**
 * Lectura de CSV sin dependencias.
 *
 * Tolera BOM, CRLF, separador `,` o `;`, campos entre comillas con comillas
 * escapadas (`""`) y saltos de línea dentro de un campo.
 *
 * Cada celda se devuelve como texto tal cual: nunca se evalúa, aunque empiece
 * con `=`, `+`, `-` o `@` (06-seguridad §5).
 */

export type Separador = "," | ";";

export interface LineaCsv {
  /** Número de línea del archivo donde empieza el registro (1 = primera línea). */
  linea: number;
  celdas: string[];
}

const BOM = "﻿";

/**
 * Elige el separador contando `,` y `;` fuera de comillas en la primera línea
 * no vacía. Ante empate gana `;`, que es el habitual en extractos argentinos
 * porque la coma es el separador decimal.
 */
export function detectarSeparador(texto: string): Separador {
  const limpio = texto.startsWith(BOM) ? texto.slice(1) : texto;
  let comas = 0;
  let puntoYComa = 0;
  let enComillas = false;

  for (const ch of limpio) {
    if (ch === '"') {
      enComillas = !enComillas;
    } else if (!enComillas) {
      if (ch === "\n" || ch === "\r") {
        if (comas + puntoYComa > 0) break;
      } else if (ch === ",") {
        comas++;
      } else if (ch === ";") {
        puntoYComa++;
      }
    }
  }

  return comas > puntoYComa ? "," : ";";
}

/** Parsea el texto completo. Las líneas vacías se omiten. */
export function parsearCsv(texto: string, separador: Separador = detectarSeparador(texto)): LineaCsv[] {
  const fuente = texto.startsWith(BOM) ? texto.slice(1) : texto;
  const registros: LineaCsv[] = [];

  let celdas: string[] = [];
  let celda = "";
  let enComillas = false;
  let linea = 1;
  let inicioRegistro = 1;

  const cerrarRegistro = () => {
    celdas.push(celda);
    const vacio = celdas.length === 1 && celdas[0]?.trim() === "";
    if (!vacio) registros.push({ linea: inicioRegistro, celdas });
    celdas = [];
    celda = "";
  };

  for (let i = 0; i < fuente.length; i++) {
    const ch = fuente[i];

    if (enComillas) {
      if (ch === '"') {
        if (fuente[i + 1] === '"') {
          celda += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        if (ch === "\n") linea++;
        celda += ch;
      }
      continue;
    }

    if (ch === '"') {
      enComillas = true;
    } else if (ch === separador) {
      celdas.push(celda);
      celda = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && fuente[i + 1] === "\n") i++;
      cerrarRegistro();
      linea++;
      inicioRegistro = linea;
    } else {
      celda += ch;
    }
  }

  if (celda !== "" || celdas.length > 0) cerrarRegistro();

  return registros;
}
