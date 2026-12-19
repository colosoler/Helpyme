# AI Decision Log — Helpyme

Bitácora obligatoria del TPI (§3 de la consigna). Registra cada fragmento de
código o diseño generado con asistentes de IA y, sobre todo, **la validación
humana**: qué se revisó, qué estaba mal y qué se corrigió.

El ingeniero es responsable del código que llega a producción, lo haya escrito
quien lo haya escrito. Una entrada sin validación humana no está terminada.

## Cómo agregar una entrada

Copiar la plantilla al final del archivo, en el mismo PR que el código.

```markdown
## AAAA-MM-DD — Título corto

- **Problema abordado:** qué desafío técnico había.
- **Prompt / Herramienta:** instrucción enviada y asistente usado.
- **Código / Arquitectura generada:** resumen de la propuesta de la IA.
- **Riesgos señalados por la IA:** lo que el propio asistente marcó para revisar.
- **Validación y corrección humana:** análisis crítico de quien revisó.
  Alucinaciones, ineficiencias o riesgos de seguridad encontrados y cómo se
  corrigieron. Firmado por el integrante (@usuario).
```

---

## 2026-09-28 — Reorganización del entregable del Checkpoint 1

- **Problema abordado:** la consigna pide una carpeta `entregas-cloud/checkpoint-1`
  con toda la información del hito; la documentación estaba suelta en `docs/`.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Hay que crear una
  carpeta "entregas-cloud" y dentro una carpeta checkpoint-1 con toda la
  información del checkpoint 1. Para saber todo lo que engloba el checkpoint 1
  debes analizar el PDF»* (se adjuntó la consigna del TPI).
- **Código / Arquitectura generada:** movió con `git mv` la arquitectura,
  diagramas, modelo de datos, infraestructura, costos, seguridad, observabilidad
  y ADR; escribió el índice `entregas-cloud/checkpoint-1/README.md`, que
  relaciona cada requisito de la consigna con su documento, y corrigió los
  enlaces relativos.
- **Riesgos señalados por la IA:** los documentos marcaban como «Listo» e
  «Implementado» archivos que no existían en el repositorio (`wrangler.toml`,
  `schema.ts`, workflows, `AI-DECISIONS.md`, health checks). La IA cambió esos
  estados a «Pendiente» antes de implementar nada. Si esos documentos se habían
  generado con un asistente, faltan las entradas correspondientes en esta
  bitácora.
- **Validación y corrección humana:** Se verificó manualmente la estructura contra la consigna y se recorrieron los enlaces del índice. Los estados inicialmente marcados como implementados fueron corregidos cuando no existían artefactos verificables.

## 2026-09-28 — Contratos de herramientas del asesor (`packages/shared`)

- **Problema abordado:** definir las siete funciones que el LLM puede invocar,
  garantizando que no pueda expresar consultas a otra empresa (ADR-0007).
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Los workspace ya
  los podemos hacer: las apps, packages, wrangler toml y el esquema drizzle,
  además el workflow de CI y AI-DECISIONS.md»*.
- **Código / Arquitectura generada:** `advisor-tools.ts` con esquemas
  `strict: true` y `additionalProperties: false`, tipos de entrada por
  herramienta y un test que falla si alguna herramienta acepta un parámetro
  relacionado con empresa, tenant u organización.
- **Riesgos señalados por la IA:**
  - Las fechas se declaran como `string` sin `format` porque no está verificado
    qué palabras clave de JSON Schema admite el modo estricto de la API de
    Anthropic. Hay que contrastarlo con la documentación vigente.
  - Los rangos (1 a 90 días, 1 a 12 meses) solo están en la descripción: el
    modelo puede ignorarlos, así que el servidor **debe** validarlos antes de
    ejecutar.
  - Los parámetros de `simularEscenario` (`tipo`, `valor`, `meses`) los propuso
    la IA; la documentación no los definía.
- **Validación y corrección humana:**  Se revisó manualmente advisor-tools.ts y se ejecutaron los tests asociados. Se verificó que existan las siete herramientas del MVP, que ninguna acepte empresa_id, tenant u organización, que los esquemas sean cerrados y que el modo de llamadas sea VALIDATED.
La validación de rangos, fechas, inyección de empresa_id, ejecución de funciones y aislamiento multi-tenant queda pendiente hasta implementar el orquestador, la autenticación y la capa de cálculo.

## 2026-09-28 — Esquema Drizzle y migración inicial (`packages/db`)

- **Problema abordado:** llevar el modelo de datos de `03-modelo-datos.md` a
  código tipado y a una migración SQL versionada.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5), mismo prompt que la
  entrada anterior.
- **Código / Arquitectura generada:** 13 tablas con `empresa_id` en toda tabla
  de negocio, montos en `numeric(14,2)`, índice único `(empresa_id, hash_dedup)`,
  los índices de la sección 4 del modelo y enums de Postgres para los campos
  con valores cerrados. Migración `0000_inicial.sql` generada con Drizzle Kit.
- **Riesgos señalados por la IA:**
  - **Inconsistencia de diseño sin resolver:** el modelo de datos pone
    `empresa_id` y `rol` en `usuario` (un usuario, una empresa), mientras que
    ADR-0008 adopta el plugin de organizaciones de Better Auth, que modela la
    membresía en una tabla aparte. El equipo tiene que decidirlo antes de
    implementar F1.
  - Las tablas propias de Better Auth (sesiones, cuentas, verificación) no están
    incluidas: se generan con su CLI en el PR de F1.
  - Valores que la IA inventó porque la documentación no los fijaba: estados de
    `cuenta_corriente` (`pendiente`, `saldada`, `anulada`), severidades de alerta
    (`info`, `media`, `alta`), convención de signo del monto (positivo =
    ingreso) y las políticas `ON DELETE`.
  - Columnas agregadas que no estaban en el diagrama: `import.nombre_archivo`,
    `import.detalle_error`, `movimiento.import_id` y `created_at` en todas las
    tablas.
- **Validación y corrección humana:** y se decidió eliminar el atributo empresa_id de la tabla usuario. Una empresa puede tener múltiples usuarios y la relación usuario-empresa se gestionará mediante la tabla membership de Better Auth. De esta forma, Better Auth será la fuente de verdad para determinar a qué empresa u organización pertenece cada usuario, evitando duplicar esa relación en el esquema propio. La incorporación de las tablas y migraciones propias de Better Auth queda pendiente de la implementación de autenticación en F1. Se decidió conservar el historial mediante borrado lógico, utilizando una marca deleted_at en lugar de eliminar físicamente empresas, usuarios o datos financieros.
Esta decisión requiere revisar las relaciones que actualmente utilizan ON DELETE CASCADE, ya que no deben eliminar en cascada el historial de la empresa. La implementación de deleted_at, los filtros de registros activos y la migración correspondiente quedan pendientes de realizarse junto con la definición final de autenticación.

