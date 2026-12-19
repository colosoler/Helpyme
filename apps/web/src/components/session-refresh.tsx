"use client";

import { useEffect } from "react";

/**
 * Renueva la sesión mientras la web se usa. Tiene que pedirlo el navegador:
 * /v1 no la renueva, y un Server Component no puede guardar la cookie nueva
 * (02-arquitectura-api §2.1). Sin esto vencería a los 7 días del login.
 */
export function SessionRefresh() {
  useEffect(() => {
    async function renovar() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/auth/get-session");
        if (res.ok && (await res.json()) === null) window.location.assign("/login");
      } catch {
        // Sin conexión: se reintenta la próxima vez que se mire la pestaña.
      }
    }
    renovar();
    document.addEventListener("visibilitychange", renovar);
    return () => document.removeEventListener("visibilitychange", renovar);
  }, []);
  return null;
}
