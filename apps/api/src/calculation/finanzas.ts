import { categoria, contacto, cuenta, movimiento } from "@helpyme/db/schema";
import type { AdvisorToolInputs, RangoFechas } from "@helpyme/shared";
import { sql, type SQL } from "drizzle-orm";

/** Superficie de lectura común a Neon HTTP y al PostgreSQL embebido de los tests. */
export interface BaseCalculo {
  execute<Fila extends Record<string, unknown>>(consulta: SQL): PromiseLike<{ rows: Fila[] }>;
}

export type CuentaExcluida = {
  id: string;
  nombre: string;
  motivo: "sin_saldo_inicial" | "saldo_inicial_posterior_al_corte";
};

export type TotalesCaja = {
  ingresos: string;
  egresos: string;
  resultadoCaja: string;
};

type Saldo = {
  saldoConsolidado: string | null;
  cuentasExcluidas: CuentaExcluida[];
};

export type ResumenFinanciero = Saldo &
  (({ estado: "ok" } & TotalesCaja) | { estado: "sin_datos" });

export type GrupoGasto = {
  id: string | null;
  nombre: string;
  monto: string;
};

export type MesFinanciero = TotalesCaja & { mes: string };

export type ResultadoListado<T> = { estado: "ok"; items: T[] } | { estado: "sin_datos"; items: [] };

