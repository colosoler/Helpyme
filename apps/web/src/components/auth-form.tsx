"use client";

import { loginSchema, PASSWORD_MIN, registroSchema, validarFormulario } from "@helpyme/shared";
import { type FormEvent, useState } from "react";
import { enviarAuth } from "@/lib/auth-client";

interface CampoProps {
  nombre: string;
  etiqueta: string;
  tipo?: "text" | "email" | "password";
  autoComplete: string;
  ayuda?: string;
  error?: string;
}

function Campo({ nombre, etiqueta, tipo = "text", autoComplete, ayuda, error }: CampoProps) {
  const detalle = error ?? ayuda;
  return (
    <div className="campo">
      <label htmlFor={nombre}>{etiqueta}</label>
      <input
        id={nombre}
        name={nombre}
        type={tipo}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={detalle ? `${nombre}-detalle` : undefined}
      />
      {detalle && (
        <p id={`${nombre}-detalle`} className={error ? "campo-error" : "campo-ayuda"}>
          {detalle}
        </p>
      )}
    </div>
  );
}

const TEXTOS = {
  login: { boton: "Ingresar", enviando: "Ingresando…" },
  registro: { boton: "Crear cuenta", enviando: "Creando la cuenta…" },
};

export function AuthForm({ modo }: { modo: keyof typeof TEXTOS }) {
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const esRegistro = modo === "registro";

  /** Devuelve el error general, null si salió bien o undefined si hay campos para corregir. */
  async function enviar(valores: Record<string, unknown>): Promise<string | null | undefined> {
    if (esRegistro) {
      const r = validarFormulario(registroSchema, valores);
      setErrores(r.ok ? {} : r.errores);
      if (!r.ok) return undefined;
      const { nombre, ...datos } = r.datos;
      return enviarAuth("/sign-up/email", { ...datos, name: nombre });
    }
    const r = validarFormulario(loginSchema, valores);
    setErrores(r.ok ? {} : r.errores);
    return r.ok ? enviarAuth("/sign-in/email", r.datos) : undefined;
  }

  async function onSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const form = evento.currentTarget;
    setErrorGeneral(null);
    setEnviando(true);
    const error = await enviar(Object.fromEntries(new FormData(form)));
    if (error === null) {
      // Navegación completa: descarta lo que Next haya guardado sin sesión.
      window.location.assign("/dashboard");
      return;
    }
    setEnviando(false);
    if (error) setErrorGeneral(error);
    // Después de que React marque los campos, el foco va al primero con error.
    else requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid]")?.focus());
  }

  return (
    // `method="post"`: si se envía antes de que cargue el JavaScript, la
    // contraseña no termina en la URL.
    <form method="post" noValidate onSubmit={onSubmit} aria-busy={enviando}>
      {esRegistro && (
        <>
          <Campo nombre="nombre" etiqueta="Tu nombre" autoComplete="name" error={errores.nombre} />
          <Campo
            nombre="nombreEmpresa"
            etiqueta="Nombre de la empresa"
            autoComplete="organization"
            error={errores.nombreEmpresa}
          />
        </>
      )}
      <Campo
        nombre="email"
        etiqueta="Email"
        tipo="email"
        autoComplete="email"
        error={errores.email}
      />
      <Campo
        nombre="password"
        etiqueta="Contraseña"
        tipo="password"
        autoComplete={esRegistro ? "new-password" : "current-password"}
        ayuda={esRegistro ? `Al menos ${PASSWORD_MIN} caracteres.` : undefined}
        error={errores.password}
      />
      {errorGeneral && (
        <p role="alert" className="aviso-error">
          {errorGeneral}
        </p>
      )}
      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? TEXTOS[modo].enviando : TEXTOS[modo].boton}
      </button>
    </form>
  );
}
