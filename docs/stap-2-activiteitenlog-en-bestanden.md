# Stap 2: technisch activiteitenlog en bestandsopslag

Versie 0.1, 8 december 2026. Legende: **[VASTGELEGD]** keuze van Rob, **[VOORSTEL]** voorstel van Claude (te bevestigen), **[VRAAG]** open punt.

Afbakening volgens het fundamentdocument (§3, stap 2): technisch activiteitenlog (enkel admins) en afgeschermde bestandsopslag per bedrijf met rechtencontrole bij elke download. Klaar wanneer: elke wijziging uit stap 1 in het log staat, en een bestandslink niet werkt voor iemand zonder toegang.

## Technisch activiteitenlog

- **Wat:** wie wijzigde wat, wanneer, per veld van oude naar nieuwe waarde. Gescheiden van het inhoudelijke logboek (stap 3). **[VASTGELEGD]**
- **Wie ziet het:** bedrijfsadmin en consultant met beheerrecht, enkel voor het actieve bedrijf (Bedrijfsinstellingen > Activiteitenlog). **[VASTGELEGD]**
- **Hoe:** de databank schrijft het log zelf (triggers), niet de app. Een vergeten regel code kan dus geen wijziging buiten het log houden, en nieuwe tabellen krijgen met één regel hetzelfde log. **[VOORSTEL]**
- **Onveranderlijk:** niemand kan logregels wijzigen of verwijderen, ook de databankeigenaar niet via gewone opdrachten. **[VOORSTEL]**
- **Wat staat erin nu:** bedrijf aangemaakt en hernoemd, toegang gegeven, rol gewijzigd, toegang ingetrokken, modules aan/uit, bestanden opgeladen, gekoppeld, ontkoppeld en verwijderd.
- **Accounts** (aangemaakt, wachtwoord gewijzigd, KIS-beheerder ja/nee): niet bedrijfsgebonden, dus zichtbaar voor de KIS-beheerder in KIS-beheer en niet voor bedrijven. Wachtwoorden en sleutels worden nooit gelogd, enkel het feit "wachtwoord gewijzigd". **[VOORSTEL]**
- **Systeem:** wijzigingen zonder aangemelde persoon (bv. het script `kis:beheerder`) staan erin als "Systeem".
- Bekijken en downloaden worden **niet** gelogd: het log gaat over wijzigingen. Zie open vragen.

## Bestandsopslag

- **Privé per bedrijf:** elk bestand hoort bij precies één bedrijf. Openen gebeurt altijd via KIS (`/bestanden/<id>`), na controle van aanmelding, toegang tot het actieve bedrijf en recht. Geen publieke links. Bestaat het bestand niet of mag je het niet openen, dan krijg je "Niet gevonden" (we verklappen niet dat het bestaat). **[VASTGELEGD]**
- **Wie mag wat [VOORSTEL]:**
  - Opladen: iedereen met toegang tot het bedrijf.
  - Openen: wie het zelf opgeladen heeft, plus preventiemedewerker, bedrijfsadmin en consultant (recht "alle bestanden"). Vanaf de volgende hoofdstukken komt erbij: wie het onderdeel mag zien waar het bestand bij hoort (bv. een logboekitem).
  - Verwijderen: wie het opgeladen heeft, of een bedrijfsbeheerder.
- **Eén keer opgeslagen, nooit gekopieerd:** onderdelen verwijzen naar het bestand via een "bestandsgebruik" (welk onderdeel, sinds wanneer, door wie, te bewaren ja/nee). **[VASTGELEGD principe]**
- **Niet verwijderen zolang iets het gebruikt:** zolang een te bewaren gebruik actief is, weigert de databank zelf het verwijderen. **[VASTGELEGD]**
- **Verwijderen = markeren:** de inhoud blijft bewaard; beheerders kunnen een verwijderd bestand nog openen. Fysiek wissen bestaat nog niet en komt later via bewaarbeheer. **[VASTGELEGD]**
- **Onveranderlijke inhoud:** een bestand wordt nooit overschreven. Een nieuwe versie is een nieuw bestand. Elk bestand krijgt een controlegetal (SHA-256) om beschadiging of manipulatie te kunnen vaststellen. **[VOORSTEL]**
- **Toegelaten types [VOORSTEL]:** pdf, jpg/jpeg, png, webp, heic/heif, docx, xlsx, pptx, odt, ods, doc, xls, ppt, txt, csv. Maximaal 25 MB per bestand. KIS bepaalt het type zelf op basis van extensie én inhoud (een hernoemd webbestand wordt geweigerd).
- **Opslagplaats:** nu een lokale map (`opslag/` in de app-map op de Mac, niet in git). De code gebruikt een tussenlaag zodat we later zonder wijzigingen elders overstappen naar privé S3-compatibele opslag in de EU (bv. Cellar bij Clever Cloud). Bestandsnamen staan niet in de opslag zelf, enkel een willekeurig nummer per bedrijf.

