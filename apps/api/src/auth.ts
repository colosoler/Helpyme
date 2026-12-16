import { type Db, schema } from "@helpyme/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { and, eq, isNull } from "drizzle-orm";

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

export function crearAuth(db: Db, env: AuthEnv) {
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
      user: {
        create: {
          // El registro crea la empresa y la membresía `owner` (ADR-0012 §4).
          // `db.batch` corre todo en una transacción no interactiva: o queda
          // todo, o nada.
          //
          // Better Auth encola los hooks `after` y los corre al terminar el
          // endpoint, cuando la sesión del registro ya existe sin empresa
          // activa: por eso el batch también la completa. Si algún día el hook
          // corriera antes, la sesión la tomaría del hook `session.create`.
          after: async (usuario, ctx) => {
            const body = (ctx?.body ?? {}) as { nombreEmpresa?: unknown };
            const nombre =
              typeof body.nombreEmpresa === "string" && body.nombreEmpresa.trim()
                ? body.nombreEmpresa.trim()
                : usuario.name;
            const empresaId = crypto.randomUUID();
            await db.batch([
              db.insert(schema.empresa).values({ id: empresaId, nombre, slug: empresaId }),
              db
                .insert(schema.membresia)
                .values({ empresaId, usuarioId: usuario.id, rol: "owner" }),
              db
                .update(schema.sesion)
                .set({ empresaActivaId: empresaId })
                .where(
                  and(
                    eq(schema.sesion.usuarioId, usuario.id),
                    isNull(schema.sesion.empresaActivaId),
                  ),
                ),
            ]);
          },
        },
      },
      session: {
        create: {
          // Better Auth deja la organización activa vacía al iniciar sesión:
          // se fija con la membresía del usuario (ADR-0012 §3).
          before: async (sesion) => {
            const [membresia] = await db
              .select({ empresaId: schema.membresia.empresaId })
              .from(schema.membresia)
              .where(eq(schema.membresia.usuarioId, sesion.userId))
              .limit(1);
            return { data: { ...sesion, activeOrganizationId: membresia?.empresaId ?? null } };
          },
        },
      },
    },
    plugins: [
      organization({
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
