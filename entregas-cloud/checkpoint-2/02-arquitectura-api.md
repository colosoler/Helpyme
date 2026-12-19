# Arquitectura interna de la API

> **Hito:** Checkpoint 2 · **Decisiones:** [ADR-0016](../checkpoint-1/adr/0016-contratos-zod-y-capas.md)
> **Alcance:** `apps/api` y `packages/shared`

[01-arquitectura](../checkpoint-1/01-arquitectura.md) define el sistema desde
afuera: Worker con Hono, rutas `/v1`, capa de cálculo determinística y capa de
IA. Este documento define **cómo se organiza el código por dentro**, para que
los cuatro frentes escriban la API con las mismas reglas.

---

## 1. Módulos por dominio

```
apps/api/src/
  index.ts          entrada del Worker: fetch, queue y scheduled
  app.ts            arma Hono, middleware global y monta los módulos
  env.ts            bindings y variables del contexto
  auth.ts           configuración de Better Auth
  resolve-session.ts  de la cookie al empresaId y el usuarioId
  middleware/       contexto del request, CORS, errores, sesión, no-store
  repos/            acceso a datos atado a una empresa (sección 2.1)
  modules/
    accounts/       cuentas y categorías
    imports/        incluye statement/: lectura y normalización de extractos
    transactions/   movimientos
    dashboard/
    chat/
  calculation/      capa de cálculo determinística
  advisor/          orquestador del asesor (AI SDK, ADR-0015)
  jobs/             consumidor de la cola y cron
  lib/              logger, errores de dominio, utilidades sin estado

packages/shared/src/
  schemas/          contratos Zod que comparten la API y el frontend
  advisor-tools.ts  contratos de las herramientas del asesor
```

**Nombres:** archivos y carpetas en inglés; comentarios y documentación en
castellano. Las rutas HTTP siguen en castellano (sección 5).

Cada módulo tiene la misma forma:

| Archivo | Responsabilidad |
|---|---|
| `routes.ts` | Rutas de Hono del módulo |
| `service.ts` | Reglas de negocio del módulo |
| `repo.ts` | Consultas Drizzle del módulo |
| `*.test.ts` | Tests del service, del repo y de las rutas |

Los esquemas del módulo no viven en `apps/api`: están en
`packages/shared/src/schemas/<module>.ts` (sección 3).

Un frente trabaja casi siempre dentro de su módulo. Los archivos compartidos
(`app.ts`, `middleware/`, `lib/`) cambian poco y cada cambio pasa por PR.

## 2. Capas y qué puede hacer cada una

```
request → middleware → routes → service → repo → Postgres
                                   └──→ calculation ─┘
                       advisor → calculation
                       jobs    → service
```

| Capa | Puede | No puede |
|---|---|---|
| **routes** | Validar la entrada con Zod, leer `empresaId` y `usuario` del contexto, llamar al service, elegir el código HTTP | Tener reglas de negocio, consultar la base |
| **service** | Aplicar reglas de negocio, combinar repos, lanzar errores de dominio | Importar Hono o leer el request |
| **repo** | Consultar y escribir con Drizzle, siempre filtrando por `empresaId` | Decidir reglas, ver el request |
| **calculation** | Calcular cifras con SQL y TypeScript determinístico | Escribir en la base, llamar al LLM |
| **advisor** | Llamar al LLM y ejecutar herramientas que delegan en `calculation` | Calcular cifras, consultar la base directo |
| **jobs** | Leer el mensaje o el evento y llamar a un service | Tener reglas propias |

Las flechas van en un solo sentido: un service nunca importa una ruta y un repo
nunca importa un service.

### 2.1 Aislamiento entre empresas

El `empresaId` sale **solo** de la sesión. El middleware de autenticación lo
resuelve a partir de la organización activa de Better Auth
([ADR-0012](../checkpoint-1/adr/0012-empresa-es-la-organizacion.md)) y lo deja
en el contexto. Ningún endpoint lo acepta por parámetro, cuerpo ni header.

En cada request comprueba además que la membresía siga existiendo y que ni el
usuario ni la empresa tengan `deleted_at`. Si algo no se cumple, responde `401
no_autenticado`, igual que sin sesión. Las rutas de `/v1` no renuevan la sesión,
porque la cookie renovada no llegaría al navegador: la renueva
`GET /api/auth/get-session`, que la web tiene que consultar.

