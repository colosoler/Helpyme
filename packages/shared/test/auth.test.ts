import { describe, expect, it } from "vitest";
import { loginSchema, registroSchema, validarFormulario } from "../src/index";

const valido = {
  nombre: "Ana Pérez",
  nombreEmpresa: "Taller Ana SRL",
  email: "ana@empresa.com",
  password: "una-clave-larga",
};

const erroresDe = (cambios: Record<string, unknown>) => {
  const r = validarFormulario(registroSchema, { ...valido, ...cambios });
  return r.ok ? {} : r.errores;
};

describe("registroSchema", () => {
  it("acepta un registro válido y recorta los espacios, salvo en la contraseña", () => {
    expect(
      validarFormulario(registroSchema, {
        nombre: "  Ana Pérez ",
        nombreEmpresa: " Taller Ana SRL ",
        email: " ana@empresa.com ",
        password: " con espacios ",
      }),
    ).toEqual({ ok: true, datos: { ...valido, password: " con espacios " } });
  });

  it("con el formulario vacío, pide cada campo en castellano", () => {
    expect(erroresDe({ nombre: "", nombreEmpresa: "   ", email: "", password: "" })).toEqual({
      nombre: "Ingresá tu nombre.",
      nombreEmpresa: "Ingresá el nombre de tu empresa.",
      email: "Ingresá tu email.",
      password: "Ingresá una contraseña.",
    });
  });

  it("si falta un campo, da el mismo mensaje que si está vacío", () => {
    expect(erroresDe({ email: undefined, password: null })).toEqual({
      email: "Ingresá tu email.",
      password: "Ingresá una contraseña.",
    });
  });

  it("rechaza un email mal escrito", () => {
    expect(erroresDe({ email: "ana@" })).toEqual({ email: expect.stringMatching(/no es válido/) });
  });

  it("limita el largo de la contraseña igual que Better Auth: de 8 a 128", () => {
    expect(erroresDe({ password: "a".repeat(7) })).toEqual({
      password: expect.stringContaining("al menos 8"),
    });
    expect(erroresDe({ password: "a".repeat(8) })).toEqual({});
    expect(erroresDe({ password: "a".repeat(128) })).toEqual({});
    expect(erroresDe({ password: "a".repeat(129) })).toEqual({
      password: expect.stringContaining("128"),
    });
  });
});

describe("loginSchema", () => {
  it("no exige el largo de la contraseña", () => {
    const datos = { email: "ana@empresa.com", password: "corta" };
    expect(validarFormulario(loginSchema, datos)).toEqual({ ok: true, datos });
  });
});
