import type { Metadata } from "next";
import { requerirSesion } from "@/lib/session";

export const metadata: Metadata = { title: "Carga" };

// Marcador: el contenido llega con el #23.
export default async function CargaPage() {
  await requerirSesion();
  return (
    <>
      <h1>Carga</h1>
      <p>Acá vas a poder subir el extracto de tu banco. Todavía no está disponible.</p>
    </>
  );
}
