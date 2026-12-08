import { describe, expect, it } from "vitest";
import { MODULES, vindModule } from "../src/modules/registry";

describe("moduleregister", () => {
  it("heeft unieke slugs", () => {
    const slugs = MODULES.map((m) => m.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("toont fase 2-modules nooit als beschikbaar", () => {
    for (const m of MODULES.filter((m) => m.fase === 2)) expect(m.status).toBe("later");
  });

  it("bevat alle fase 1-hoofdstukken uit het fundamentdocument", () => {
    const verwacht = ["logboek", "bedrijfsprofiel", "bibliotheek", "agenda", "procedures",
      "audit", "gpp-jap", "meldingen", "inspecties", "statistieken"];
    for (const slug of verwacht) expect(vindModule(slug)?.fase).toBe(1);
  });
});
