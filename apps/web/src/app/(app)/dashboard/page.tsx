import type { Metadata } from "next";
import { requerirSesion } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

// Marcador: el contenido llega con el #30.
export default async function DashboardPage() {
  await requerirSesion();
  return (
    <>
      <h1>Dashboard</h1>
      <p>
        Acá vas a ver los ingresos, los egresos y el saldo de tu empresa. Todavía no está
        disponible.
      </p>
    </>
  );
}
