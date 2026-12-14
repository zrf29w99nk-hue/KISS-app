import { describe, expect, it } from "vitest";
import { berekenRechten, heeftRecht, niveauVoor, RECHTEN, rolNaam, type Niveau, type Recht } from "../src/kern/rechten";

const houder = (rol: "admin" | "gebruiker", niveaus: Record<string, Niveau> = {}) => ({ rechten: berekenRechten(rol, niveaus) });
const ADMIN_ENKEL: Recht[] = [
  "bedrijf.instellingen", "bedrijf.toegang_beheren", "bedrijf.activiteitenlog", "vertrouwelijk.lezen", "bestanden.alle_lezen",
  "logboek.instellingen", "logboek.categorieen", "bibliotheek.instellingen",
];

describe("vereenvoudigd rechtenmodel (BESLIST door Rob, 14/12/2026)", () => {
  it("een admin heeft automatisch alle rechten, ook met moduleniveau geen", () => {
    const a = houder("admin", { logboek: "geen", bibliotheek: "geen" });
    for (const r of RECHTEN) expect(heeftRecht(a, r)).toBe(true);
    expect(niveauVoor("admin", { logboek: "geen" }, "logboek")).toBe("bewerken");
  });

  it("een gebruiker zonder eigen instelling krijgt de standaard: alles bekijken, niets bewerken, geen instellingen", () => {
    const g = houder("gebruiker");
    for (const r of ["logboek.invoeren", "logboek.lezen", "bedrijfsprofiel.lezen", "bibliotheek.lezen", "bestanden.opladen"] as Recht[]) {
      expect(heeftRecht(g, r)).toBe(true);
    }
    for (const r of ["logboek.verwerken", "bedrijfsprofiel.wijzigen", "bibliotheek.beheren", ...ADMIN_ENKEL] as Recht[]) {
      expect(heeftRecht(g, r)).toBe(false);
    }
  });

  it("niveau bewerken omvat bekijken, maar nooit instellingen of vertrouwelijke gegevens", () => {
    const g = houder("gebruiker", { logboek: "bewerken", bibliotheek: "bewerken", bedrijfsprofiel: "bewerken" });
    for (const r of ["logboek.lezen", "logboek.verwerken", "bibliotheek.lezen", "bibliotheek.beheren", "bedrijfsprofiel.lezen", "bedrijfsprofiel.wijzigen"] as Recht[]) {
      expect(heeftRecht(g, r)).toBe(true);
    }
    for (const r of ADMIN_ENKEL) expect(heeftRecht(g, r)).toBe(false);
  });

  it("niet zichtbaar: geen rechten op de module, maar snelle invoer in het logboek blijft altijd", () => {
    const g = houder("gebruiker", { logboek: "geen", bibliotheek: "geen", bedrijfsprofiel: "geen" });
    expect(heeftRecht(g, "logboek.invoeren")).toBe(true);
    expect(heeftRecht(g, "bestanden.opladen")).toBe(true);
    for (const r of ["logboek.lezen", "logboek.verwerken", "bibliotheek.lezen", "bibliotheek.beheren", "bedrijfsprofiel.lezen"] as Recht[]) {
      expect(heeftRecht(g, r)).toBe(false);
    }
  });

  it("oude rollen blijven leesbaar in de historiek", () => {
    expect(rolNaam("admin")).toBe("Admin");
    expect(rolNaam("preventiemedewerker")).toBe("Preventiemedewerker (oud)");
  });
});
