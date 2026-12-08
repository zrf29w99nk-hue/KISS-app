import { createReadStream } from "node:fs";
import { link, mkdir, open, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

/**
 * Opslag van bestandsinhoud. De databank (tabel bestand) bewaart wie, wat en
 * van welk bedrijf; de opslag bewaart enkel de bytes onder een sleutel die de
 * server zelf kiest.
 *
 * Nu: lokale map (ontwikkeling op de Mac). Later: privé S3-compatibele opslag
 * in de EU (bv. Cellar bij Clever Cloud), via dezelfde interface. De rest van
 * KIS hoeft daarvoor niet te veranderen.
 *
 * Regels voor elke implementatie:
 * - Nooit publiek bereikbaar: lezen gebeurt altijd via KIS, na rechtencontrole.
 * - Een sleutel wordt nooit overschreven.
 * - Geen verwijderfunctie voor gewone werking. Fysiek wissen komt later via
 *   bewaarbeheer, en enkel voor bestanden die niets meer gebruikt.
 */
export interface Opslag {
  /** Bewaart nieuwe inhoud. Faalt als de sleutel al bestaat. */
  bewaar(sleutel: string, inhoud: Uint8Array): Promise<void>;
  /** Leest de inhoud als stroom (voor downloads). */
  lees(sleutel: string): Promise<ReadableStream<Uint8Array>>;
  /**
   * Ruimt inhoud op waarvoor nooit een databankrij werd aangemaakt (mislukte
   * upload). Geen verwijderfunctie voor geregistreerde bestanden.
   */
  ruimMislukteUploadOp(sleutel: string): Promise<void>;
}

const SLEUTEL = /^[0-9a-f-]{36}\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/;

/** Sleutel: bedrijf/jaar/maand/willekeurig-id. Geen bestandsnaam, dus geen informatie in het pad. */
export function maakSleutel(bedrijfId: string, nu = new Date()): string {
  const jaar = String(nu.getUTCFullYear());
  const maand = String(nu.getUTCMonth() + 1).padStart(2, "0");
  return `${bedrijfId}/${jaar}/${maand}/${crypto.randomUUID()}`;
}

export class LokaleOpslag implements Opslag {
  constructor(private readonly basis: string) {}

  private pad(sleutel: string): string {
    if (!SLEUTEL.test(sleutel)) throw new Error("Ongeldige opslagsleutel.");
    const basis = path.resolve(this.basis);
    const p = path.resolve(basis, sleutel);
    if (!p.startsWith(basis + path.sep)) throw new Error("Ongeldige opslagsleutel.");
    return p;
  }

  async bewaar(sleutel: string, inhoud: Uint8Array): Promise<void> {
    const doel = this.pad(sleutel);
    await mkdir(path.dirname(doel), { recursive: true, mode: 0o700 });
    // Eerst naar een tijdelijk bestand, dan in één keer koppelen: nooit een half bestand.
    const tijdelijk = `${doel}.deel`;
    const fh = await open(tijdelijk, "wx", 0o600);
    try {
      await fh.writeFile(inhoud);
      await fh.sync();
    } finally {
      await fh.close();
    }
    // link() faalt als het doel al bestaat (rename zou stil overschrijven).
    try {
      await link(tijdelijk, doel);
    } finally {
      await rm(tijdelijk, { force: true });
    }
  }

  async lees(sleutel: string): Promise<ReadableStream<Uint8Array>> {
    const p = this.pad(sleutel);
    await stat(p); // geeft een duidelijke fout als het bestand ontbreekt
    return Readable.toWeb(createReadStream(p)) as ReadableStream<Uint8Array>;
  }

  async ruimMislukteUploadOp(sleutel: string): Promise<void> {
    await rm(this.pad(sleutel), { force: true });
  }
}

let opslag: Opslag | undefined;

/** De ingestelde opslag. Map via KIS_OPSLAG_MAP, standaard ./opslag (niet in git). */
export function getOpslag(): Opslag {
  opslag ??= new LokaleOpslag(process.env.KIS_OPSLAG_MAP ?? path.join(process.cwd(), "opslag"));
  return opslag;
}

/** Enkel voor tests. */
export function zetOpslag(o: Opslag | undefined) {
  opslag = o;
}
