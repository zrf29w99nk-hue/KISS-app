export function GeenToegangMelding({ tekst }: { tekst?: string }) {
  return (
    <>
      <h1>Geen toegang</h1>
      <p className="melding">{tekst ?? "Je hebt geen toegang tot deze pagina in het actieve bedrijf."}</p>
    </>
  );
}