## 2026-09-28 — Infraestructura como código (`apps/api/wrangler.toml`)

- **Problema abordado:** declarar Worker, R2, Queues con DLQ y cron para los
  entornos local, preview y producción.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5), mismo prompt.
- **Código / Arquitectura generada:** bloque raíz solo para `wrangler dev`,
  entornos `preview` y `production` con sus propios bindings, Workers Logs
  activado y cron a las 09:00 UTC. Se validó con `wrangler deploy --dry-run` en
  los tres entornos.
- **Riesgos señalados por la IA:**
  - **Error en la documentación original:** preview y producción compartían la
    cola `helpyme-imports`, pero una cola de Cloudflare admite un solo Worker
    consumidor. Se separaron las colas y se actualizó `04-infraestructura.md`.
  - `triggers` se hereda entre entornos en Wrangler: se anuló explícitamente en
    preview para no correr el cron dos veces.
  - **Inconsistencia sin resolver:** la documentación promete una branch de Neon
    por PR, pero hay un único Worker de preview y un único `DATABASE_URL` por
    entorno. O se acepta una branch compartida de preview, o hace falta un
    Worker por PR.
  - Los dominios de CORS (`helpyme.vercel.app`, `helpyme-git-*.vercel.app`) son
    supuestos: hay que reemplazarlos por los reales al crear el proyecto en
    Vercel.
- **Validación y corrección humana:** Se revisó apps/api/wrangler.toml y se ejecutaron correctamente los deploy --dry-run de preview y producción. Se confirmó que ambos entornos utilizan colas y buckets R2 independientes, y que el cron queda desactivado en preview.
Durante la revisión se detectó una diferencia entre la documentación y la implementación: la documentación promete una branch efímera de Neon por pull request, mientras que el entorno preview actual utiliza una única branch y un único Worker compartidos. La documentación todavía no fue corregida. Se decide mantener el entorno preview compartido durante este checkpoint y postergar el aislamiento por PR para el Checkpoint 2.

## 2026-09-28 — Esqueleto del Worker y del frontend (`apps/api`, `apps/web`)

- **Problema abordado:** tener una API desplegable con health checks, logs
  estructurados y manejo de errores, y un frontend mínimo que la consuma.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5), mismo prompt.
- **Código / Arquitectura generada:** app Hono con `/health` y `/ready`,
  middleware de `requestId` y log de acceso en JSON, CORS con lista blanca que
  acepta comodines acotados, manejador de errores sin stack al cliente,
  esqueletos del consumidor de la cola y del cron, 13 tests. Next.js 15 con una
  página que muestra el estado de la API.
- **Riesgos señalados por la IA:**
  - El consumidor todavía no procesa: hace `retry()` a propósito para que los
    mensajes terminen en la DLQ y no se pierdan. Un `ack()` los descartaría en
    silencio.
  - Los tests corren en Node, no en el runtime `workerd`. Para Checkpoint 2
    conviene evaluar `@cloudflare/vitest-pool-workers`.
  - El comodín de CORS se implementó a mano; los tests cubren intentos de colar
    otro dominio, pero es código de seguridad que merece revisión atenta.
  - Se fijaron Next.js 15 y TypeScript 5 aunque existen versiones mayores
    (Next 16, TypeScript 7), para respetar ADR-0006 y el `package.json` inicial.
- **Validación y corrección humana:** Se ejecutaron npm test, npm run typecheck y npm run build. Los tests de la API finalizaron con 13/13 casos aprobados y los tests de packages/shared con 16/16 casos aprobados. El typecheck finalizó correctamente en API, frontend, base de datos y paquetes compartidos.
El build de la API fue validado mediante wrangler deploy --dry-run para producción y finalizó correctamente. El build de Next.js 15 también compiló correctamente, generó las páginas estáticas y completó la verificación de tipos.
Se confirmó el comportamiento de /health, /ready, X-Request-Id, manejo de errores, respuestas 404 y lista blanca de CORS. También se verificó que las herramientas del asesor no acepten parámetros de empresa y utilicen esquemas cerrados.
Como riesgos pendientes, los tests todavía se ejecutan en Node y no en workerd, el consumidor de imports aún no procesa mensajes y el frontend continúa siendo un esqueleto mínimo. La validación corresponde al alcance implementado en este checkpoint.

## 2026-09-28 — Workflow de CI/CD

- **Problema abordado:** validación automática de cada PR y despliegue continuo,
  como pide la consigna.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5), mismo prompt.
- **Código / Arquitectura generada:** `.github/workflows/ci.yml` con typecheck,
  tests, un chequeo que falla si `schema.ts` cambió sin migración, y build
  (incluye el dry-run de Wrangler). Job de deploy que aplica migraciones y
  despliega el Worker, condicionado a la variable `DEPLOY_ENABLED`.
- **Riesgos señalados por la IA:**
  - El deploy aplica migraciones contra producción antes de desplegar el código.
    Solo es seguro si cada migración es compatible hacia atrás, regla que hoy
    depende de la revisión humana.
  - El workflow no pudo ejecutarse en GitHub desde la sesión; se verificaron
    localmente los mismos comandos (`npm ci`, typecheck, tests, build).
- **Validación y corrección humana:** La validación quedó confirmada localmente y mediante GitHub Actions: el PR pasó correctamente el workflow de CI/CD. Se verificaron tests, typecheck, build y sincronización entre el esquema Drizzle y las migraciones. No se detectaron cambios de esquema sin migración asociada. El despliegue real continúa desactivado hasta provisionar las cuentas y secretos necesarios.

## 2026-09-28 — Migración del asesor de Anthropic Claude a Google Gemini

- **Problema abordado:** el equipo decidió usar Gemini como modelo del asesor
  (commit `008639e` en el one-pager); el resto del entregable y el código
  seguían diciendo Anthropic Claude.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Cambiamos a
  Gemini. Vamos a utilizar la IA de Gemini, por lo que hay que cambiar lo
  demás. En esta misma rama.»*
- **Código / Arquitectura generada:** ADR-0010 que reemplaza a ADR-0007 con
  `gemini-3.8-flash`; contratos del asesor en formato `FunctionDeclaration` de
  Gemini (`parametersJsonSchema` y modo `VALIDATED`); variables de entorno
  `GEMINI_API_KEY` y `GEMINI_MODEL`; costos recalculados; diagramas,
  arquitectura, seguridad, infraestructura, README y one-pager actualizados.
  Modelo, precios, caché y formato de funciones se relevaron de la
  documentación oficial de Google el 28/09/2026.
