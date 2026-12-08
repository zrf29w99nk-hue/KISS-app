import { actiefBedrijf } from "@/kern/sessie";

export default async function Beginscherm() {
  const ctx = await actiefBedrijf();
  return (
    <>
      <h1>Beginscherm</h1>
      <p>Je werkt in <strong>{ctx.bedrijf.naam}</strong>.</p>
      <p className="melding">
        Hier komen later het dashboard, de preventieagenda en de snelle invoer voor het logboek.
        In deze stap werken enkel aanmelden, bedrijfskeuze, gebruikers en toegang.
      </p>
      <div className="raster">
        <section className="vak"><h2>Snelle invoer</h2><p>In opbouw (stap 3).</p></section>
        <section className="vak"><h2>Preventieagenda</h2><p>In opbouw (stap 9).</p></section>
        <section className="vak"><h2>Dashboard</h2><p>In opbouw (stap 14).</p></section>
      </div>
    </>
  );
}
