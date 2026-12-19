"use client";

/** Falla de la API o de una página. No es lo mismo que no tener sesión: eso va al login. */
export default function ErrorPage() {
  return (
    <main className="portada">
      <h1>No pudimos cargar la página</h1>
      <p>Puede ser un problema momentáneo. Volvé a intentar en unos minutos.</p>
      <p className="acciones">
        <button type="button" className="boton" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </p>
    </main>
  );
}
