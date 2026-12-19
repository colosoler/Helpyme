"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECCIONES = [
  { href: "/carga", nombre: "Carga" },
  { href: "/dashboard", nombre: "Dashboard" },
  { href: "/asesor", nombre: "Asesor" },
];

export function AppNav() {
  const ruta = usePathname();
  return (
    <nav aria-label="Principal" className="nav">
      {SECCIONES.map(({ href, nombre }) => (
        <Link
          key={href}
          href={href}
          aria-current={ruta === href || ruta.startsWith(`${href}/`) ? "page" : undefined}
        >
          {nombre}
        </Link>
      ))}
    </nav>
  );
}