- **Riesgos señalados por la IA:**
  - **Las razones del cambio en ADR-0010 las redactó la IA** (costo, capa
    gratuita, modo `VALIDATED`, llamadas en paralelo). El equipo tiene que
    confirmar que son las suyas: es lo que se va a defender.
  - El caché implícito de Gemini exige 4.096 tokens de prefijo y el del asesor
    ronda los 2.000: la palanca de costo principal del diseño original no
    aplica. Se documentó en lugar de suponer un descuento.
  - El precio de `gemini-3.8-flash` se duplica el 01/01/2027; las estimaciones
    usan el precio de 2027.
  - La capa gratuita de Gemini permite a Google usar el contenido: no se puede
    usar con datos reales. Verificar contra los términos vigentes.
  - La tabla de escala del documento de costos original era inconsistente: a
    100 y 500 empresas, el costo del LLM solo superaba el total declarado. Se
    rehízo con precios de Neon relevados, pero las horas de cómputo son
    supuestos.
  - Gemini 3.8 Flash tiene menos capacidad de razonamiento que `claude-opus-5`.
    Hace falta un set de preguntas de evaluación antes del Checkpoint 2.
- **Validación y corrección humana:** Se ejecutó una búsqueda global de referencias a Anthropic, Claude y ANTHROPIC_API_KEY. Las coincidencias restantes corresponden únicamente a antecedentes, comparaciones de costos, riesgos documentados y al ADR-0007, que figura explícitamente como reemplazado por ADR-0010. No se encontraron dependencias ni variables operativas de Anthropic. La configuración activa utiliza Gemini mediante GEMINI_API_KEY, GEMINI_MODEL, parametersJsonSchema y modo VALIDATED.

## 2026-10-11 — Plan de trabajo e issues del Checkpoint 2

- **Problema abordado:** a cuatro semanas del Checkpoint 2 el repositorio tenía
  solo el esqueleto del Checkpoint 1, sin nada desplegado, sin issues y sin
  reparto de tareas entre los integrantes.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Analizando esto y
  toda la documentación actual del repositorio, ¿puedes armar un plan a seguir
  para empezar el Checkpoint 2?»* (se adjuntó la consigna del TPI). La IA
  propuso tres alcances y tres formas de ejecución; el integrante eligió
  «camino de demo + extras» y «plan en el repositorio + issues», sin código.