function esFechaContable(fecha: unknown): fecha is string {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.startsWith("0000")) {
    return false;
  }
  const instante = new Date(`${fecha}T00:00:00.000Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().slice(0, 10) === fecha;
}

function movimientosDelPeriodo(empresaId: string, rango: RangoFechas): SQL {
  if (!esFechaContable(rango?.desde) || !esFechaContable(rango?.hasta)) {
    throw new RangeError("desde y hasta deben ser fechas válidas con formato YYYY-MM-DD");
  }
  if (rango.desde > rango.hasta) {
    throw new RangeError("desde debe ser anterior o igual a hasta");
  }
  return sql`m.empresa_id = ${empresaId}::uuid and m.fecha between ${rango.desde}::date and ${rango.hasta}::date`;
}

// Los egresos se muestran como magnitud positiva y el resultado conserva su signo.
// El cast a text al final conserva los decimales y evita el límite de JS y el de una fila individual.
const totalesCaja = sql`
  coalesce(sum(m.monto) filter (where m.monto > 0), 0.00)::text as ingresos,
  coalesce(-sum(m.monto) filter (where m.monto < 0), 0.00)::text as egresos,
  coalesce(sum(m.monto), 0.00)::text as "resultadoCaja"
`;

/** Flujo del período y saldo de cierre a la fecha `hasta`, en una sola lectura. */
export async function getResumenFinanciero(
  db: BaseCalculo,
  empresaId: string,
  rango: AdvisorToolInputs["getResumenFinanciero"],
): Promise<ResumenFinanciero> {
  const filtro = movimientosDelPeriodo(empresaId, rango);
  const { rows } = await db.execute<TotalesCaja & Saldo & { hayMovimientos: boolean }>(sql`
    with flujo as (
      select count(*) > 0 as "hayMovimientos", ${totalesCaja}
      from ${movimiento} m
      where ${filtro}
    ), saldos_por_cuenta as (
      select
        c.id,
        c.nombre,
        case
          when c.saldo_inicial is null then 'sin_saldo_inicial'
          when c.fecha_saldo_inicial > ${rango.hasta}::date then 'saldo_inicial_posterior_al_corte'
        end as motivo,
        case when c.fecha_saldo_inicial <= ${rango.hasta}::date
          then c.saldo_inicial + coalesce((
            select sum(m.monto)
            from ${movimiento} m
            where m.empresa_id = c.empresa_id
              and m.cuenta_id = c.id
              and m.fecha > c.fecha_saldo_inicial
              and m.fecha <= ${rango.hasta}::date
          ), 0.00)
        end as saldo
      from ${cuenta} c
      where c.empresa_id = ${empresaId}::uuid
    ), consolidado as (
      select
        sum(saldo)::text as "saldoConsolidado",
        coalesce(
          jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'motivo', motivo)
            order by nombre, id) filter (where motivo is not null),
          '[]'::jsonb
        ) as "cuentasExcluidas"
      from saldos_por_cuenta
    )
    select flujo.*, consolidado.* from flujo cross join consolidado
  `);
  const [resumen] = rows;
  if (!resumen) throw new Error("la consulta de resumen financiero no devolvió una fila");

  const { hayMovimientos, ingresos, egresos, resultadoCaja, ...saldo } = resumen;
  return hayMovimientos
    ? { estado: "ok", ingresos, egresos, resultadoCaja, ...saldo }
    : { estado: "sin_datos", ...saldo };
}

function listado<T>(items: T[]): ResultadoListado<T> {
  return items.length > 0 ? { estado: "ok", items } : { estado: "sin_datos", items: [] };
}

async function gastosAgrupados(
  db: BaseCalculo,
  empresaId: string,
  rango: RangoFechas,
  grupo: "categoria" | "proveedor",
): Promise<ResultadoListado<GrupoGasto>> {
  const filtro = movimientosDelPeriodo(empresaId, rango);
  const relacion =
    grupo === "categoria"
      ? sql`${categoria} g on g.id = m.categoria_id and g.empresa_id = m.empresa_id`
      : sql`${contacto} g on g.id = m.contacto_id and g.empresa_id = m.empresa_id and g.tipo = 'proveedor'`;
  const nombreSinAsignar = grupo === "categoria" ? "sin categoría" : "sin proveedor";

  const { rows } = await db.execute<GrupoGasto>(sql`
    select g.id, coalesce(g.nombre, ${nombreSinAsignar}) as nombre, (-sum(m.monto))::text as monto
    from ${movimiento} m
    left join ${relacion}
    where ${filtro} and m.monto < 0
    group by g.id, g.nombre
    order by -sum(m.monto) desc, g.nombre, g.id
  `);
  return listado(rows);
}

export function getGastosPorCategoria(
  db: BaseCalculo,
  empresaId: string,
  rango: AdvisorToolInputs["getGastosPorCategoria"],
): Promise<ResultadoListado<GrupoGasto>> {
  return gastosAgrupados(db, empresaId, rango, "categoria");
}

export function getGastosPorProveedor(
  db: BaseCalculo,
  empresaId: string,
  rango: AdvisorToolInputs["getGastosPorProveedor"],
): Promise<ResultadoListado<GrupoGasto>> {
  return gastosAgrupados(db, empresaId, rango, "proveedor");
}

/** Evolución mensual completa, con ceros para los meses sin movimientos. */
export async function getEvolucionMensual(
  db: BaseCalculo,
  empresaId: string,
  rango: RangoFechas,
): Promise<ResultadoListado<MesFinanciero>> {
  const filtro = movimientosDelPeriodo(empresaId, rango);
  const { rows } = await db.execute<MesFinanciero>(sql`
    select to_char(meses.mes, 'YYYY-MM') as mes, ${totalesCaja}
    from generate_series(
      date_trunc('month', ${rango.desde}::date),
      date_trunc('month', ${rango.hasta}::date),
      interval '1 month'
    ) as meses(mes)
    left join ${movimiento} m
      on ${filtro}
      and date_trunc('month', m.fecha::timestamp) = meses.mes
    group by meses.mes
    order by meses.mes
  `);
  return listado(rows);
}

/** Movimientos del período sin categoría: el indicador que avisa que las cifras pueden estar incompletas. */
export async function getMovimientosSinCategoria(
  db: BaseCalculo,
  empresaId: string,
  rango: RangoFechas,
): Promise<number> {
  const filtro = movimientosDelPeriodo(empresaId, rango);
  const { rows } = await db.execute<{ cantidad: number }>(sql`
    select count(*)::int as cantidad
    from ${movimiento} m
    where ${filtro} and m.categoria_id is null
  `);
  return rows[0]?.cantidad ?? 0;
}
