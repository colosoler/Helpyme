"use client";

import { useState } from "react";
import { enviarAuth } from "@/lib/auth-client";

export function LogoutButton() {
  const [fallo, setFallo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function salir() {
    setFallo(false);
    setEnviando(true);
    if ((await enviarAuth("/sign-out")) === null) {
      // Navegación completa: borra de memoria las páginas con datos de la empresa.
      window.location.assign("/login");
      return;
    }
    setFallo(true);
    setEnviando(false);
  }

  return (
    <>
      <button type="button" className="boton-secundario" onClick={salir} disabled={enviando}>
        Cerrar sesión
      </button>
      {fallo && (
        <p role="alert" className="aviso-error">
          No pudimos cerrar la sesión. Volvé a intentar.
        </p>
      )}
    </>
  );
}
