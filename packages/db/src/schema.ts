/**
 * Esquema de base de datos de Helpyme — fuente de verdad del modelo.
 * El porqué de cada decisión está en entregas-cloud/checkpoint-1/03-modelo-datos.md.
 *
 * Regla de oro: toda tabla de negocio lleva `empresa_id` y toda consulta
 * filtra por él.
 *
 * `empresa` y `usuario` son las tablas de los modelos `organization` y
 * `user` de Better Auth (ADR-0012). El resto de sus tablas (membresía,
 * sesión, cuenta de acceso, verificación, invitación) se generó con su CLI
 * en el issue #14.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Dinero: numeric exacto, nunca float. Drizzle lo devuelve como string a
// propósito, para que ninguna conversión a number pase desapercibida.
const dinero = (nombre: string) => numeric(nombre, { precision: 14, scale: 2 });

const creadoEn = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Borrado lógico: la baja marca la fila, no la elimina.
const borradoEn = () => timestamp("deleted_at", { withTimezone: true });

// RESTRICT y no CASCADE: borrar físicamente una empresa con historial falla,
// en lugar de arrastrar sus datos financieros (03-modelo-datos §3.6).
const deEmpresa = () =>
  uuid("empresa_id")
    .notNull()
    .references(() => empresa.id, { onDelete: "restrict" });

// --- Enums ------------------------------------------------------------------

export const tipoCuenta = pgEnum("tipo_cuenta", ["banco", "mercadopago", "efectivo"]);
export const tipoCategoria = pgEnum("tipo_categoria", ["ingreso", "egreso"]);
export const origenMovimiento = pgEnum("origen_movimiento", ["import", "manual", "api"]);
export const tipoContacto = pgEnum("tipo_contacto", ["cliente", "proveedor"]);
export const tipoCuentaCorriente = pgEnum("tipo_cuenta_corriente", ["cobrar", "pagar"]);
export const estadoCuentaCorriente = pgEnum("estado_cuenta_corriente", [
  "pendiente",
  "saldada",
  "anulada",
]);
// `listo`: filas interpretadas y a la espera de revisión. Los movimientos
// recién existen al pasar a `confirmado` (ADR-0014).
export const estadoImport = pgEnum("estado_import", [
  "pendiente",
  "procesando",
  "listo",
  "confirmado",
  "error",
]);
export const rolMensaje = pgEnum("rol_mensaje", ["user", "assistant"]);
export const severidadAlerta = pgEnum("severidad_alerta", ["info", "media", "alta"]);

// --- Identidad y tenant -----------------------------------------------------

// Tablas generadas con la CLI de Better Auth (`npx auth generate`) y
// ajustadas a las convenciones del esquema: timestamps con zona horaria,
// RESTRICT hacia `empresa` y nombres en snake_case. Las claves de cada tabla
// son las que nombra `fields` en apps/api/src/auth.ts.

const actualizadoEn = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

const vence = () => timestamp("expires_at", { withTimezone: true }).notNull();

// `organization` de Better Auth. `slug`, `logo` y `metadata` los exige el
// plugin de organizaciones; el producto no los usa. `slug` tiene un valor
// por defecto para que los inserts del dominio (fixtures, seeds) no lo
// necesiten.
export const empresa = pgTable("empresa", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  cuit: text("cuit").unique(),
  slug: text("slug").notNull().unique().default(sql`gen_random_uuid()::text`),
  logo: text("logo"),
  metadata: text("metadata"),
  createdAt: creadoEn(),
  deletedAt: borradoEn(),
});

// `user` de Better Auth. Sin `empresa_id` ni `rol`: la pertenencia y el rol
// viven en la membresía, que es la única fuente de verdad (ADR-0012).
export const usuario = pgTable(
  "usuario",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    nombre: text("nombre").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
    deletedAt: borradoEn(),
  },
  (t) => [uniqueIndex("usuario_email_uq").on(t.email)],
);

// `member` de Better Auth: a qué empresa pertenece el usuario y con qué rol.
export const membresia = pgTable(
  "membresia",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    rol: text("rol").notNull().default("member"),
    createdAt: creadoEn(),
  },
  (t) => [
    uniqueIndex("membresia_empresa_usuario_uq").on(t.empresaId, t.usuarioId),
    index("membresia_usuario_idx").on(t.usuarioId),
    // `admin`, que trae Better Auth, queda sin usar en el MVP (ADR-0012 §2).
    check("membresia_rol_valido", sql`${t.rol} in ('owner', 'member')`),
  ],
);

// `session` de Better Auth. `empresa_activa_id` es la organización activa:
// de ahí sale el `empresaId` de cada request (ADR-0012 §3).
export const sesion = pgTable(
  "sesion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: vence(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    empresaActivaId: uuid("empresa_activa_id").references(() => empresa.id, {
      onDelete: "set null",
    }),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [index("sesion_usuario_idx").on(t.usuarioId)],
);

// `account` de Better Auth: credenciales de acceso (contraseña o proveedor).
// No se llama `cuenta` porque ese nombre ya es la cuenta bancaria.
export const cuentaAcceso = pgTable(
  "cuenta_acceso",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [index("cuenta_acceso_usuario_idx").on(t.usuarioId)],
);

// `verification` de Better Auth: tokens de un solo uso.
export const verificacion = pgTable(
  "verificacion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: vence(),
    createdAt: creadoEn(),
    updatedAt: actualizadoEn(),
  },
  (t) => [index("verificacion_identifier_idx").on(t.identifier)],
);

// `invitation` del plugin de organizaciones. El MVP no invita usuarios, pero
// el plugin exige la tabla.
export const invitacion = pgTable(
  "invitacion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    email: text("email").notNull(),
    rol: text("rol"),
    estado: text("estado").notNull().default("pending"),
    expiresAt: vence(),
    invitadoPorId: uuid("invitado_por_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    createdAt: creadoEn(),
  },
  (t) => [
    index("invitacion_empresa_idx").on(t.empresaId),
    index("invitacion_email_idx").on(t.email),
  ],
);

// --- Dinero -----------------------------------------------------------------

export const cuenta = pgTable(
  "cuenta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    tipo: tipoCuenta("tipo").notNull(),
    nombre: text("nombre").notNull(),
    // Saldo al cierre de `fechaSaldoInicial`. Sin declarar, el saldo de la
    // cuenta no se puede calcular y la UI lo dice (03-modelo-datos §3.7).
    saldoInicial: dinero("saldo_inicial"),
    fechaSaldoInicial: date("fecha_saldo_inicial"),
    createdAt: creadoEn(),
  },
  (t) => [
    index("cuenta_empresa_idx").on(t.empresaId),
    check(
      "cuenta_saldo_inicial_completo",
      sql`(${t.saldoInicial} is null) = (${t.fechaSaldoInicial} is null)`,
    ),
  ],
);

export const categoria = pgTable(
  "categoria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    nombre: text("nombre").notNull(),
    tipo: tipoCategoria("tipo").notNull(),
    createdAt: creadoEn(),
  },
  (t) => [uniqueIndex("categoria_empresa_nombre_uq").on(t.empresaId, t.nombre)],
);

export const reglaCategoria = pgTable(
  "regla_categoria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    patron: text("patron").notNull(),
    // Una regla es configuración de su categoría, no historial: se va con ella.
    categoriaId: uuid("categoria_id")
      .notNull()
      .references(() => categoria.id, { onDelete: "cascade" }),
    createdAt: creadoEn(),
  },
  (t) => [uniqueIndex("regla_empresa_patron_uq").on(t.empresaId, t.patron)],
);

// `imports` en TypeScript porque `import` es palabra reservada; la tabla se
// llama `import`, como en el modelo de datos.
export const imports = pgTable(
  "import",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    // Cuenta a la que van los movimientos al confirmar.
    cuentaId: uuid("cuenta_id")
      .notNull()
      .references(() => cuenta.id, { onDelete: "restrict" }),
    r2Key: text("r2_key").notNull(),
    nombreArchivo: text("nombre_archivo").notNull(),
    estado: estadoImport("estado").notNull().default("pendiente"),
    filasOk: integer("filas_ok").notNull().default(0),
    filasError: integer("filas_error").notNull().default(0),
    detalleError: text("detalle_error"),
    createdAt: creadoEn(),
  },
  (t) => [index("import_empresa_created_idx").on(t.empresaId, t.createdAt.desc())],
);

// Filas interpretadas de un extracto, a la espera de que el usuario confirme.
// No son movimientos: no cuentan en ningún indicador (ADR-0014).
export const importFila = pgTable(
  "import_fila",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    importId: uuid("import_id")
      .notNull()
      .references(() => imports.id, { onDelete: "cascade" }),
    numeroFila: integer("numero_fila").notNull(),
    fecha: date("fecha"),
    monto: dinero("monto"),
    descripcion: text("descripcion"),
    hashDedup: text("hash_dedup"),
    categoriaId: uuid("categoria_id").references(() => categoria.id, { onDelete: "set null" }),
    // Motivo por el que la fila no se pudo interpretar; nulo si es válida.
    error: text("error"),
    createdAt: creadoEn(),
  },
  (t) => [
    // Reentregar el mensaje de la cola no duplica filas.
    uniqueIndex("import_fila_import_numero_uq").on(t.importId, t.numeroFila),
    check(
      "import_fila_valida_o_error",
      sql`${t.error} is not null or (${t.fecha} is not null and ${t.monto} is not null and ${t.descripcion} is not null and ${t.hashDedup} is not null)`,
    ),
  ],
);

export const movimiento = pgTable(
  "movimiento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    cuentaId: uuid("cuenta_id")
      .notNull()
      .references(() => cuenta.id, { onDelete: "restrict" }),
    // Nullable a propósito: «sin categorizar» es un estado válido y visible.
    categoriaId: uuid("categoria_id").references(() => categoria.id, { onDelete: "set null" }),
    // Proveedor o cliente. Nullable por el mismo motivo que la categoría.
    contactoId: uuid("contacto_id").references(() => contacto.id, { onDelete: "set null" }),
    importId: uuid("import_id").references(() => imports.id, { onDelete: "set null" }),
    fecha: date("fecha").notNull(),
    // Positivo = ingreso, negativo = egreso.
    monto: dinero("monto").notNull(),
    descripcion: text("descripcion").notNull(),
    hashDedup: text("hash_dedup").notNull(),
    origen: origenMovimiento("origen").notNull(),
    createdAt: creadoEn(),
  },
  (t) => [
    index("movimiento_empresa_fecha_idx").on(t.empresaId, t.fecha.desc()),
    uniqueIndex("movimiento_empresa_hash_uq").on(t.empresaId, t.hashDedup),
    index("movimiento_empresa_categoria_idx").on(t.empresaId, t.categoriaId),
  ],
);

export const documento = pgTable(
  "documento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    movimientoId: uuid("movimiento_id").references(() => movimiento.id, { onDelete: "set null" }),
    // Postgres guarda la referencia; los bytes viven en R2.
    r2Key: text("r2_key").notNull(),
    tipo: text("tipo").notNull(),
    createdAt: creadoEn(),
  },
  (t) => [index("documento_empresa_idx").on(t.empresaId)],
);

// --- Cuentas por cobrar y pagar ---------------------------------------------

export const contacto = pgTable(
  "contacto",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    nombre: text("nombre").notNull(),
    tipo: tipoContacto("tipo").notNull(),
    createdAt: creadoEn(),
  },
  (t) => [index("contacto_empresa_idx").on(t.empresaId)],
);

export const cuentaCorriente = pgTable(
  "cuenta_corriente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    contactoId: uuid("contacto_id")
      .notNull()
      .references(() => contacto.id, { onDelete: "restrict" }),
    tipo: tipoCuentaCorriente("tipo").notNull(),
    monto: dinero("monto").notNull(),
    fechaVencimiento: date("fecha_vencimiento").notNull(),
    estado: estadoCuentaCorriente("estado").notNull().default("pendiente"),
    createdAt: creadoEn(),
  },
  (t) => [index("cuenta_corriente_empresa_venc_idx").on(t.empresaId, t.fechaVencimiento)],
);

// --- Alertas y asesor -------------------------------------------------------

export const alerta = pgTable(
  "alerta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    tipo: text("tipo").notNull(),
    severidad: severidadAlerta("severidad").notNull(),
    payload: jsonb("payload").notNull(),
    // Identifica el hecho que disparó la alerta (regla + entidad + período).
    // Correr el cron dos veces sobre los mismos datos no la duplica.
    claveDedup: text("clave_dedup").notNull(),
    leida: boolean("leida").notNull().default(false),
    createdAt: creadoEn(),
  },
  (t) => [
    index("alerta_empresa_leida_idx").on(t.empresaId, t.leida, t.createdAt.desc()),
    uniqueIndex("alerta_empresa_clave_uq").on(t.empresaId, t.claveDedup),
  ],
);

export const conversacion = pgTable(
  "conversacion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: deEmpresa(),
    // Las conversaciones son el registro de auditoría del asesor.
    usuarioId: uuid("usuario_id")
      .notNull()
      .references(() => usuario.id, { onDelete: "restrict" }),
    createdAt: creadoEn(),
  },
  (t) => [index("conversacion_empresa_idx").on(t.empresaId)],
);

export const mensaje = pgTable(
  "mensaje",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Repetido de la conversación a propósito: la regla de oro no tiene
    // excepciones y el mensaje se puede filtrar sin pasar por otra tabla.
    empresaId: deEmpresa(),
    // Un mensaje es parte de su conversación: no existe sin ella.
    conversacionId: uuid("conversacion_id")
      .notNull()
      .references(() => conversacion.id, { onDelete: "cascade" }),
    rol: rolMensaje("rol").notNull(),
    contenido: text("contenido").notNull(),
    // Qué funciones invocó el modelo y con qué argumentos: auditoría de cada cifra.
    toolCalls: jsonb("tool_calls"),
    createdAt: creadoEn(),
  },
  (t) => [index("mensaje_conversacion_created_idx").on(t.conversacionId, t.createdAt)],
);
