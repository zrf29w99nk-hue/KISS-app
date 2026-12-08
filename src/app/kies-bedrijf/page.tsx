import { kiesBedrijf } from "@/app/acties";
import { huidigeGebruiker, leesActiefBedrijf } from "@/kern/sessie";
import { mijnBedrijven } from "@/kern/toegang";
import { ROL_NAMEN, isRol } from "@/kern/rechten";

export default async function KiesBedrijf({ searchParams }: { searchParams: Promise<{ fout?: string }> }) {
  const g = await huidigeGebruiker();
  const [lijst, actief, { fout }] = await Promise.all([mijnBedrijven(g.id), leesActiefBedrijf(), searchParams]);
  return (
    <>
      <h1>Kies een bedrijf</h1>
      {fout === "geen-toegang" && <p className="fout">Je hebt geen toegang (meer) tot dat bedrijf.</p>}
      {lijst.length === 0 ? (
        <p className="melding">
          Je hebt nog geen toegang tot een bedrijf. Vraag een bedrijfsadmin of je consultant om je toegang te geven.
          {g.kisBeheerder && " Als KIS-beheerder kan je via KIS-beheer een bedrijf aanmaken."}
        </p>
      ) : (
        <ul className="bedrijfslijst">
          {lijst.map((b) => (
            <li key={b.id}>
              <form action={kiesBedrijf}>
                <input type="hidden" name="bedrijfId" value={b.id} />
                <button type="submit">
                  <strong>{b.naam}</strong>{actief?.bedrijf.id === b.id && " (actief)"}
                  <br /><span className="uitleg">{isRol(b.rol) ? ROL_NAMEN[b.rol] : b.rol}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
