# ADR-0016 — Contratos Zod compartidos y capas fijas en la API

**Estado:** Aceptada · **Fecha:** 2026-12 · **Precisa a:** [ADR-0001](./0001-backend-cloudflare-workers.md)

## Contexto

[ADR-0001](./0001-backend-cloudflare-workers.md) eligió Workers con Hono, y
[01-arquitectura](../01-arquitectura.md) definió las capas del sistema vistas
desde afuera. Nada define cómo se organiza la API por dentro: dónde van las
reglas de negocio, cómo se valida la entrada, cómo se comunica un error ni cómo
el frontend conoce la forma de cada respuesta.

En el Checkpoint 2 cuatro integrantes escriben la API en paralelo
([01-plan §4](../../checkpoint-2/01-plan.md)). Sin un acuerdo previo, cada
frente resuelve esas cuatro cosas a su manera, y el frontend termina con tipos
escritos a mano que se desactualizan.

Hay además dos riesgos propios del dominio:

- **Aislamiento entre empresas.** Una consulta sin filtro de `empresa_id` es
  una fuga de datos financieros de otra empresa.
- **Dinero.** Un monto que pasa por `number` en JavaScript puede perder
  precisión.

## Alternativas evaluadas

| Opción | Por qué se descartó |
|---|---|
| **Sin contratos compartidos**: cada lado escribe sus tipos | Es lo que pasa por defecto. Los tipos del frontend se desactualizan sin aviso y la validación se escribe dos veces, distinta. |
| **OpenAPI primero** (escribir el YAML y generar tipos y cliente) | Agrega un paso de generación y un archivo largo que mantener a mano. Para un equipo chico con un solo cliente, el costo no se paga. Se puede generar OpenAPI después desde Zod si hace falta documentarlo. |
| **tRPC** | Resuelve los tipos de punta a punta, pero reemplaza a Hono como router y deja de ser una API REST: el Checkpoint 1 documentó rutas REST `/v1` y el consumidor de la cola y el cron no encajan en su modelo. |
| **Valibot o ArkType** en lugar de Zod | Más livianos, pero el AI SDK, `@hono/zod-validator` y la mayoría de los ejemplos de Hono y de formularios usan Zod. El tamaño no es un problema en el Worker. |
| **Repos que reciben `empresaId` como argumento** | Funciona hasta que alguien se lo olvida en una función nueva. Se prefiere que el repo ya venga atado a la empresa. |

## Decisión

**La API se organiza en módulos por dominio con capas fijas, y los contratos se
escriben una vez en Zod dentro de `packages/shared`.** El detalle está en
[02-arquitectura-api](../../checkpoint-2/02-arquitectura-api.md).

1. **Capas:** `routes` (HTTP y validación) → `service` (reglas de negocio) →
   `repo` (Drizzle). La capa `calculation` concentra las cifras y la usan el
   dashboard y el asesor. Las reglas de negocio viven solo en los services y en
   `calculation`.
2. **Contratos:** esquemas Zod en `packages/shared/src/schemas/`. La API valida
   con `@hono/zod-validator`, siempre a través de un hook compartido que
   emite la forma de error común, y el frontend usa los mismos esquemas en los
   formularios. Los tipos de las respuestas llegan al frontend con el cliente
   tipado de Hono (`hc<AppType>`); los errores globales se tipan con el
   esquema `errorApi`, porque `hc` no los infiere. `shared` contiene solo validación de forma y
   nada que dependa del servidor.
3. **Aislamiento:** el `empresaId` sale solo de la sesión, y los repos se crean
   ya atados a él (`repos(db, empresaId)`). Ningún endpoint lo recibe del
   cliente. Cada lectura y escritura filtra por empresa, y todo id que llega
   del cliente como referencia (categoría, cuenta, import) se valida dentro de
   la empresa antes de guardarlo, porque una clave foránea no lo hace. Un
   recurso de otra empresa responde 404.
4. **Dinero:** string decimal en la API y `numeric(14, 2)` en Postgres. Ninguna
   cifra pasa por `number`.
5. **Errores:** una sola forma, `{ error, message?, details?, requestId }`, con
   un código estable. Los services lanzan errores de dominio y el manejador
   central los traduce a HTTP.

## Consecuencias

**A favor**

- Los cuatro frentes escriben la API con la misma forma, y un PR se revisa
  contra una regla escrita.
- El frontend no escribe tipos de la API: si cambia un contrato, el error
  aparece al compilar y no en producción.
- Cada regla de negocio tiene un lugar y un test.
- Olvidarse el filtro de empresa requiere saltearse la capa de repos a
  propósito, y eso se ve en la revisión.

**Lo que aceptamos pagar**

- **Más archivos por funcionalidad**: una ruta simple pasa por esquema, ruta,
  service y repo. Para un CRUD trivial es más de lo necesario; se acepta por
  uniformidad.
- **El cliente tipado de Hono depende de que `AppType` se pueda exportar** sin
  arrastrar código del Worker al frontend. Se importa solo como tipo
  (`import type`). Si en algún momento rompe la compilación de Next, el plan B
  es usar solo los esquemas de `shared` para tipar las respuestas.
- **`shared` queda en el camino de todos**: un cambio de contrato toca la API y
  el frontend en el mismo PR.
- Los montos como string obligan a convertir con cuidado en el frontend para
  mostrar y en `calculation` si alguna operación se hace en TypeScript. La regla es
  sumar en SQL, no en JavaScript.
