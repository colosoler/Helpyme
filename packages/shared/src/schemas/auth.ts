import { z } from "zod";

/**
 * Formularios de registro y login, y la sesión que ve la web (#17). Los
 * mensajes se muestran tal cual al lado de cada campo.
 */

const textoObligatorio = (mensaje: string) => z.string(mensaje).trim().min(1, mensaje);

const emailSchema = z
  .string("Ingresá tu email.")
  .trim()
  .min(1, "Ingresá tu email.")
  .pipe(z.email("El email no es válido. Ejemplo: ana@empresa.com."));

/** Los límites de la contraseña son los de Better Auth, que los vuelve a comprobar. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const registroSchema = z.object({
  nombre: textoObligatorio("Ingresá tu nombre."),
  nombreEmpresa: textoObligatorio("Ingresá el nombre de tu empresa."),
  email: emailSchema,
  password: z
    .string("Ingresá una contraseña.")
    .min(1, "Ingresá una contraseña.")
    .min(PASSWORD_MIN, `La contraseña tiene que tener al menos ${PASSWORD_MIN} caracteres.`)
    .max(PASSWORD_MAX, `La contraseña no puede superar los ${PASSWORD_MAX} caracteres.`),
});

export type Registro = z.infer<typeof registroSchema>;

/** En el login no se exige el largo: una contraseña corta es simplemente incorrecta. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string("Ingresá tu contraseña.").min(1, "Ingresá tu contraseña."),
});

export type Login = z.infer<typeof loginSchema>;

/** Respuesta de `GET /v1/sesion`. */
export const sesionSchema = z.object({
  usuario: z.object({ nombre: z.string(), email: z.string() }),
  empresa: z.object({ nombre: z.string() }),
});

export type Sesion = z.infer<typeof sesionSchema>;
