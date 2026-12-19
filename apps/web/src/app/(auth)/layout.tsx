import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSesion } from "@/lib/session";

/** Login y registro. Quien ya tiene sesión va directo al panel. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  // Si la API no responde se muestra el formulario igual, que informa el error al enviar.
  const sesion = await getSesion().catch(() => null);
  if (sesion) redirect("/dashboard");

  return (
    <main className="auth">
      <Link href="/" className="marca">
        Helpyme
      </Link>
      <div className="tarjeta">{children}</div>
    </main>
  );
}
