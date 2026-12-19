import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Ingresar" };

export default function LoginPage() {
  return (
    <>
      <h1>Ingresar</h1>
      <AuthForm modo="login" />
      <p className="alternativa">
        ¿No tenés cuenta? <Link href="/registro">Crear una</Link>
      </p>
    </>
  );
}