El login de un usuario dado de baja, o cuyas empresas lo están todas, responde
`403` con el código `USER_DEACTIVATED` o `COMPANY_DEACTIVATED` y no crea la
sesión. Una sesión abierta antes de la baja sigue existiendo para Better Auth,
pero recibe `401` en `/v1`: ante ese `401`, la web cierra la sesión
(`POST /api/auth/sign-out`) antes de ir al login.

Los repos se crean ya atados a la empresa:

```ts
const r = repos(db, empresaId);
await r.movimientos.listar({ donde, orden, limite }); // empresa_id = … lo pone el repo

const [movimiento] = await r.movimientos.actualizar(id, { categoriaId });
if (!movimiento) throw noEncontrado(); // no existe o es de otra empresa
```

`repos` trae `listar`, `obtener`, `crear`, `actualizar` y `eliminar` para cada
tabla de negocio (`repos/company-table.ts`). Las escrituras devuelven las filas
afectadas y se pueden sumar a una `EscrituraAtomica` con `repos(tx, empresaId)`.
Si un módulo necesita otra consulta, la escribe en su `repo.ts` a partir de
`repoDeEmpresa` y reemplaza la entrada de su tabla en `repos/index.ts`.

No existe una función de repo que reciba `empresaId` como argumento suelto.
Atar el repo a la empresa le da el contexto, pero no alcanza: **cada consulta
tiene que usarlo**. La regla para los repos es:

- **Lecturas:** todo `SELECT` lleva `empresa_id = :empresaId`, también los que
  buscan por id (`obtener(id)` filtra por `id` **y** por empresa).
- **Escrituras:** todo `UPDATE` y `DELETE` filtra por `id` y `empresa_id`. Si
  no afecta ninguna fila, el service lanza `no_encontrado`.
- **Referencias:** una clave foránea solo comprueba que el registro exista, no
  que sea de la misma empresa. Antes de guardar un id que llega del cliente
  (`categoriaId`, `cuentaId`, `importId`), el service lo busca con el repo de
  la empresa de la sesión; si no aparece, responde 404 y no escribe nada.

