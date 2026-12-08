/**
 * Foutsoorten van KIS. Zonder afhankelijkheden, zodat ook schermcode ze kan gebruiken.
 */

/** Fout met een boodschap die veilig aan de gebruiker getoond mag worden. */
export class KisFout extends Error {}
/** De gebruiker heeft geen toegang tot dit bedrijf of mist het nodige recht. */
export class GeenToegang extends KisFout {
  constructor(boodschap = "Je hebt geen toegang tot deze functie.") { super(boodschap); }
}
