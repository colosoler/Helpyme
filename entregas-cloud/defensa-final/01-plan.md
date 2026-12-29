# Plan de trabajo — Defensa Final

> **Hito:** Defensa Final del TPI · **Fecha:** a confirmar, a menos de tres
> semanas de este plan
> **Escrito el:** 16/12/2026
> **Seguimiento:** [milestone «Defensa Final»](https://github.com/colosoler/Helpyme/milestone/2)
> y tablero Kanban ([08-proceso-equipo](../../docs/08-proceso-equipo.md))
> **Reemplaza a:** [plan del Checkpoint 2](../checkpoint-2/01-plan.md) (se
> conserva como registro)

El Checkpoint 2 se entregó con la documentación, el esquema y una parte del
backend. Este plan define qué falta para llegar a la Defensa Final con el MVP
en producción, quién lo hace y en qué orden.

---

## 1. Punto de partida

| Requisito | Estado al 16/12 |
|---|---|
| **Infraestructura desplegada** | Nada desplegado. El repositorio no tiene entornos, secretos ni variables de GitHub, y el job de deploy sigue apagado. La migración `0001` nunca corrió contra Neon. |
| **Backend operativo** | Mergeados: capa de cálculo (#25), parser CSV con `hash_dedup` (#20) y contrato del contexto autenticado (#50). En revisión: `/v1/dashboard/*` (#51). Spike de Better Auth sobre el driver HTTP de Neon, funcionando (rama `spike/better-auth-neon-http`). No hay autenticación ni rutas `/v1` en `main`, y el consumidor de la cola todavía reintenta todos los mensajes. |
| **Frontend** | Solo el esqueleto: no hay rewrites `/api/*`, login ni pantallas. |
| **Pruebas** | 152 tests unitarios y de base sobre PGlite. Ninguno corre contra Neon. |

---

## 2. Alcance

| Nivel | Qué entra |
|---|---|
| **Obligatorio**: camino de demo en producción | F1 registro y autenticación · F3 carga de extractos CSV · F5 categorización · F7 dashboard · F10 asesor. Desplegado, con pruebas de integración y observabilidad. |
| **Extra**: solo si el camino de demo funciona en producción al cierre de S2 | F4 carga manual (#24) · F6, F8 y F9 (#31) · F2 Mercado Pago (#55) · F11 simulador (#56) · extractos XLSX (#54) |

El **guion de la demo** es el mismo del Checkpoint 2:

1. Registrarse y crear la empresa.
2. Subir un extracto CSV.
3. Ver el import procesado, corregir una categoría y confirmar.
4. Ver el dashboard.
5. Preguntarle al asesor y que responda con las mismas cifras.

---

## 3. Frentes y dueños

| Frente | Dueño | Qué incluye |
|---|---|---|
| **A1 · Plataforma** | Tomás ([@colosoler](https://github.com/colosoler)) | Tablero y proceso, Neon y Gemini, secretos de GitHub, pruebas de integración en CI, logs y métricas, rate limiting, observabilidad, entregable |
| **A2 · Deploy** | Santiago ([@andradasantiago1](https://github.com/andradasantiago1)) | Cloudflare (R2, Queues, Workers Paid), deploy por CI con smoke test, Vercel con rewrites, Worker de preview |
| **B · Identidad** | Dante ([@DanteBarbe](https://github.com/DanteBarbe)) | Better Auth, middleware de `empresaId`, cuentas y categorías por defecto, registro y login, suite de aislamiento |
| **C · Ingesta** | Ramiro ([@ramirogil4](https://github.com/ramirogil4)) | `POST /v1/imports`, consumidor de la cola, categorización y confirmación, pantalla de carga; cierra `/v1/dashboard/*` (#51) |
| **D · Cálculo y asesor** | Franco ([@FrancoArcee](https://github.com/FrancoArcee)) | Orquestador con el AI SDK, chat con streaming, set de evaluación, dashboard y chat en el frontend |

**Revisión cruzada:** cada PR lo revisa alguien de otro frente. Es la evidencia
de participación individual que audita la consigna.

**Cambios respecto del plan del CP2:**

- El frente A se parte en dos (A1 y A2) porque entra un quinto integrante.
  Los secretos de GitHub quedan en A1 porque solo los puede cargar un admin
  del repositorio.
- #18 (cuentas y categorías por defecto) pasa de C a B: se crean en el alta de
  la empresa, en el mismo `db.batch` del hook de Better Auth.
- #23 (pantalla de carga) se comparte entre C y A2.

---

## 4. Camino crítico

```mermaid
flowchart LR
    A3["#3 Neon, Cloudflare y secretos"] --> A4["#4 Deploy y smoke test"]
    A4 --> A5["#5 Vercel y rewrites"]
    A5 --> A7["#7 Preview"]
    A3 --> A8["#8 Integracion en CI"]

    B0["Spike Better Auth"] --> B14["#14 Better Auth"]
    B14 --> B15["#15 Middleware empresaId"]
    B14 --> B18["#18 Cuentas y categorias"]

    B15 --> C19["#19 POST /v1/imports"]
    C19 --> C21["#21 Consumidor"]
    C21 --> C22["#22 Confirmacion"]
    C22 --> C23["#23 Pantalla de carga"]

    B15 --> D26["#26 Dashboard"]
    B15 --> D27["#27 Orquestador"]
    D27 --> D28["#28 Chat"]
    D28 --> D30["#30 Dashboard y chat web"]
    D28 --> A9["#9 Rate limit"]

    A5 --> B17["#17 Registro y login web"]
    A8 --> B16["#16 Aislamiento"]

    classDef fa fill:#1f6feb,stroke:#0b3a80,color:#fff
    classDef fb fill:#8250df,stroke:#4c2889,color:#fff
    classDef fc fill:#f38020,stroke:#7a3d05,color:#fff
    classDef fd fill:#238636,stroke:#0f5323,color:#fff
    class A3,A4,A5,A7,A8,A9 fa
    class B0,B14,B15,B16,B17,B18 fb
    class C19,C21,C22,C23 fc
    class D26,D27,D28,D30 fd
```

Hay dos cadenas que bloquean todo lo demás:

- **#3 → #4 → #5:** sin ellas no hay nada en producción.
- **spike → #14 → #15:** sin ellas ninguna ruta `/v1` tiene sesión.

Para que C y D no esperen a #15, programan contra el contrato de #50
(`new Hono<AppEnvAutenticado>()`) y prueban con una sesión falsa, como ya hace
#51.

---

## 5. Cronograma

| Semana | Objetivo | Hito verificable al cierre |
|---|---|---|
| **S1 · 17–23/12** | Fundaciones en producción | `/ready` responde `200` en producción contra Neon. #14 y #15 mergeados. #51 mergeado |
| **S2 · 24–30/12** | Primer corte vertical | En producción: registrarse, crear la empresa, subir un CSV y verlo procesado. Job de integración en verde |
| **S3 · 31/12 a la defensa** | Camino de demo completo y evidencia | Guion completo en producción. Suite de aislamiento en verde. Congelamiento dos días antes de la defensa; ensayo el día anterior |

**Si un hito semanal no se cumple, lo primero que se recorta son los extras.**

---

## 6. Tareas

Prioridad: **O** obligatorio, **E** extra. El criterio de aceptación de cada
tarea está en su issue.

| Frente | Tarea | Issue | Semana | Pri. |
|---|---|---|---|---|
| A1 | Límites de WIP y workflows del tablero | [#2] | S1 | O |
| A1 + A2 | Neon y Gemini (A1); Cloudflare (A2); secretos | [#3] | S1 | O |
| Todos | Firmar las validaciones pendientes de `AI-DECISIONS.md` | [#57] | S1 | O |
| A1 | Pruebas de integración en CI con branch efímera de Neon | [#8] | S2 | O |
| A1 | `empresaId` en los logs y métricas de negocio | [#10] | S2 | O |
| A1 | Rate limiting del chat por empresa y día | [#9] | S3 | O |
| A1 | Dashboards y alertas operativas con evidencia | [#11] | S3 | O |
| A1 | Entregable, datos de demo y guion | [#32] | S3 | O |
| A2 | Deploy a producción y smoke test | [#4] | S1 | O |
| A2 | Vercel con rewrites `/api/*` y CORS real | [#5] | S2 | O |
| A2 | Worker de preview en cada PR | [#7] | S2 | O |
| B | Better Auth con organizaciones (migración `0002`) | [#14] | S1 | O |
| B | Middleware de `empresaId` | [#15] | S1 | O |
| B | Cuentas y categorías por defecto | [#18] | S2 | O |
| B | Registro, login y layout autenticado | [#17] | S2 | O |
| B | Suite de aislamiento multi-tenant | [#16] | S3 | O |
| C | Endpoints `/v1/dashboard/*` (PR #51) | [#26] | S1 | O |
| C | `POST /v1/imports` y estado | [#19] | S1 | O |
| C | Consumidor de la cola, idempotente | [#21] | S2 | O |
| C | Categorización y confirmación | [#22] | S2 | O |
| C + A2 | Pantalla de carga y previsualización | [#23] | S3 | O |
| D | Orquestador con el AI SDK | [#27] | S1 | O |
| D | `POST /v1/chat` con streaming | [#28] | S2 | O |
| D | Dashboard y chat en el frontend | [#30] | S3 | O |
| D | Set de evaluación del asesor | [#29] | S3 | O |
| C | Formato de banco real y fixtures anonimizados | [#53] | S3 | E |
| C | Carga manual con adjunto (F4) | [#24] | S3 | E |
| C | Extractos XLSX | [#54] | S3 | E |
| A2 | Mercado Pago (F2) | [#55] | S3 | E |
| D | Cuentas por cobrar y pagar, proyección y alertas (F6, F8, F9) | [#31] | S3 | E |
| D | Simulador de escenarios (F11) | [#56] | S3 | E |

**Regla que sigue vigente: un solo PR de esquema abierto a la vez.** El
primero es la migración `0002` de #14; F2 trae la siguiente.

---

## 7. Decisiones tomadas al replanificar

Al cruzar el backlog con la documentación aparecieron diferencias. Estas son
las recomendaciones de este plan. Cada una está comentada en su issue, y el
dueño del frente confirma o discute ahí.

| Tema | Diferencia | Decisión |
|---|---|---|
| Asesor (#27, #28, #30) | Los issues piden «modo `VALIDATED`» y «SSE» genérico; [ADR-0015](../checkpoint-1/adr/0015-vercel-ai-sdk.md) fija el AI SDK | **Vale el ADR:** `streamText`, `tool()` con Zod estricto, `toUIMessageStreamResponse()` y `useChat`. También hay que corregir [01-arquitectura §3.3](../checkpoint-1/01-arquitectura.md) |
| Confirmar un import (#22) | [02-arquitectura-api §6.1](../checkpoint-2/02-arquitectura-api.md) responde `409` y habla de «una transacción»; #22 dice que es idempotente y usa `db.batch()` | **Idempotente:** `409` solo con `procesando` o `error`. Un solo statement o `db.batch()`, porque el driver HTTP de Neon no tiene transacciones interactivas. Confirmar **crea reglas** |
| Previsualización (#19, #22, #23) | Tres versiones distintas | `GET /v1/imports/:id` devuelve estado y conteos; `GET /v1/imports/:id/filas?cursor=` devuelve la previsualización paginada |
| Pruebas de integración (#8) | Cuatro documentos dicen `workerd`; el pool de Workers exige Vitest 4 y el repositorio usa el 5 | **Node con `app.request()` contra una branch efímera de Neon.** Los documentos se corrigen en #8 |
| Rate limiting (#9) | Base de datos o binding de Rate Limiting | **Base de datos**: el binding solo tiene ventanas de 10 o 60 segundos, no un tope diario |
| Contexto autenticado (#15) | El issue dice `Variables`; #50 usa `AppEnvAutenticado` | **Vale #50** |
| Aislamiento (#16) | Le falta el caso de una categoría de otra empresa y las dependencias de #22 y #28 | Se agregan. El test de URL firmada de R2 pasa a #24 |
| Evolución mensual (#25) | El issue pide «sin datos, no ceros» | Ceros por mes para el gráfico, y `estado: "sin_datos"` si el período entero está vacío |
| Secretos (#3) | Faltaban `NEON_API_KEY`, `NEON_PROJECT_ID`, el `DATABASE_URL` de preview y las claves S3 de R2 | Agregados a #3 |
| Proveedor | Nada completa `movimiento.contacto_id` | En la demo los gastos salen «sin proveedor»: se acepta y se explica |
| Dependencias | Dependabot propuso Next 16 y TypeScript 7 | Se quedan Next 15 y TS 5 ([ADR-0006](../checkpoint-1/adr/0006-frontend-vercel.md)); se revisa después de la defensa |

---

## 8. Pruebas de integración

| Nivel | Qué prueba | Cómo |
|---|---|---|
| **Unitario** | Lógica pura, esquemas, capa de cálculo | Vitest en Node, con PGlite para lo que toca la base |
| **Integración** | Una ruta o un job contra la base real | Vitest en Node con `app.request()` y dobles de R2 y de la cola, contra una **branch efímera de Neon** que el CI crea y borra en cada corrida ([#8]) |
| **Asesor** | Orquestación, sin gastar tokens | Modelo falso inyectado por `AppDeps`. El set de evaluación con Gemini real se corre a demanda ([#29]) |
| **Post-deploy** | Que lo desplegado responde | Smoke test de `/health` y `/ready` en el job de deploy ([#4]) |

**Casos mínimos:**

- Los cuatro de aislamiento de [06-seguridad §1.3](../checkpoint-1/06-seguridad.md),
  más el de la categoría de otra empresa ([#16]).
- Un import de punta a punta: `202`, procesamiento por la cola y filas en
  `import_fila` ([#21]).
- Confirmar el import crea los movimientos, y reimportar el mismo archivo no
  crea duplicados ([#22]).
- Los totales del dashboard contra Neon, al centavo ([#8], [#26]).
- Los `tool_calls` se persisten con el `empresaId` de la sesión, aunque el
  modelo pida otro ([#27], [#28]).

---

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| Las fiestas caen en S2 y S3 | Hito verificable por semana. Los extras se recortan primero |
| Las cuentas pagas (Workers Paid, facturación de Gemini) demoran | Se resuelve el primer día de S1 ([#3]). En desarrollo, capa gratuita de Gemini con datos inventados |
| El stream del chat queda en buffer al pasar por el rewrite de Vercel | Se prueba en la preview apenas exista ([#7]), antes de terminar [#28] |
| Si falla el alta, queda un usuario sin empresa (Better Auth inserta el usuario antes del hook) | Se decide y se testea en [#14] |
| La autoría del historial está concentrada | Un frente por integrante y revisión cruzada. Santiago entra con tareas propias |
| Entradas de `AI-DECISIONS.md` sin validación humana | [#57] en S1, antes de que se acumulen más |

---

## 10. Cuándo la Defensa Final está lista

- [ ] El guion de la demo de §2 funciona completo en producción.
- [ ] Cada merge a `main` despliega solo, con smoke test.
- [ ] El job de integración está en verde en `main` e incluye la suite de
      aislamiento.
- [ ] Las alertas operativas se probaron con un simulacro, con evidencia.
- [ ] El set de evaluación del asesor se corrió y su resultado está
      documentado.
- [ ] Cada entrada de [`AI-DECISIONS.md`](../../AI-DECISIONS.md) tiene su
      validación humana firmada.
- [ ] Los cinco integrantes tienen PR propios mergeados y revisiones hechas a
      otros.
- [ ] El tablero está al día.
- [ ] Esta carpeta tiene la evidencia de cada requisito ([#32]).

[#2]: https://github.com/colosoler/Helpyme/issues/2
[#3]: https://github.com/colosoler/Helpyme/issues/3
[#4]: https://github.com/colosoler/Helpyme/issues/4
[#5]: https://github.com/colosoler/Helpyme/issues/5
[#7]: https://github.com/colosoler/Helpyme/issues/7
[#8]: https://github.com/colosoler/Helpyme/issues/8
[#9]: https://github.com/colosoler/Helpyme/issues/9
[#10]: https://github.com/colosoler/Helpyme/issues/10
[#11]: https://github.com/colosoler/Helpyme/issues/11
[#14]: https://github.com/colosoler/Helpyme/issues/14
[#15]: https://github.com/colosoler/Helpyme/issues/15
[#16]: https://github.com/colosoler/Helpyme/issues/16
[#17]: https://github.com/colosoler/Helpyme/issues/17
[#18]: https://github.com/colosoler/Helpyme/issues/18
[#19]: https://github.com/colosoler/Helpyme/issues/19
[#21]: https://github.com/colosoler/Helpyme/issues/21
[#22]: https://github.com/colosoler/Helpyme/issues/22
[#23]: https://github.com/colosoler/Helpyme/issues/23
[#24]: https://github.com/colosoler/Helpyme/issues/24
[#26]: https://github.com/colosoler/Helpyme/issues/26
[#27]: https://github.com/colosoler/Helpyme/issues/27
[#28]: https://github.com/colosoler/Helpyme/issues/28
[#29]: https://github.com/colosoler/Helpyme/issues/29
[#30]: https://github.com/colosoler/Helpyme/issues/30
[#31]: https://github.com/colosoler/Helpyme/issues/31
[#32]: https://github.com/colosoler/Helpyme/issues/32
[#53]: https://github.com/colosoler/Helpyme/issues/53
[#54]: https://github.com/colosoler/Helpyme/issues/54
[#55]: https://github.com/colosoler/Helpyme/issues/55
[#56]: https://github.com/colosoler/Helpyme/issues/56
[#57]: https://github.com/colosoler/Helpyme/issues/57