Lo verifica la suite de aislamiento (#16), que además de leer y escribir
recursos de otra empresa incluye este caso: la empresa A intenta asignar a un
movimiento propio una categoría de la empresa B. La respuesta es `404
no_encontrado` y el movimiento queda intacto.

Los jobs no tienen sesión: toman el `empresaId` del mensaje de la cola, que
generó la API a partir de una sesión válida.

### 2.2 Dependencias inyectadas

Se mantiene el patrón de `createApp(deps)`: las dependencias externas (base,
cola, R2, modelo de IA, reloj) entran por parámetro. En los tests se reemplazan
por versiones falsas, sin red.

## 3. Contratos con Zod en `packages/shared`

Los esquemas de entrada y de salida se escriben **una vez**, con Zod, en
`packages/shared/src/schemas/`, y los usan los dos lados:

- **API:** cada ruta valida con `validar()` de `middleware/validate.ts`, que
  pasa el esquema por el `validator` de Hono (`hono/validator`) con
  `safeParse`. Una entrada inválida nunca llega al service: `validar()`
  responde `400 validacion` con la forma de la sección 5. No se usa
  `@hono/zod-validator` porque obligaría a un hook para dar esa misma forma, y
  serían una dependencia y un hook más para lo mismo.
- **Frontend:** los formularios validan con el mismo esquema antes de enviar.
- **Tipos:** `z.infer<…>` en los dos lados, y el cliente tipado de Hono
  (`hc<AppType>`) le da al frontend los tipos de cada ruta sin escribirlos a
  mano. `hc` infiere solo lo que devuelve cada handler: no ve los errores que
  produce `app.onError`. El frontend tipa esos errores con el esquema
  `errorApi` de `shared` (sección 5), no con la inferencia del cliente.
- **Asesor:** el AI SDK acepta esquemas Zod para las herramientas.

Reglas del paquete:

- **Solo validación de forma**: tipo, formato, rango y campos obligatorios. Lo
  que necesita la base o la sesión es regla de negocio y va en el service.
- **Nada del servidor**: `shared` termina en el bundle del navegador, así que
  no importa Drizzle, tipos de Workers ni variables de entorno.
- **Una sola versión de Zod** en todo el monorepo.

Esquemas comunes (`schemas/common.ts`):

| Esquema | Formato |
|---|---|
| `monto` | String decimal con hasta 2 decimales, por ejemplo `"-1520.50"`. Nunca `number` |
| `fecha` | String `YYYY-MM-DD` |
| `id` | UUID |
| `paginacion` | `{ cursor?, limite }`, con `limite` entre 1 y 100 |
| `errorApi` | La forma de error de la sección 5 |

## 4. Dónde va cada validación

| Nivel | Qué valida | Ejemplo | Dónde |
|---|---|---|---|
| **Forma** | Que el dato esté bien escrito | El monto es un decimal válido; la fecha existe | Zod en `shared`: frontend y API |
| **Negocio** | Que la operación tenga sentido | La cuenta es de la empresa; solo se confirma un import en `listo`; un `member` no borra cuentas | `service.ts`, solo API |
| **Cálculo** | Cómo se obtiene cada cifra | Saldo consolidado, gastos por categoría, proyección | `calculation/`, solo API |
| **Integridad** | Lo que nunca puede quedar mal guardado | Sin duplicados por `hash_dedup`; sin filas huérfanas | Restricciones de Postgres |

**Los services y `calculation/` son el único lugar con reglas de negocio.** Las
rutas no deciden, los repos no deciden y el LLM no decide. Una regla tiene un
solo lugar donde cambiarla y un solo lugar donde testearla. Las restricciones
de la base no reemplazan a los services: son la última línea, para lo que
nunca puede quedar mal aunque falle el código.

## 5. Convenciones HTTP

- **Rutas:** prefijo `/v1`, recursos en plural y en castellano, en minúscula
  con guiones (`/v1/gastos-por-categoria`). El navegador las ve como
  `/api/v1/*` por el proxy de
  [ADR-0011](../checkpoint-1/adr/0011-sesion-first-party-por-proxy.md).
- **Dinero:** string decimal en la API; `numeric(14, 2)` en Postgres. Ninguna
  cifra pasa por `number` en el camino.
- **Fechas:** `YYYY-MM-DD` para fechas contables; ISO 8601 con zona para
  instantes (`creado_en`).
- **Listados:** paginación por cursor, con `{ items, siguienteCursor }`. Las
  cuentas y las categorías son pocas y alimentan selectores: van completas, con
  `siguienteCursor: null`.
- **Operaciones largas:** `202 Accepted` con el id del recurso, y el cliente
  consulta el estado (imports).
- **Caché:** toda respuesta de `/v1` y de `/api/auth` lleva
  `Cache-Control: no-store` (ADR-0011).
- **Errores:** siempre con la misma forma.

```json
{
  "error": "import_no_confirmable",
  "message": "El import todavía se está procesando.",
  "details": { "estado": "procesando" },
  "requestId": "…"
}
```

`error` es un código estable que el frontend puede usar en un `switch`;
`message` es para mostrar; `details` es opcional. Los services lanzan errores
de dominio y el manejador central (`middleware/error-handler.ts`) los traduce.
Los errores de Zod no llegan solos al manejador: el hook de `validar()` los
convierte en un error de dominio `validacion`, con los problemas de cada campo
en `details`, y así salen con la misma forma y el mismo `requestId`. Un test de
ruta lo verifica: una entrada inválida responde `400`, `error: "validacion"` y
un `requestId`.

| Error de dominio | HTTP |
|---|---|
| Entrada inválida (Zod) | 400 `validacion` |
| Sin sesión | 401 `no_autenticado` |
| Sin permiso por rol | 403 `sin_permiso` |
| No existe o es de otra empresa | 404 `no_encontrado` |
| Estado incompatible | 409 con código propio (`import_no_confirmable`) |
| Nombre de categoría repetido en la empresa, sin distinguir mayúsculas | 409 `categoria_repetida` |
| Límite de uso del chat | 429 `limite_alcanzado` |
| Cualquier otro | 500 `error_interno`, sin detalle al cliente |

Un recurso de otra empresa responde **404, no 403**: no se confirma que exista.
Una ruta inexistente usa el mismo código, `no_encontrado`.

**Excepción:** las rutas de `/api/auth/*` responden los errores con el formato de
Better Auth (`{ code, message }`), no con este. La web tiene que manejar los dos.

## 6. Catálogo inicial de endpoints

| Módulo | Endpoint | Qué hace | Issue |
|---|---|---|---|
| Auth | `/api/auth/*` | Registro, login y organizaciones; lo resuelve Better Auth | #14 |
| Cuentas | `GET /v1/cuentas` · `POST /v1/cuentas` | Listar y crear cuentas | #18 |
| | `GET /v1/categorias` · `POST /v1/categorias` · `PATCH /v1/categorias/:id` | Categorías de la empresa; el `PATCH` solo cambia el nombre | #18 |
| Imports | `POST /v1/imports` | Valida el archivo, lo guarda en R2, encola y responde `202` | #19 |
| | `GET /v1/imports/:id` | Estado del import y, en `listo`, la previsualización de filas | #19, #23 |
| | `POST /v1/imports/:id/confirm` | Aplica las correcciones de categoría y pasa las filas válidas a `movimiento` (sección 6.1) | #22 |
| Movimientos | `GET /v1/movimientos` | Listado con filtros por fecha, cuenta y categoría, paginado | #22 |
| | `PATCH /v1/movimientos/:id` | Cambiar la categoría de un movimiento ya confirmado; puede generar una regla | #22 |
| Dashboard | `GET /v1/dashboard/resumen` | Saldo, ingresos, egresos y resultado de caja del período, y cantidad de movimientos sin categoría | #26 |
| | `GET /v1/dashboard/gastos-por-categoria` | Gastos agrupados por categoría | #26 |
| | `GET /v1/dashboard/evolucion` | Ingresos y egresos por mes | #26 |
| Chat | `POST /v1/chat` | Turno del asesor con streaming | #28 |
| | `GET /v1/conversaciones` · `GET /v1/conversaciones/:id` | Historial | #28 |

Los endpoints de F4, F6, F8 y F9 (#24, #31) se agregan con la misma forma
cuando entren al alcance.

### 6.1 Corregir categorías antes de confirmar un import

En la previsualización las filas todavía están en `import_fila`, no en
`movimiento`, así que `PATCH /v1/movimientos/:id` no sirve. Las correcciones
viajan en el cuerpo de la confirmación:

```json
POST /v1/imports/:id/confirm
{
  "correcciones": [
    { "filaId": "…", "categoriaId": "…" }
  ]
}
```

`correcciones` es opcional; sin él se confirman las categorías sugeridas. El
service:

1. Busca el import en la empresa de la sesión; si no está, `404`. Si no está en
   `listo`, `409 import_no_confirmable`.
2. Valida que cada `filaId` pertenezca a ese import y cada `categoriaId` a la
   empresa de la sesión (sección 2.1). Si alguno falla, responde `404` y no
   confirma nada.
3. En **una sola transacción**: aplica las correcciones a `import_fila`, crea
   los movimientos con `ON CONFLICT DO NOTHING` sobre `hash_dedup` y marca el
   import como confirmado. Si algo falla, no queda ni un movimiento creado ni
   un import a medio confirmar.

Las correcciones viven solo en el navegador hasta confirmar: no hay una ruta
para editar filas pendientes. Si más adelante hace falta guardarlas antes
(por ejemplo, para retomar una previsualización larga), se suma
`PATCH /v1/imports/:id/filas/:filaId` con las mismas validaciones.

## 7. Pruebas por capa

| Capa | Cómo se prueba |
|---|---|
| Esquemas de `shared` | Tests unitarios: casos válidos e inválidos |
| service | Con repos y dependencias falsas |
| repo y `calculation` | Contra PGlite con las migraciones reales, como `migraciones.test.ts` |
| routes | Con `app.request()` y services falsos: código HTTP, forma de error, validación (una entrada inválida da `400`, `error: "validacion"` y `requestId`) |
| Punta a punta | En `workerd` contra una branch efímera de Neon (#8) |
| Aislamiento | Dos empresas, cada endpoint con la sesión de la otra: siempre 404. Incluye referencias cruzadas: asignar a un movimiento propio una categoría de la otra empresa da 404 y no lo modifica (#16) |

## 8. Cómo se suma un endpoint

1. Esquema de entrada y de salida en `packages/shared/src/schemas/<module>.ts`.
2. Consulta en `repo.ts`, si hace falta una nueva.
3. Regla en `service.ts`, con su test.
4. Ruta en `routes.ts` con `validar()`, y su test.
5. Fila en la tabla de la sección 6.