- **Código / Arquitectura generada:** carpeta `entregas-cloud/checkpoint-2/`
  con el plan (`01-plan.md`: alcance, frentes, cronograma, tareas, estrategia
  de pruebas y riesgos) y el índice del hito. En GitHub, el milestone
  «Checkpoint 2», seis etiquetas y 31 issues (#2 a #32) con criterio de
  aceptación y dependencias, sin asignar. No se generó código de producto.
- **Riesgos señalados por la IA:**
  - **El recorte de alcance lo propuso la IA** y lo aceptó un solo integrante:
    F2 (Mercado Pago), F11 (simulador) y XLSX pasan a la Defensa Final. El
    equipo completo tiene que confirmarlo.
  - **El diagnóstico de cookies entre sitios es un razonamiento, no una
    prueba.** La IA concluyó que la sesión `SameSite=Lax` no viaja entre
    `*.vercel.app` y `*.workers.dev` y recomendó *rewrites* de Next. ADR-0011
    (#12) tiene que confirmarlo contra el sistema desplegado.
  - Tres supuestos técnicos sin verificar, cada uno convertido en un spike:
    que Better Auth funcione con el driver HTTP de Neon (#14), que
    `@cloudflare/vitest-pool-workers` sea compatible con la versión de Vitest
    del repositorio (#8) y que el streaming del chat atraviese el rewrite de
    Vercel (#28).
  - Los huecos del esquema (import sin estado `confirmado`, `movimiento` sin
    proveedor, saldo sin definir, `alerta` sin idempotencia, colisión de
    `hash_dedup` entre movimientos idénticos) los detectó la IA leyendo
    `schema.ts` contra los contratos. Señaló el problema; la solución de cada
    uno no está decidida.
  - Los tamaños y las semanas de cada tarea son estimaciones de la IA, hechas
    sin conocer la disponibilidad real de cada integrante.
  - La IA no pudo consultar GitHub Projects porque el token no tenía ese
    permiso: no verificó si el tablero existe.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  revise el PR de este plan.

## 2026-10-12 — ADR-0011 a 0013 y corrección de la documentación del Checkpoint 1

- **Problema abordado:** tres diferencias entre lo documentado en el
  Checkpoint 1 y lo que se puede implementar: la cookie de sesión no viaja
  entre el frontend y la API, el esquema contradecía a ADR-0008 sobre la
  pertenencia del usuario a la empresa, y la documentación prometía un entorno
  aislado por PR que no existe (issue #12).
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Resolver los
  problemas que encontraste al releer todo»*, después de aprobar el plan del
  Checkpoint 2.
- **Código / Arquitectura generada:** ADR-0011 (el frontend hace de proxy
  inverso de la API con rewrites de Next), ADR-0012 (`empresa` y `usuario` son
  las tablas de Better Auth; rol y pertenencia en la membresía) y ADR-0013
  (preview compartido, branch efímera de Neon por corrida del CI). Corrección
  de `01-arquitectura`, `02-diagramas`, `03-modelo-datos`, `04-infraestructura`
  y `06-seguridad`. Tag `v0.1` sobre el commit entregado el 28/09, antes de
  editar. Sin código de producto.
- **Riesgos señalados por la IA:**
  - **Qué se verificó y qué no.** Contra fuentes oficiales, el 12/10/2026: que
    `vercel.app` y `workers.dev` están en la Public Suffix List; que Better
    Auth recomienda el proxy inverso para este caso y soporta `modelName`,
    `fields` y `generateId: "uuid"`; que Vercel respeta el `Cache-Control` del
    origen en los rewrites externos. **Nada se probó contra un sistema
    desplegado**, porque no hay ninguno.
  - **Tres comportamientos quedaron como supuestos**, con alternativa escrita
    en el ADR: que una subida de 10 MB pase por el rewrite (#19), que el
    streaming del chat no quede en buffer (#28) y que el adaptador de Drizzle
    de Better Auth funcione sin transacciones interactivas (#14).
  - **`Cache-Control: no-store` es un control nuevo** que no estaba en ningún
    documento: sin él, el CDN de Vercel podría cachear una respuesta
    financiera. Hay que implementarlo en el Worker y testearlo.
  - Las razones de cada ADR las redactó la IA a partir de la documentación
    existente y de la decisión del equipo del 28/09. Quien los apruebe tiene
    que poder defenderlas como propias.
  - ADR-0012 fija el mapeo de tres modelos, pero las columnas que Better Auth
    exige en `empresa` y `usuario` no se conocen hasta correr su CLI (#14).
  - Los límites del plan Hobby de Vercel (10 GB de transferencia, 120 s por
    request proxeado) salen de la página de límites consultada ese día y
    cambian con frecuencia.
  - Se editaron documentos ya entregados. El tag `v0.1` conserva la versión
    presentada, pero la cátedra tiene que poder distinguir qué cambió: quedó
    listado en `entregas-cloud/checkpoint-2/README.md §3`.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  revise el PR.

## 2026-10-12 — Migración `0001`: integridad del historial y staging de imports

- **Problema abordado:** el esquema del Checkpoint 1 no permitía implementar el
  camino de demo sin romper garantías: `usuario.empresa_id` seguía presente
  aunque el equipo había decidido quitarlo, un import no tenía cómo esperar la
  confirmación del usuario, y faltaban el proveedor del movimiento, el saldo
  inicial de las cuentas y la idempotencia de las alertas (issue #13).
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Resolver los
  problemas que encontraste al releer todo»*, el mismo pedido que la entrada
  anterior.
- **Código / Arquitectura generada:** cambios en `packages/db/src/schema.ts` y
  migración `0001` generada con Drizzle Kit: `usuario` sin `empresa_id` ni
  `rol`; `deleted_at` en `empresa` y `usuario`; claves foráneas a `empresa`,
  `cuenta` y `usuario` de `CASCADE` a `RESTRICT`; tabla `import_fila` y estado
  `confirmado`; `import.cuenta_id`; `movimiento.contacto_id`;
  `cuenta.saldo_inicial` con su fecha; `alerta.clave_dedup`;
  `mensaje.empresa_id`. ADR-0014 y `03-modelo-datos §3.6 a §3.10`. Once tests
  del esquema sobre un PostgreSQL embebido (PGlite) y un test de contrato entre
  `ESTADOS_IMPORT` y el enum de la base.
- **Riesgos señalados por la IA:**
  - **Tres decisiones de diseño son de la IA y nadie del equipo las pidió.**
    Hay que confirmarlas o cambiarlas antes de construir encima:
    1. *Staging en lugar de una marca.* El plan decía «agregar el estado
       `confirmado`»; la IA eligió una tabla aparte (`import_fila`) y cambió el
       flujo de ADR-0005. Afecta a los issues #21 y #22.
    2. *Saldo inicial anclado a una fecha*, con los dos campos opcionales. La
       consecuencia es que una cuenta sin saldo declarado no tiene saldo: la
       interfaz tiene que decirlo.
    3. *El número de ocurrencia dentro del hash de deduplicación.* Está
       documentado en `03-modelo-datos §3.2` pero no implementado: lo hace el
       parser (#20). Tiene un caso límite sin resolver, escrito ahí mismo.
  - **`mensaje.empresa_id` no estaba en el plan.** La IA lo encontró al escribir
    un test que recorre el catálogo: `mensaje` era la única tabla de negocio que
    incumplía la regla de oro. No hay clave compuesta que obligue a que
    coincida con el de la conversación.
  - **`usuario.rol` se eliminó junto con `empresa_id`.** El equipo solo había
    decidido lo segundo; la IA lo extendió porque un rol sin empresa no
    significa nada (ADR-0012).
  - **`deleted_at` solo está en `empresa` y `usuario`.** El equipo habló de
    «datos financieros»; la IA no lo puso en `movimiento` porque el MVP no
    tiene ninguna operación que borre uno, y cada consulta habría tenido que
    filtrarlo. Si se quiere borrado lógico de movimientos, es otra migración.
  - **La migración falla si `alerta`, `import` o `mensaje` tienen filas**: les
    agrega columnas `NOT NULL` sin valor por defecto. Hoy ningún código escribe
    en ellas y no hay entornos desplegados. Se verificó que sí aplica sobre una
    base con empresas, usuarios, cuentas, movimientos y conversaciones.
  - **Se probó contra PGlite, no contra Neon.** Es PostgreSQL, pero no es el
    motor ni el driver de producción. El criterio «aplicada en una branch de
    Neon» del issue queda pendiente hasta tener la cuenta (#3).
  - **Drizzle Kit pide una terminal interactiva** cuando una tabla pierde y gana
    columnas a la vez. La IA le respondió por un pipe con la opción por defecto
    («crear columna») y verificó en el SQL que `usuario` no tuviera ningún
    renombre. Quien regenere una migración así tiene que hacerlo en una
    terminal real.
  - Se agregó una dependencia de desarrollo, `@electric-sql/pglite`.
  - `movimiento.contacto_id` existe, pero nada lo completa todavía: sin un
    mecanismo que asigne el proveedor, `getGastosPorProveedor` devuelve todo
    como «sin proveedor».
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  revise el PR.

## 2026-12-01 — Parser CSV, normalización y `hash_dedup` (#20)

- **Problema abordado:** la ingesta necesita convertir el texto de un extracto
  en filas normalizadas con su `hash_dedup` antes de que exista el consumidor
  de la cola (#21). Es la lógica donde un error se propaga a todos los
  indicadores.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Comencemos con la
  implementación del issue #20: parser CSV, normalización y `hash_dedup`.»*
- **Código / Arquitectura generada:**
  - `packages/shared/src/schemas/common.ts`: primeros esquemas Zod compartidos
    (`monto`, `fecha`, `id`, `paginacion`, `errorApi`), con sus tests. Se
    agregó `zod` como dependencia de `shared`.
  - `apps/api/src/modules/imports/statement/`: lectura de CSV sin dependencias
    (BOM, CRLF, `,` o `;`, comillas), normalización de fechas, montos y
    descripciones sin pasar por `number`, formato genérico configurable
    (columna única o débito/crédito), `hash_dedup` con número de ocurrencia
    (SHA-256 con Web Crypto) y `procesarExtracto`, que reporta cada fila
    inválida con su número y motivo sin abortar el archivo.
  - 84 tests nuevos en `apps/api/test/imports/` y `packages/shared/test/`.
- **Riesgos señalados por la IA:**
  - **Falta el formato de un banco real.** El issue pide al menos uno; la IA
    no tiene extractos reales y no inventó un formato. Hay solo el genérico
    configurable, y los tests usan extractos sintéticos. Hay que sumar un
    extracto real anonimizado, su formato en `FORMATOS_CONOCIDOS` y su test
    antes de cerrar #20.
  - **Decisiones de normalización tomadas por la IA:** ante empate de
    separadores gana `;`; los años de dos dígitos se leen como 20xx; un monto
    con más de dos decimales distintos de cero se rechaza en lugar de
    redondearse; un débito se guarda como monto negativo. Hay que validarlas
    contra extractos reales.
  - **El hash lleva el prefijo de versión `v1:`.** Si la regla cambia, los
    hashes viejos dejan de coincidir con los nuevos y la deduplicación contra
    movimientos ya confirmados se rompe; un cambio de versión necesita
    migración.
  - El número de fila que se reporta es la línea del archivo (el encabezado es
    la 1), no el índice de la fila de datos.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  revise el PR.
- **Correcciones tras la revisión del PR:** el revisor ejecutó casos puntuales
  del parser y encontró cinco problemas; se corrigieron con Claude Code y cada
  uno tiene su test:
  - Una fila con más o menos celdas que el encabezado se rechaza con su número
    de línea (`05/01/2026,Venta,1,50` ya no se lee como `1.00`); un encabezado
    con una columna requerida repetida rechaza el archivo.
  - Un archivo que termina dentro de comillas devuelve un error estructural con
    la línea donde empezó el registro, en vez de tragarse las filas siguientes.
  - En formatos débito/crédito la columna fija el sentido: el débito se guarda
    negativo aunque venga como `-1.500,00` o `(1.500,00)`, y `$ 0,00` cuenta
    como vacío porque se normaliza antes de decidir. El signo de la celda no
    indica reversiones en este tipo de formato.
  - `U$S`, `USD`, `US$`, `EUR` y similares se rechazan por fila; `ARS` y `$`
    se aceptan.
  - La cuenta de destino entra en el `hash_dedup` (`procesarExtracto` ahora
    recibe `cuentaId`), sin cambiar el índice `(empresa_id, hash_dedup)`.
    Actualizado `03-modelo-datos` §3.2.

## 2026-12-01 — Vercel AI SDK como cliente del LLM (ADR-0015)

- **Problema abordado:** el frente D (orquestador, chat con streaming y chat
  del frontend) es el de más riesgo del Checkpoint 2, y con `@google/genai`
  había que escribir a mano el bucle de herramientas y el protocolo de
  streaming.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Para
  facilitar el cambio entre modelos de IA se opta por utilizar la herramienta
  Vercel AI SDK»*. La IA recomendó adoptarlo y el
  integrante lo aprobó.
- **Código / Arquitectura generada:** ADR-0015, que precisa a ADR-0010 (mismo
  modelo, cambia el cliente). Se actualizaron el índice de ADR y el stack del
  README. No se generó código de producto ni se instalaron dependencias: eso
  queda para #27.
- **Riesgos señalados por la IA:**
  - **El modo `VALIDATED` de Gemini puede no estar disponible desde
    `@ai-sdk/google`.** La validación del esquema pasaría de la decodificación
    del proveedor al servidor. La IA no lo verificó; queda como comprobación
    obligatoria de #27.
  - Los nombres de la API del SDK (`streamText`, `stopWhen`,
    `toUIMessageStreamResponse`, `useChat`) son los de la versión mayor
    vigente según la IA; hay que confirmarlos al instalarlo.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  revise el PR de este ADR.
- **Correcciones tras la revisión del PR:** el revisor señaló que
  `jsonSchema()` sin `validate` no valida en el servidor y que `@ai-sdk/google`
  activa `VALIDATED` con `strict: true`, no con `providerOptions`. Se corrigió
  el ADR con Claude Code: el `inputSchema` debe ser Zod estricto o
  `jsonSchema(schema, { validate })`; #27 exige un test con campo extra, tipo
  incorrecto y campo ausente sin invocar la capa de cálculo, y verificar en el
  JSON enviado a Gemini si aparece `VALIDATED` con la versión instalada.

## 2026-12-01 — Arquitectura interna de la API (ADR-0016)

- **Problema abordado:** la documentación del Checkpoint 1 define la API desde
  afuera, pero no cómo se organiza por dentro. Antes de que los cuatro frentes
  empiecen a escribir código hacía falta acordar dónde van las reglas de
  negocio, cómo se valida, cómo se comunican los errores y cómo se comparten
  los contratos con el frontend.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Antes de empezar
  con el código, planifiquemos la arquitectura de la API.»*, seguido de
  *«¿Es posible centralizar las validaciones de Zod en un paquete compartido
  para que las usen tanto el frontend como la API? ¿Dónde se ubican
  actualmente las reglas de negocio?»*. El integrante aprobó la propuesta de la IA.
- **Código / Arquitectura generada:** `entregas-cloud/checkpoint-2/02-arquitectura-api.md`
  (módulos, capas, aislamiento por empresa, contratos Zod en `packages/shared`,
  dónde va cada validación, convenciones HTTP, catálogo de endpoints y pruebas)
  y ADR-0016. No se generó código de producto ni se instalaron dependencias.
- **Riesgos señalados por la IA:**
  - **El catálogo de endpoints es una propuesta** armada a partir de los
    issues y del plan. Cada frente puede ajustarlo, pero tiene que actualizar
    la tabla del documento.
  - **No está probado que el cliente tipado de Hono (`hc<AppType>`) compile en
    Next sin arrastrar código del Worker.** El ADR deja un plan B.
  - El documento enlaza a los ADR 0011 y 0012, que todavía no están en `main`:
    esos enlaces funcionan recién cuando se mergee la rama que los contiene.
  - Más archivos por funcionalidad: para un CRUD simple, las cuatro capas son
    más de lo necesario.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  revise el PR de este diseño.
- **Correcciones tras la revisión del PR:** se corrigieron con Claude Code los
  tres puntos del revisor: (1) cada lectura, escritura y referencia se valida
  dentro de la empresa de la sesión, y #16 suma el caso de una categoría de
  otra empresa asignada a un movimiento propio (404, movimiento intacto);
  (2) `POST /v1/imports/:id/confirm` recibe las correcciones por `filaId`,
  valida fila e import, y aplica correcciones, crea movimientos y confirma en
  una sola transacción; (3) las rutas validan con un hook compartido de
  `zValidator` que emite la forma de error común, con su test de ruta, y los
  errores globales se tipan con `errorApi` porque `hc` no los infiere.


## 2026-12-05 — Lint, auditoría y Dependabot en CI (#6)

- **Problema abordado:** `npm run lint` no ejecutaba un linter y el CI no
  auditaba las dependencias. Faltaba programar las actualizaciones de npm
  y GitHub Actions.
- **Prompt / Herramienta:** Codex. «Arrancá a resolver el issue en esta rama
  y decime cualquier cosa que deba hacer yo».
- **Código / Arquitectura generada:** Biome en la raíz para compartir un
  linter y un formateador en los workspaces con una sola configuración.
  El job `validate` ejecuta lint y `npm audit --audit-level=high`.
  Dependabot revisa npm y GitHub Actions una vez por semana.
- **Riesgos señalados por la IA:** activar la auditoría sobre el lockfile
  anterior bloqueaba el CI. Se actualizaron dependencias dentro de sus
  rangos y se agregó un override de PostCSS acotado a Next 15, que fija
  una versión anterior en su manifiesto. Revisar el override al actualizar
  Next a una versión que ya incluya un PostCSS corregido. `npm ls postcss`
  puede informar un error de árbol por este override, ya que Next declara
  `postcss@8.4.31` de forma exacta. El override se mantiene para que la
  auditoría no encuentre vulnerabilidades altas o críticas.
- **Verificación técnica:** con Node 22.18.0 pasaron `npm ci`, lint,
  typecheck, los 29 tests, la generación sin cambios de migraciones y el
  build. `npm audit --audit-level=high` pasó sin hallazgos altos ni críticos.
  Quedan cuatro hallazgos moderados en la cadena de `drizzle-kit`.
- **Validación y corrección humana:** revisé el diff y confirmé que el CI
  ejecuta lint, verifica el formato y bloquea vulnerabilidades altas o
  críticas. Verifiqué que Dependabot está configurado semanalmente para npm
  y GitHub Actions, y que el override de PostCSS se aplica solo a Next.
  — @FrancoArcee

## 2026-12-06 — Capa de cálculo financiero (#25)

- **Problema abordado:** el dashboard y el asesor necesitan calcular las
  mismas cifras a partir de los movimientos de cada empresa.
- **Prompt / Herramienta:** Codex. El integrante pidió resolver el próximo
  issue siguiendo el flujo acordado y confirmó la rama de trabajo del #25.
- **Código / Arquitectura generada:** consultas SQL parametrizadas para el
  resumen, los rankings y la evolución mensual. Los montos se agregan como
  `numeric` y salen como strings. La validación comprueba las fechas y el orden
  del rango antes de consultar. Se agregó un fixture SQL reutilizable para los
  tests, el set de evaluación del asesor y la demo.
- **Decisiones para revisar:** el saldo cierra a `hasta` y lista las cuentas
  sin ancla disponible a esa fecha. Puede haber saldo histórico en un período
  sin movimientos. La evolución devuelve todos los meses del período y usa
  ceros en los que no tienen movimientos.
  Un gasto cuenta para un proveedor si `contacto_id` apunta a un proveedor de
  la empresa. El fixture asigna el proveedor explícitamente para la demo.
  Los imports genéricos quedan como «sin proveedor» hasta que se defina cómo
  asignarlo durante la carga o la revisión.
- **Riesgos señalados por la IA:** el planificador puede elegir planes
  distintos según los datos de Neon. La prueba local usa las migraciones y
  `EXPLAIN (ANALYZE, BUFFERS)` de PGlite. Queda la comprobación con el harness
  de workerd y la branch efímera de Neon del #8.
- **Verificación técnica:** con Node 22.18.0 pasaron typecheck y los 56 tests
  del monorepo, 15 del cálculo. Los cuatro planes de consulta usaron
  `movimiento_empresa_fecha_idx` sobre el historial sintético de 20.000
  movimientos adicionales.
- **Validación y corrección humana:** confirmé que los importes se calculan
  en SQL, que las consultas filtran por empresa y que el saldo parte del
  cierre declarado de cada cuenta. Revisé también cómo se informan las cuentas
  excluidas, los períodos sin movimientos y los meses vacíos de la evolución.
  La validación contra Neon queda pendiente del #8. — @FrancoArcee

## 2026-12-16 — Contrato del contexto autenticado (#15)

- **Problema abordado:** los frentes C y D necesitan programar sus rutas de
  `/v1` contra `empresaId` y `usuarioId` antes de que exista el middleware de
  autenticación. #15 pide un PR previo con solo ese contrato de tipos.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). El integrante pidió
  implementar los issues del frente B; este es el primer paso del plan.
- **Código / Arquitectura generada:** `SesionVariables` y `AppEnvAutenticado`
  en `apps/api/src/env.ts`, y `apps/api/test/contexto-autenticado.test.ts` con un módulo
  de ejemplo que lee la sesión del contexto.
- **Decisiones para revisar:** `empresaId` y `usuarioId` no se agregan a
  `Variables`, como dice el issue, sino a un tipo aparte. `Variables` lo usan
  también `/health` y `/ready`, que no tienen sesión: ahí el compilador los
  daría por presentes y valdrían `undefined`. Los módulos de `/v1` usan
  `new Hono<AppEnvAutenticado>()`. El rol de la membresía no entra en el
  contrato todavía; se suma en #15 si algún service lo necesita.
- **Riesgos señalados por la IA:** ninguno en tiempo de ejecución, porque el
  PR solo agrega tipos y un test. El middleware real llega en #15. El tipo
  aparte no impide montar un módulo `Hono<AppEnvAutenticado>` en `/v1` sin el
  middleware, porque `app.route()` de Hono no lo verifica. Eso lo cubre el
  resto del #15: el middleware se monta una sola vez en `/v1/*` y un test
  espera 401 sin sesión. Además, el contrato se aparta del texto del issue, y
  quienes escriban rutas de `/v1` tienen que usar `AppEnvAutenticado`.
- **Verificación técnica:** con Node 22.24.0 pasaron lint, formato, typecheck
  y los tests del monorepo, más los dos nuevos. Con un archivo temporal se
  comprobó que `c.get("empresaId")` en una ruta tipada con `AppEnv` no compila
  (TS2769).
- **Validación y corrección humana:** revisé por qué el contrato no va en
  `Variables`, como pide el issue. Si estuviera ahí, el compilador daría
  `empresaId` por presente en `/health`, `/ready` y en cualquier ruta que
  corra sin sesión, donde en realidad vale `undefined`. Ese `undefined` puede
  terminar en un error 500, en una consulta vacía o, con un filtro armado de
  forma condicional, en datos de todas las empresas. Descarté hacerlo opcional
  (`empresaId?: string`), porque obliga a chequearlo en cada handler y
  termina resuelto con `!`. Evalué las contras: se aparta del texto del issue,
  y no garantiza por sí solo que el middleware esté montado. Ninguna favorece
  la alternativa, así que acepto el tipo aparte. — @DanteBarbe

## 2026-12-16 — Spike de Better Auth sobre el driver HTTP de Neon (#14)

- **Problema abordado:** antes de escribir la autenticación había que saber si
  Better Auth funciona en Workers con el driver HTTP de Neon, que no tiene
  transacciones interactivas, y si acepta el mapeo de tablas del ADR-0012.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). El integrante pidió
  arrancar el spike del #14.
- **Código / Arquitectura generada:** configuración de Better Auth en
  `apps/api/src/auth.ts`, montada en `/api/auth/*`; tablas de identidad en
  `packages/db/src/schema.ts`, generadas con la CLI de Better Auth y ajustadas
  a las convenciones del esquema; migración `0002`; resultado del spike en el
  ADR-0012; actualización de la regla de oro en `migraciones.test.ts`.
  Después, los tests de auth en `apps/api/test/auth.test.ts`, el tipo
  `EscrituraAtomica` en `packages/db` y la reparación del usuario sin
  empresa, con el ADR-0017.
- **Decisiones para revisar:**
  - **Usuario sin empresa** (ADR-0017, que precisa al ADR-0012): la empresa y la
    membresía `owner` ya no se crean en el hook `user.create.after`, sino en
    el hook de creación de sesión, si el usuario no tiene membresía. En el
    registro usa `nombreEmpresa`; en el login de un usuario que quedó sin
    empresa, la crea con su nombre. El integrante eligió esta opción frente a
    deshacer el registro, meter todo en una transacción con el driver
    WebSocket o solo rechazar la sesión; las razones están en el ADR-0017.
  - `EscrituraAtomica`: el alta de la empresa no llama a `db.batch` directo, sino a
    una función que recibe las escrituras armadas sobre el cliente que ella
    elige. En producción es `db.batch` de Neon; en los tests, una transacción
    de PGlite, que no tiene `batch`. `crearAuth` recibe `DbBase` (el tipo
    común de los dos drivers) y `createApp` recibe la fábrica de auth por
    inyección, como ya hacía con `pingDatabase`.
  - Los tests de auth corren de punta a punta por la app de Hono, con PGlite y
    las migraciones reales: registro (empresa, membresía `owner`, empresa
    activa, nombre por defecto, email repetido, contraseña hasheada), atributos
    de la cookie, login correcto e incorrecto, email inexistente indistinguible
    de una clave mala, logout, request sin sesión o con una cookie inventada,
    que ningún log contenga contraseñas, el secreto ni los tokens, y el
    usuario sin empresa: el alta que falla a mitad no deja una empresa a
    medias, el login siguiente la repara, y un login normal no crea otra.
  - `transaction: false` en el adaptador. Se leyó su código: con PostgreSQL
    no llama a `db.transaction`.
  - La empresa y la membresía `owner` se crean juntas en un `db.batch`, que
    es atómico (se probó contra Neon que un fallo revierte todo).
  - El nombre de la empresa sale de un campo `nombreEmpresa` del registro; si
    no viene, se usa el nombre del usuario.
  - `empresa.slug` tiene un valor por defecto aleatorio, para que los inserts
    del dominio (fixtures, seeds) no lo necesiten.
  - `membresia.rol` solo admite `owner` y `member` (restricción `check`).
  - `membresia` e `invitacion` referencian a `empresa` con RESTRICT, como el
    resto del dominio; `sesion` y `cuenta_acceso` se borran con el usuario.
- **Riesgos señalados por la IA:** el usuario lo inserta Better Auth antes de
  crear la empresa y sin transacción, así que un fallo deja un usuario sin
  empresa hasta su próximo login. Ese registro responde 500 y el email queda
  tomado: la web (#17) tiene que sugerir iniciar sesión. Dos logins
  simultáneos de un usuario sin empresa pueden crear dos empresas (carrera
  aceptada en el ADR-0017). Si se implementan invitaciones, el hook tiene que
  cambiar. Los tests automáticos usan PGlite, no el driver HTTP de Neon ni
  workerd: la atomicidad de `db.batch` se verificó contra Neon con un script,
  no con un test automático.
- **Verificación técnica:** contra `wrangler dev` (workerd) y la rama `dev`
  de Neon: registro, login correcto e incorrecto, logout, sesión, empresa
  activa, cookie `HttpOnly; Secure; SameSite=Lax` y 403 para un origen no
  confiable. Los logs no muestran contraseñas, emails ni tokens. Pasan lint,
  formato, typecheck y los tests del monorepo. Para comprobar que los tests
  de auth detectan fallas, se rompió a propósito el hook de sesión (empresa
  activa vacía) y el rol de la membresía: en cada caso falló el test que
  corresponde. Después del refactor se repitió la prueba a mano contra
  `wrangler dev` y la rama `dev` de Neon, con el mismo resultado: el registro
  por `db.batch` crea la empresa y la membresía y deja la empresa activa en la
  sesión. Con la reparación también se probó contra Neon: a un usuario de
  prueba se le borraron la empresa y la membresía (como tras un registro
  fallido), y el login siguiente le creó una empresa con su nombre, como
  `owner` y activa en la sesión; un login normal no crea otra. También se
  repitió contra Neon, con `escrituraAtomicaNeon` (el código actual), que un
  fallo a mitad del batch revierte todo: una empresa válida seguida de una
  membresía que viola una clave foránea no deja la empresa guardada, mientras
  que el mismo batch sin la sentencia inválida sí la guarda.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  apruebe el PR.

## 2026-12-16 — Endpoints del dashboard (#26)

- **Problema abordado:** exponer por REST la capa de cálculo para el dashboard,
  con el `empresaId` solo desde la sesión, aunque el middleware de Better Auth
  (#15) todavía no existe.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«Arrancá con los
  endpoints del dashboard»*, sobre el issue #26.
- **Código / Arquitectura generada:** `GET /v1/dashboard/resumen`,
  `/gastos-por-categoria` y `/evolucion` en `modules/dashboard/routes.ts`;
  `periodoSchema` en `shared`; `validar()` con el `validator` de Hono y Zod;
  `requireSesion()` con una función `resolveSesion` inyectable por `AppDeps`,
  que por defecto responde 401 y deja `empresaId` y `usuarioId` en el contexto
  de `AppEnvAutenticado` (#50); `Cache-Control: no-store` en `/v1`;
  `getMovimientosSinCategoria` en la capa de cálculo; tests contra PGlite con
  el fixture de cifras conocidas y casos de aislamiento.
- **Riesgos señalados por la IA:** `validar()` usa el `validator` de Hono en
  vez de `@hono/zod-validator` (02-arquitectura-api §3) para no sumar una
  dependencia; la forma del error es la misma. No hay `service.ts` porque no
  hay reglas que agregar. Sin #15 todo `/v1` responde 401 en producción. La
  latencia p95 contra Neon no se midió.
- **Validación y corrección humana:** pendiente. Firmado por el integrante
  (@usuario).

## 2026-12-19 — Middleware de sesión y capa de datos por empresa (#15)

- **Problema abordado:** `/v1` respondía siempre 401 porque faltaba conectar la
  sesión de Better Auth con el `empresaId` del contexto, y no había una capa de
  datos que obligara a filtrar por empresa.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). El integrante pidió
  implementar el #15, el paso acordado después del registro y el login (#14):
  que `/v1` tome la empresa y el usuario de la sesión de Better Auth, y que
  ninguna consulta de negocio pueda salir sin el filtro por empresa. La IA
  trabajó con los criterios de aceptación del issue, los ADR 0011, 0012 y 0016,
  y el comentario de @colosoler en el #15, que pedía completar la función
  `resolveSesion` del #26 en vez de crear otro middleware. Al revisar el
  resultado, el integrante preguntó si convenía filtrar las bajas antes de
  buscar la membresía, si los códigos de error respetaban un solo idioma y cómo
  mitigar los riesgos señalados.
- **Código / Arquitectura generada:** `resolve-session.ts`, que completa la
  función `resolveSesion` que dejó el #26; `repos(db, empresaId)` en
  `apps/api/src/repos`; `ErrorDominio` en `lib/errors.ts`; `no-store` también en
  `/api/auth/*`; tests de sesión, repos y errores; 02-arquitectura-api §1, §2.1
  y §5.
- **Decisiones para revisar:**
  - **La empresa activa de la sesión no alcanza.** En cada request se comprueba
    la membresía y el `deleted_at` del usuario y de la empresa. Cuesta una
    consulta más por request; a cambio, una baja corta el acceso en el momento.
  - **Todos los rechazos son el mismo 401.** No se le dice al cliente si fue por
    una baja o por falta de membresía.
  - **El login rechaza las bajas** con 403, a pedido del integrante: la primera
    versión dejaba iniciar sesión y recién `/v1` respondía 401. Se comprueba en
    el hook que crea la sesión (ADR-0017), con la contraseña ya verificada, así
    que el motivo no lo ve quien no la conoce. A quien tiene su única empresa de
    baja no se le crea otra.
  - **`/v1` no renueva la sesión** (`disableRefresh`). Si la renovara, la base
    tendría el vencimiento nuevo y el navegador, la cookie vieja.
  - **Un repo genérico por tabla**, en lugar de escribir a mano el filtro en
    cada módulo. `empresaId` e `id` se descartan también en ejecución, no solo
    en los tipos, por si llega un objeto armado con datos del cliente.
  - **Códigos de error:** una ruta inexistente pasa de `not_found` a
    `no_encontrado`, y una `HTTPException` ya no usa su mensaje como código. Es
    lo que señaló la validación del ADR-0016. El integrante notó que quedaban
    dos en inglés: `internal_error` y `http_error` pasan a `error_interno` y
    `error_http`. Los de `/api/auth/*` siguen en inglés, como los de Better Auth.
- **Riesgos señalados por la IA:**
  - Los repos no comprueban las referencias: un `categoriaId` de otra empresa
    se guarda si el service no lo busca antes. Lo prueba el #16.
  - `donde` recibe SQL escrito por el módulo. Va entre paréntesis para que un
    `or` no anule el filtro, pero una subconsulta a otra tabla tiene que filtrar
    por empresa por su cuenta.
  - La capa de cálculo sigue recibiendo `empresaId` como argumento: no usa los
    repos.
  - Una sesión abierta antes de una baja sigue existiendo para Better Auth y
    recibe 401 en `/v1`. La web (#17) tiene que cerrarla ante ese 401, para no
    entrar en un bucle entre el login y el panel.
  - Si la web no consulta `/api/auth/get-session`, la sesión vence a los 7 días
    aunque el usuario esté activo.
- **Verificación técnica:** typecheck, lint, formato, build y tests del
  monorepo. Se rompieron a propósito once protecciones, de a una (bajas de
  usuario y de empresa, en `/v1` y en el login, membresía, renovación,
  paréntesis del filtro, `empresaId` al crear y al actualizar, filtro al buscar
  por id), y en cada caso falló al menos un test. Contra `wrangler dev` y la rama `dev` de Neon:
  registro, `/v1/dashboard/resumen` con sesión (200), sin sesión y después del
  logout (401), sin período (400) y ruta inexistente (404). También el login con
  el usuario y con la empresa de baja (403, sin cookie), y de nuevo sin bajas
  (200).
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  apruebe el PR.

## 2026-12-19 — Cuentas y categorías, con valores por defecto (#18)

- **Problema abordado:** un import necesita una cuenta de destino y categorías
  donde clasificar, y una empresa recién creada no tenía ninguna de las dos.
- **Prompt / Herramienta:** Claude Code (Claude Opus 5.5). *«fijate cómo está el
  #13 y arrancá con el #18»* y, sobre la primera lista, *«Las categorías no podes
  tomarlas de alguna app ya consolidada como puede ser mercado pago o alguna app
  bancaria similar?»*. La IA trabajó con los criterios de aceptación del
  issue, el comentario que pide crear los valores en el alta de la empresa, los
  ADR 0012, 0016 y 0017, y el catálogo de 02-arquitectura-api.
- **Código / Arquitectura generada:** módulo `accounts` (rutas, service, repo y
  valores por defecto), `GET` y `POST` de `/v1/cuentas` y `/v1/categorias`,
  `PATCH /v1/categorias/:id`, sus esquemas en `packages/shared`, y el alta de la
  empresa ampliada en `auth.ts`. No cambia el esquema de la base.
- **Decisiones para revisar:**
  - **Las categorías base las propuso la IA y se compararon con dos fuentes:** el
    [plan de cuentas modelo para PyMEs de YoFacturo](https://yo-facturo.com/herramientas/plan-de-cuentas/)
    y los [tipos de cuenta de QuickBooks](https://quickbooks.intuit.com/learn-support/en-uk/help-article/chart-accounts/understanding-detail-types-quickbooks-online/L9IuTxhDc_GB_en_GB)
    (versión del Reino Unido). Dante Barbe preguntó si se podían tomar de Mercado
    Pago o de un banco. Se descartó porque clasifican gastos personales y no se
    encontró publicada su lista completa. De la comparación salieron cuatro
    categorías nuevas (seguros, mantenimiento, intereses pagados y software) y
    sumar las comisiones de cobro a las bancarias. Son 4 de ingreso y 14 de
    egreso, en `modules/accounts/defaults.ts`. No hay «Otros» a propósito, por
    03-modelo-datos §3.3.
  - **Los valores se crean en la misma escritura atómica que la empresa.** Si
    algo falla no queda nada, y el login siguiente crea todo (ADR-0017).
  - **El nombre repetido no distingue mayúsculas** y vale también entre ingresos
    y egresos. El índice único sí las distingue: cubre solo dos pedidos con el
    mismo nombre exacto al mismo tiempo.
  - **El `PATCH` solo cambia el nombre.** El issue no lo pide, pero el catálogo se
    lo asigna. Cambiar el tipo reclasificaría movimientos ya cargados.
  - **Se desactivaron dos rutas de Better Auth**, `organization/create` y
    `organization/delete`. La primera crearía empresas sin estos valores. La
    segunda borra las membresías y después falla al borrar la empresa: se
    comprobó que la empresa queda y su membresía se pierde.
- **Riesgos señalados por la IA:**
  - **No se puede declarar el saldo de la cuenta por defecto:** nace sin saldo
    inicial y no hay una ruta para editar cuentas, ni en el issue ni en el
    catálogo. Hasta que exista, esa cuenta queda fuera del saldo consolidado.
  - Las empresas creadas antes de este cambio no reciben los valores. Hoy solo
    hay usuarios de prueba.
  - Dos altas simultáneas con el mismo nombre y distintas mayúsculas pueden
    entrar las dos.
- **Verificación técnica:** typecheck, lint, formato y tests del monorepo, con
  registros reales sobre PGlite. Se quitó cada protección por separado y en los
  siete casos falló al menos un test. El de los pedidos simultáneos al principio
  no detectaba nada y se reescribió. Además, contra `wrangler dev` y la rama
  `dev` de Neon: valores por defecto, altas, 401, 404, 409 y cinco rondas de
  cuatro altas simultáneas, siempre con una sola aceptada.
- **Validación y corrección humana:** pendiente. La escribe y la firma quien
  apruebe el PR.
