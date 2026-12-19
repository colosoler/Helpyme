import type { Sesion } from "@helpyme/shared";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { consultarSesion } from "./consultar-sesion";

/** Sesión del request; `cache` evita repetir la consulta entre el layout y la página. */
export const getSesion = cache(async (): Promise<Sesion | null> => {
  return consultarSesion(process.env.NEXT_PUBLIC_API_URL, (await headers()).get("cookie"));
});

/**
 * La llama cada página protegida, además del layout: al navegar entre páginas
 * Next no vuelve a ejecutar el layout.
 */
export async function requerirSesion(): Promise<Sesion> {
  const sesion = await getSesion();
  if (!sesion) redirect("/login");
  return sesion;
}
