# ADR-0015 — Vercel AI SDK como cliente del LLM

**Estado:** Aceptada · **Fecha:** 2026-12 · **Precisa a:** [ADR-0010](./0010-modelo-llm-gemini.md)

## Contexto

[ADR-0010](./0010-modelo-llm-gemini.md) eligió Gemini Flash con *function
calling* validado y nombró como cliente al SDK `@google/genai`. El modelo, el
proveedor y la arquitectura (el modelo nunca calcula) no se revisan.

Lo que se revisa es **el cliente**. Con `@google/genai` habría que escribir a
mano tres piezas que no son del producto:

1. El **bucle de herramientas**: mandar el mensaje, leer las llamadas a
   funciones, ejecutarlas, devolver los resultados y repetir hasta tener texto.
2. El **streaming hacia el navegador**: armar el protocolo entre el Worker y
   Next, y consumirlo en el chat del frontend.
3. El **registro del turno** (`mensaje.tool_calls`) a partir de los eventos
   del bucle.

Esas tres piezas son el grueso de las tareas D3 (#27), D4 (#28) y parte de D6
(#30) del [plan del Checkpoint 2](../../checkpoint-2/01-plan.md), que es el
frente con más riesgo de atrasarse.

## Alternativas evaluadas

| Opción | Por qué se descartó |
|---|---|
| **Mantener `@google/genai`** | Funciona, pero deja al equipo escribiendo y probando el bucle de herramientas y el protocolo de streaming. Además ata el código al formato de Google. |
| **LangChain.js** | Resuelve lo mismo con muchas más abstracciones de las que el diseño usa (cadenas, memorias, agentes genéricos). Más peso en el bundle del Worker y más superficie para aprender. |

## Decisión

**El asesor usa el Vercel AI SDK (`ai`) con el proveedor de Google
(`@ai-sdk/google`) y el mismo modelo de ADR-0010.**

- **Worker (`apps/api`):** `streamText` con `tools` y un límite de pasos
  (`stopWhen: stepCountIs(n)`). Cada herramienta se arma con `tool()`
  reusando los JSON Schema de
  [`advisor-tools.ts`](../../../packages/shared/src/advisor-tools.ts)
  mediante `jsonSchema()`, y su `execute` llama a la capa de cálculo con el
  `empresaId` de la sesión. La respuesta sale con
  `toUIMessageStreamResponse()`.
- **Frontend (`apps/web`):** el hook `useChat` de `@ai-sdk/react` consume ese
  stream a través del proxy de ADR-0011.
- **Registro:** `onFinish` entrega los pasos con sus llamadas y resultados, que
  se guardan en `mensaje.tool_calls`.
- El SDK usa `fetch`, así que corre en el runtime de Workers sin adaptadores.

### Qué pasa con los tres controles de ADR-0010

1. **`empresa_id` no es parámetro del modelo.** Sin cambios: no depende del
   cliente. El test de contratos sigue vigente.
2. **Esquemas cerrados y validados.** **Cambia el mecanismo.** ADR-0010
   contaba con `functionCallingConfig.mode = VALIDATED`, que valida durante la
   decodificación. A la fecha de este ADR no está verificado que
   `@ai-sdk/google` exponga ese modo. El AI SDK valida cada llamada contra el
   esquema **antes** de ejecutar `execute`; una llamada inválida no llega a la
   capa de cálculo y se devuelve al modelo como error de herramienta. El
   resultado para el producto es el mismo (ninguna consulta fuera de contrato
   se ejecuta), pero la validación pasa del proveedor a nuestro servidor.
   Antes de cerrar #27 hay que comprobar si el modo `VALIDATED` se puede
   activar desde `providerOptions` y, si se puede, activarlo.
3. **El *system prompt* obliga a declarar la falta de datos.** Sin cambios.

## Consecuencias

**A favor**

- Menos código propio en el frente D: el bucle, el streaming y el chat del
  frontend vienen resueltos y probados.
- El chat del frontend se escribe con `useChat` en lugar de parsear un stream
  a mano.
- Cambiar de modelo o de proveedor (por ejemplo, si Flash no pasa el set de
  evaluación de #29) es cambiar una línea, no reescribir la orquestación.
- Los contratos de `advisor-tools.ts` siguen siendo la única fuente de verdad.

**Lo que aceptamos pagar**

- **Una dependencia más y una capa entre nosotros y Gemini.** Una función nueva
  de la API de Gemini puede tardar en estar disponible en el proveedor del SDK.
- **El control 2 puede quedar en el servidor y no en la decodificación**, como
  se explica arriba. Se mitiga validando siempre antes de ejecutar y midiendo
  en el set de evaluación cuántas llamadas inválidas genera el modelo.
- **El SDK cambia rápido entre versiones mayores** (nombres de funciones y del
  protocolo de streaming). Se fija la versión en `package.json` y se actualiza
  a propósito, no por Dependabot sin revisar.
- Hay que actualizar el comentario de cabecera de `advisor-tools.ts`, que hoy
  describe el formato `FunctionDeclaration` de Gemini, cuando se implemente
  #27.
