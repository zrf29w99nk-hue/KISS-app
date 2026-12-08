import { describe, expect, it } from "vitest";
import { heeftRecht, isBeheerrol, ROLLEN } from "../src/kern/rechten";

describe("rollen en rechten", () => {
  it("enkel bedrijfsadmin en consultant mogen instellingen en toegang beheren", () => {
    for (const rol of ROLLEN) {
      const beheer = rol === "bedrijfsadmin" || rol === "consultant";
      expect(heeftRecht(rol, "bedrijf.instellingen")).toBe(beheer);
      expect(heeftRecht(rol, "bedrijf.toegang_beheren")).toBe(beheer);
      expect(isBeheerrol(rol)).toBe(beheer);
    }
  });

  it("een gewone gebruiker kan invoeren maar niet verwerken", () => {
    expect(heeftRecht("gebruiker", "logboek.invoeren")).toBe(true);
    expect(heeftRecht("gebruiker", "logboek.verwerken")).toBe(false);
  });
});

describe("rechten stap 2", () => {
  it("enkel beheerders zien het activiteitenlog; iedereen mag opladen; alle bestanden enkel voor verwerkers en beheerders", () => {
    for (const rol of ROLLEN) {
      const beheer = rol === "bedrijfsadmin" || rol === "consultant";
      expect(heeftRecht(rol, "bedrijf.activiteitenlog")).toBe(beheer);
      expect(heeftRecht(rol, "bestanden.opladen")).toBe(true);
      expect(heeftRecht(rol, "bestanden.alle_lezen")).toBe(rol !== "gebruiker");
    }
  });
});

describe("rechten stap 4", () => {
  it("logboekinstellingen: preventiemedewerker, bedrijfsadmin en consultant, niet de gewone gebruiker", () => {
    for (const rol of ROLLEN) expect(heeftRecht(rol, "logboek.instellingen")).toBe(rol !== "gebruiker");
  });
});
