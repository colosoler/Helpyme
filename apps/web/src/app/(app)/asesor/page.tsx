import type { Metadata } from "next";
import { requerirSesion } from "@/lib/session";

export const metadata: Metadata = { title: "Asesor" };

// Marcador: el contenido llega con el #30.
export default async function AsesorPage() {
  await requerirSesion();
  return (
    <>
      <h1>Asesor</h1>
      <p>
        Acá vas a poder hacerle preguntas al asesor sobre tus números. Todavía no está disponible.
      </p>
    </>
  );
}
