# ADR-0017 — La empresa del alta se asegura al crear la sesión

**Estado:** Aceptada · **Fecha:** 2026-12 · **Precisa a:** [ADR-0012](./0012-empresa-es-la-organizacion.md)

## Contexto

[ADR-0012](./0012-empresa-es-la-organizacion.md) decidió que el registro crea
la empresa y la membresía `owner` (§4). El spike del [#14] dejó un riesgo
abierto: Better Auth inserta el usuario, su cuenta de acceso y la sesión en
pasos separados, sin una transacción que los englobe, porque el driver HTTP de
Neon no tiene transacciones interactivas
([ADR-0002](./0002-persistencia-neon-postgres.md)). La empresa y la membresía
se crean después, juntas en un `db.batch`.

Si ese batch falla (un corte con Neon, un timeout), el usuario queda guardado
sin empresa:

- no puede volver a registrarse, porque el email ya existe;
- puede iniciar sesión, pero sin empresa activa, y el middleware del [#15]
  rechaza esa sesión en todo `/v1`.

Queda trabado sin poder salir solo.

## Alternativas evaluadas

- **Deshacer el registro:** borrar el usuario si falla el batch, para que
  reintente. Descartada: la causa probable de la falla, una base que no
  responde, hace fallar también el borrado. Y si el Worker se corta antes de
  llegar a borrar, nadie limpia. Haría falta igual una reparación posterior.
- **Todo en una transacción.** Better Auth 1.7.30 envuelve el registro en
  `runWithTransaction`, pero esa transacción solo es real con un driver con
  transacciones interactivas: el WebSocket de Neon, no el HTTP. Además, los
  hooks `after` corren a propósito después del commit, y habría que escribir
  con el adaptador transaccional de Better Auth. Descartada: implica dos
  drivers, una conexión nueva por request en Workers y depender de internos de
  la librería, para un caso raro.
- **Solo rechazar** la sesión sin membresía y limpiar a mano. Descartada: el
  usuario queda trabado hasta que alguien intervenga.

## Decisión

**El hook de creación de sesión asegura la empresa del usuario.** Al crear
cualquier sesión, si el usuario tiene membresía, se usa esa empresa. Si no
tiene, se crean la empresa y la membresía `owner` en una sola escritura
atómica, y la sesión nace con esa empresa activa. Es el único lugar que crea la
empresa del alta:

- **En el registro**, la empresa toma el nombre del campo `nombreEmpresa`, o el
  del usuario si no viene. El hook de sesión corre dentro del endpoint de
  registro, antes de cualquier hook `after`.
- **En el login de un usuario sin empresa**, la crea con el nombre del
  usuario. Es la reparación.

La creación se movió desde el hook `user.create.after` del spike. Si los dos
lugares crearan empresas, un registro normal terminaría con dos: en el
registro, la sesión se crea antes de que corra ese hook.

## Consecuencias

**A favor**

- El usuario trabado se recupera solo en su próximo login, sin depender de que
  el request que falló llegue a limpiar nada.
- Un solo camino crea la empresa del alta, en el registro y en la reparación.
- La sesión nace con la empresa activa: ya no hace falta actualizarla después.
- Tests en `apps/api/test/auth.test.ts`: un alta que falla a mitad no deja una
  empresa a medias, el login siguiente la repara, una reparación que falla se
  reintenta en el login siguiente, y un login normal no crea otra empresa.

**Lo que aceptamos pagar**

- Cada login consulta la membresía (ya lo hacía para fijar la empresa activa).
  Solo escribe cuando falta la empresa.
- Si el alta falla en el registro, la respuesta es **500 sin cuerpo** y el
  email queda tomado. La web ([#17]) tiene que sugerir iniciar sesión cuando un
  registro responde «email ya registrado».
- La empresa reparada lleva el nombre del usuario, no el `nombreEmpresa`
  original, que se perdió. Se puede cambiar después.
- **Carrera:** dos logins simultáneos de un usuario sin empresa pueden crear
  dos empresas. La unicidad de `membresia` es por empresa y usuario, no por
  usuario. Requiere un registro fallido seguido de dos logins al mismo tiempo.
  Un índice único en `membresia(usuario_id)` la cerraría, pero contradice que
  el modelo admita varias empresas por usuario (ADR-0012).
- **Si se implementan invitaciones o varias empresas por usuario**, este hook
  tiene que cambiar: un usuario que se registra por invitación no debe recibir
  una empresa propia.
- Si el proyecto adopta el driver WebSocket de Neon por otro motivo, la
  transacción completa pasa a ser barata y esta decisión se revisa.

[#14]: https://github.com/colosoler/Helpyme/issues/14
[#15]: https://github.com/colosoler/Helpyme/issues/15
[#17]: https://github.com/colosoler/Helpyme/issues/17