## Testpagina

Bedrijfsinstellingen > **Bestandsopslag (Test)**, enkel voor beheerders. Dit is uitdrukkelijk een testpagina, geen eindfunctie: vanaf stap 3 laad je bestanden op bij een logboekitem. "Testgebruik" doet alsof een dossier het bestand gebruikt, zodat je kan nagaan dat verwijderen dan geweigerd wordt.

## Hoe kan je het proberen?

1. Meld je aan als bedrijfsadmin en kies een bedrijf.
2. Wijzig de bedrijfsnaam en geef iemand toegang. Open daarna **Activiteitenlog**: je ziet beide wijzigingen met je naam, tijdstip en details per veld.
3. Open **Bestandsopslag (Test)**, laad een pdf of foto op en open ze via de link.
4. Klik "Testgebruik starten" en dan "Verwijderen": dat wordt geweigerd. Stop het testgebruik en verwijder opnieuw: nu lukt het (gemarkeerd).
5. Kopieer de bestandslink, meld je aan als iemand van een ander bedrijf (of een gewone gebruiker) en open de link: "Niet gevonden".

## Wat is getest

- Automatische tests (`tests/activiteitenlog.test.ts`, `tests/bestanden.test.ts`): alle wijzigingen uit stap 1 staan in het log met de juiste persoon; geen logregels van een ander bedrijf; gewone gebruiker kan het log niet lezen; de app kan het log niet schrijven, wijzigen of wissen; geen wachtwoordwaarden in het log; bestand van bedrijf A niet te openen of te koppelen vanuit bedrijf B; gebruikt bestand niet te verwijderen (ook niet rechtstreeks in de databank); verwijderen markeert enkel; inhoud onveranderlijk; foute types en te grote bestanden geweigerd.
- Doorgeklikt in de echte app (lokale testdatabank): opladen, openen, valse pdf geweigerd, verwijderen geweigerd bij gebruik en daarna gelukt, log correct, link geeft 404 voor ander bedrijf, gewone gebruiker en niet-aangemelde bezoeker.

## Wat ontbreekt nog (bewust)

- Fysiek wissen en bewaartermijnen (later, bewaarbeheer).
- Privé EU-opslag online (bij de overstap naar Clever Cloud). Ook back-ups van de opslagmap.
- Virusscan op opgeladen bestanden: aan te raden vóór echte klanten.
- Opslagquotum per bedrijf/abonnement.
- Logboek van wie gevoelige bestanden bekeek of downloadde (zie vraag 1).
- Filteren en exporteren van het activiteitenlog.

## Open vragen

1. **[VRAAG]** Moet KIS ook loggen wie een bestand of gevoelig dossier **bekeken of gedownload** heeft? Voorstel: ja, maar enkel voor gevoelige gegevens (meldingen/ongevallen, stap 10), om het log leesbaar te houden.
2. **[VRAAG]** Hoe lang moet het activiteitenlog bewaard blijven? Nu: onbeperkt. **[TE VALIDEREN]** samen met de bewaartermijnen per hoofdstuk.
3. **[VRAAG]** Zijn de toegelaten bestandstypes en 25 MB goed? Bijvoorbeeld video (toolbox) of e-mailberichten (.msg/.eml) toevoegen?
4. **[VRAAG]** Mag een gewone gebruiker de bestanden van collega's zien? Nu niet (enkel eigen bestanden), in lijn met het voorstel om het logboek standaard af te schermen (fundamentdocument §5, vraag 4).
