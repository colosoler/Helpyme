import type { ReactNode } from "react";
import { AppNav } from "@/components/app-nav";
import { LogoutButton } from "@/components/logout-button";
import { SessionRefresh } from "@/components/session-refresh";
import { requerirSesion } from "@/lib/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { usuario, empresa } = await requerirSesion();

  return (
    <>
      <SessionRefresh />
      <header className="encabezado">
        <span className="marca">Helpyme</span>
        <AppNav />
        <div className="cuenta">
          <p>
            <strong>{empresa.nombre}</strong>
            <span title={usuario.email}>{usuario.nombre}</span>
          </p>
          <LogoutButton />
        </div>
      </header>
      <main className="contenido">{children}</main>
    </>
  );
}
