import { describe, expect, it } from "vitest";
import { esFechaValida, fechaSchema, montoSchema, paginacionSchema } from "../src/schemas/common";

describe("montoSchema", () => {
  it.each(["0", "1520.50", "-1520.5", "999999999999.99", "-0.01"])("acepta %s", (v) => {
    expect(montoSchema.safeParse(v).success).toBe(true);
  });

  it.each(["", "1.234,56", "1520.505", "1e3", "+5", "1 000", "1000000000000"])(
    "rechaza %s",
    (v) => {
      expect(montoSchema.safeParse(v).success).toBe(false);
    },
  );

  it("rechaza un number", () => {
    expect(montoSchema.safeParse(1520.5).success).toBe(false);
  });
});

describe("fechaSchema", () => {
  it.each(["2026-01-31", "2024-02-29"])("acepta %s", (v) => {
    expect(fechaSchema.safeParse(v).success).toBe(true);
  });

  it.each(["2026-02-30", "2025-02-29", "2026-13-01", "31/01/2026", "2026-1-5"])(
    "rechaza %s",
    (v) => {
      expect(esFechaValida(v)).toBe(false);
    },
  );
});

describe("paginacionSchema", () => {
  it("aplica el límite por defecto y lo acota", () => {
    expect(paginacionSchema.parse({}).limite).toBe(50);
    expect(paginacionSchema.safeParse({ limite: "500" }).success).toBe(false);
  });
});
