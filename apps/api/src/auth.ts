import { type DbBase, type EscrituraAtomica, schema } from "@helpyme/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { organization } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { valoresPorDefecto } from "./modules/accounts/defaults";

/**
 * SPIKE #14 — Better Auth dentro del Worker, sobre el driver HTTP de Neon.
 *
 * Mapeo de ADR-0012: `organization` → `empresa`, `user` → `usuario`,
 * `member` → `membresia`, ids `uuid` generados por PostgreSQL. Los nombres de
 * `fields` son las claves del esquema de Drizzle, no las columnas.
 */
export interface AuthEnv {
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  trustedOrigins: string[];
}

/**
 * Rechazos del login por una baja lógica, que Better Auth no conoce. Salen por
 * /api/auth, así que siguen el formato de sus códigos y no el de /v1.
 */
const BAJA = {
  usuario: { code: "USER_DEACTIVATED", message: "Tu usuario está dado de baja." },
  empresa: { code: "COMPANY_DEACTIVATED", message: "Tu empresa está dada de baja." },
};

/** Configuración de auth a partir de los bindings del Worker; falla si falta algo. */
export function configAuth(env: {
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  CORS_ALLOWED_ORIGINS: string;
}): AuthEnv {
  if (!env.BETTER_AUTH_SECRET || !env.BETTER_AUTH_URL) {
    throw new Error("Falta BETTER_AUTH_SECRET o BETTER_AUTH_URL");
  }
  return {
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
    trustedOrigins: env.CORS_ALLOWED_ORIGINS.split(",")
      .map((o) => o.trim())
      .filter(Boolean),
  };
}

/**
 * `escrituraAtomica` corre juntas todas las escrituras del alta: con
 * Neon es `db.batch` y en los tests una transacción de PGlite, que no tiene
 * `batch`.
 */
export function crearAuth(db: DbBase, escrituraAtomica: EscrituraAtomica, env: AuthEnv) {
  /**
   * Devuelve la empresa del usuario y, si no tiene, crea juntas la empresa, su
   * membresía `owner` (ADR-0012 §4) y su cuenta y categorías por defecto.
   *
   * En el registro, la empresa toma el nombre del campo `nombreEmpresa`, o el
   * del usuario si no viene. Better Auth inserta el usuario antes que esto y
   * sin transacción: si las escrituras fallan, el registro responde error y
   * el usuario queda sin empresa. El login siguiente pasa por acá y la crea,
   * con el nombre del usuario (ADR-0017).
   *
   * Si el usuario o todas sus empresas están dados de baja, responde 403 y la
   * sesión no se crea. El login llega acá con la contraseña ya verificada: el
   * motivo solo lo ve quien la conoce.
   */
  async function asegurarEmpresa(usuarioId: string, body: unknown): Promise<string> {
    // Una fila por membresía; si no tiene ninguna, una sola con `empresaId` null.
    const filas = await db
      .select({
        nombre: schema.usuario.nombre,
        usuarioBaja: schema.usuario.deletedAt,
        empresaId: schema.membresia.empresaId,
        empresaBaja: schema.empresa.deletedAt,
      })
      .from(schema.usuario)
      .leftJoin(schema.membresia, eq(schema.membresia.usuarioId, schema.usuario.id))
      .leftJoin(schema.empresa, eq(schema.empresa.id, schema.membresia.empresaId))
      .where(eq(schema.usuario.id, usuarioId));
    const [usuario] = filas;
    if (!usuario) throw new Error("La sesión es de un usuario que no existe");
    if (usuario.usuarioBaja) throw APIError.from("FORBIDDEN", BAJA.usuario);

    const vigente = filas.find((f) => f.empresaId && !f.empresaBaja);
    if (vigente?.empresaId) return vigente.empresaId;
    // Tiene empresa, pero de baja: no es un alta a medias, no se le crea otra.
    if (usuario.empresaId) throw APIError.from("FORBIDDEN", BAJA.empresa);

    const { nombreEmpresa } = (body ?? {}) as { nombreEmpresa?: unknown };
    const nombre =
      typeof nombreEmpresa === "string" && nombreEmpresa.trim()
        ? nombreEmpresa.trim()
        : usuario.nombre;
    const empresaId = crypto.randomUUID();
    await escrituraAtomica((tx) => [
      tx.insert(schema.empresa).values({ id: empresaId, nombre, slug: empresaId }),
      tx.insert(schema.membresia).values({ empresaId, usuarioId, rol: "owner" }),
      ...valoresPorDefecto(tx, empresaId),
    ]);
    return empresaId;
  }

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    trustedOrigins: env.trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        usuario: schema.usuario,
        sesion: schema.sesion,
        cuentaAcceso: schema.cuentaAcceso,
        verificacion: schema.verificacion,
        empresa: schema.empresa,
        membresia: schema.membresia,
        invitacion: schema.invitacion,
      },
      // El driver HTTP de Neon no tiene transacciones interactivas (ADR-0002).
      transaction: false,
    }),
    emailAndPassword: { enabled: true },
    user: {
      modelName: "usuario",
      fields: { name: "nombre" },
    },
    session: {
      modelName: "sesion",
      fields: { userId: "usuarioId" },
    },
    account: {
      modelName: "cuentaAcceso",
      fields: { userId: "usuarioId" },
    },
    verification: { modelName: "verificacion" },
    advanced: {
      database: { generateId: "uuid" },
      defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: "lax" },
    },
    databaseHooks: {
      session: {
        create: {
          // Better Auth deja la organización activa vacía al crear la sesión:
          // se fija con la empresa del usuario (ADR-0012 §3), que se crea acá
          // si todavía no existe. Es el único lugar que crea empresas en el
          // alta: en el registro corre antes que cualquier hook `after`.
          before: async (sesion, ctx) => {
            const empresaId = await asegurarEmpresa(sesion.userId, ctx?.body);
            return { data: { ...sesion, activeOrganizationId: empresaId } };
          },
        },
      },
    },
    plugins: [
      organization({
        // Las empresas se crean solo en el alta (ADR-0012 y ADR-0017): por acá
        // nacerían sin su cuenta ni sus categorías.
        allowUserToCreateOrganization: false,
        // La baja es lógica (03-modelo-datos §3.6). Este borrado es físico y
        // quita las membresías antes de que la base lo rechace.
        disableOrganizationDeletion: true,
        schema: {
          organization: { modelName: "empresa", fields: { name: "nombre" } },
          member: {
            modelName: "membresia",
            fields: { organizationId: "empresaId", userId: "usuarioId", role: "rol" },
          },
          invitation: {
            modelName: "invitacion",
            fields: {
              organizationId: "empresaId",
              inviterId: "invitadoPorId",
              role: "rol",
              status: "estado",
            },
          },
          session: { fields: { activeOrganizationId: "empresaActivaId" } },
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof crearAuth>;
