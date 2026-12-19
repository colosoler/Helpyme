import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegistroPage() {
  return (
    <>
      <h1>Crear cuenta</h1>
      <AuthForm modo="registro" />
      <p className="alternativa">
        ¿Ya tenés cuenta? <Link href="/login">Ingresar</Link>
      </p>
    </>
  );
}
