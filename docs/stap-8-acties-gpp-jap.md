# KIS – Stap 8: Acties, GPP en JAP

Versie 1.2 – 2026-12-16 – aanvullingen na Robs voorbeeldwerkboek interne audit (antwoorden 1-6 van 16/12): gepland jaar volgens prioriteit, verantwoordelijke als functie/afdeling/externe dienst, voortgangscirkeltjes, intern document, Codexboek, kenmerken in het bedrijfsprofiel.
Versie 1.1 – 2026-12-15 – rollend GPP, overname en achterstallige acties toegevoegd na de toelichting van Rob (15/12).
Versie 1.0 – 2026-12-14 – gebouwd na akkoord van Rob op het voorstel v0.1 (vragen 1-10, vraag 7 beantwoord om 22:02).

Legende: **[BESLIST]** keuze van Rob · **[VOORSTEL]** keuze van de bouwer, aan te passen · **[TE VALIDEREN]** inhoudelijk na te kijken door de preventieadviseur; KIS legt dit niet wettelijk vast.

## 1. Kernprincipe

Er is **één actie**, ook als ze in een GPP én in een of meer JAP's staat. Een plan bevat geen kopie, enkel een verwijzing. Verantwoordelijke, deadline, status en voortgang wijzig je waar je wil (actielijst, actie, GPP of JAP) en de wijziging is overal meteen zichtbaar. **[BESLIST]**

## 2. Wat er bijkomt

| Onderdeel | Waar | Wat |
|---|---|---|
| Acties | Acties, GPP en JAP › Acties | Lijst met filters (lopend, verstreken, te plannen, niet ingepland, vervolg nodig, doeltreffend, per verantwoordelijke, plan, domein, vestiging, prioriteit) en nieuwe actie. |
| Actie | Acties › ACT-jaar-volgnummer | Gegevens, opvolging, evaluatie, herkomst (logboek), bijlagen, plannen, vervolgactie, schrappen/wissen, historiek. |
| GPP en JAP | Acties, GPP en JAP › GPP en JAP | Plannen aanmaken, acties toevoegen, snel bijwerken, vaststellen met vaste momentopname, vroegere vaststellingen bekijken en afdrukken. |
| Mijn taken | Menu › Mijn taken, en vak op het beginscherm | Acties waarvan je de verantwoordelijke bent. Je kan ze zelf opvolgen en op uitgevoerd zetten, ook zonder bewerkrecht op de module. **[BESLIST]** |
| Logboek | Logboekitem › Acties | "Naar een actie": nieuwe actie of koppelen aan een bestaande. |
| Persoon | Bedrijfsprofiel › Persoon | Acties van die persoon. |
| Instellingen | Acties, GPP en JAP › Instellingen (admin) | Domeinen per bedrijf (basislijst, hernoemen, (de)activeren). |

## 3. Regels

### Actie
- Nummer ACT-jaar-volgnummer, automatisch. Titel verplicht; de rest optioneel: omschrijving, verantwoordelijke (een **persoon uit het bedrijfsprofiel**), deadline, prioriteit, vestiging of afdeling, domein, geraamde middelen. **[BESLIST]**
- Ontbreekt verantwoordelijke of deadline, dan krijgt de actie het label **"planning onvolledig"**.
- Statussen: Open, In uitvoering, Uitgevoerd, Geschrapt. **[BESLIST]** Uitgevoerd zet de voortgang op 100 % en vraagt een datum (niet in de toekomst, leeg = vandaag). Schrappen vraagt een reden.
- De eerste deadline blijft bewaard; een verschoven deadline is zichtbaar in de historiek.
- Wissen kan enkel door de maker, binnen 24 uur, als de actie nog nergens gebruikt is (geen plan, koppeling of herkomst). Anders: schrappen. Niets wordt echt verwijderd; de databank weigert DELETE.
- Elke wijziging komt in de historiek van de actie (wie, wanneer, van → naar, notitie) en in het activiteitenlog.

### Aanvullingen uit het auditwerkboek **[BESLIST 16/12]**
- **Gepland jaar.** Een actie heeft een gepland jaar. Laat je het leeg, dan volgt het uit de prioriteit: HOOG = startjaar van het lopende GPP, MIDDEL = +2, LAAG = +4 (zonder GPP: dit jaar als basis). Een manueel gekozen jaar gaat altijd voor; wijzigt de prioriteit, dan volgt een automatisch jaar mee, een manueel jaar niet. De verdeelsleutel komt uit Robs werkboek **[TE VALIDEREN]**.
- Wordt een actie opgenomen in het JAP van jaar J, dan wordt het gepland jaar J als het leeg was of later lag. Een vroeger jaar blijft staan (spoor van het doorschuiven) en maakt de actie **achterstallig**.
- **Voorstel bij een plan:** een JAP stelt alle lopende acties voor met een gepland jaar tot en met dat jaar, plus de niet-uitgevoerde acties van het vorige JAP. Een GPP doet hetzelfde tot en met zijn eindjaar, plus het vervangen GPP. Kolom "Waarom" zegt waarom een actie voorgesteld wordt. Alles aangevinkt, selectie mogelijk.
- **Verantwoordelijke** = een persoon, een **functie** (werkgever of een rol uit het bedrijfsprofiel, bv. interne preventieadviseur), een **afdeling/vestiging** of een **externe organisatie** (bv. EDPBW). Hoogstens één. Enkel een gekozen persoon met account ziet de actie in Mijn taken. "Planning onvolledig" = geen verantwoordelijke, of geen deadline én geen gepland jaar.
- **Voortgang** als cirkeltje in 5 stappen (○ 0 % · ◔ gestart · ◑ halfweg · ◕ bijna klaar · ● afgewerkt) met kleurcode van rood naar groen; geschrapt is grijs. Het percentage blijft erbij staan. De kleuren zijn een voorstel **[VOORSTEL]**.
- **Intern beschikbaar document:** een actie kan gekoppeld worden aan een of meer documenten uit de bibliotheek. Wie het document niet mag zien, ziet enkel dat er een document gekoppeld is.
- **Codexboek** (I–X of "andere") naast het domein, met filter in de actielijst.
- **Bedrijfsprofiel › Kenmerken voor GPP en JAP:** aantal werknemers, categorie van de onderneming (A–D) en opleidingsniveau van de interne preventieadviseur. KIS berekent de categorie niet **[TE VALIDEREN]**.
- **Later (interne audit):** checklijst met eisen per Codexboek, OK/NOK/NVT met vaststelling, en per NOK een actie met vaste herkomst (zelfde mechanisme als logboek → actie).

### Mijn taken **[BESLIST]**
- Wie verantwoordelijke is (via de koppeling persoon ↔ gebruiker), ziet de actie in Mijn taken en mag status, voortgang en een notitie bijwerken. Andere velden niet.
- Een persoon zonder gebruikersaccount kan verantwoordelijke zijn, maar ziet uiteraard geen taken.

### GPP en JAP
- **Een GPP loopt altijd 5 jaar** (beginjaar tot en met beginjaar + 4). **[BESLIST 15/12]** JAP: één per jaar, optioneel gekoppeld aan het GPP dat dat jaar omvat. **[BESLIST]**
- **Rollend GPP [BESLIST 15/12]:** elk jaar actualiseer je het GPP. "Actualiseren" maakt een nieuw GPP dat een jaar later begint en opnieuw 5 jaar vooruitkijkt (bv. 2026–2030 → 2027–2031), met dezelfde titel en inleiding. Het vorige GPP blijft bewaard met zijn vaststellingen, staat als "Vervangen (geactualiseerd)" en krijgt geen nieuwe acties meer. Een GPP kan maar één keer geactualiseerd worden; losse GPP's mogen elkaar niet overlappen.
- **Overname [BESLIST 15/12]:** in een geactualiseerd GPP en in een nieuw JAP toont KIS de acties uit het vorige plan die nog niet uitgevoerd zijn (open of in uitvoering). Alles staat aangevinkt; je vinkt uit wat je niet wil overnemen. Het blijft dezelfde actie met haar oorspronkelijke deadline; in het vorige plan blijft ze ook staan, als spoor van wat toen niet afgewerkt werd. Het vorige plan van een JAP is het meest recente JAP van een vroeger jaar. Overnemen kan ook later nog, zolang het plan niet zelf vervangen is.
- **Achterstallig [BESLIST 15/12]:** een lopende actie waarvan de oorspronkelijke (of huidige) deadline verstreken is, krijgt overal het label "Achterstallig", ook in het vernieuwde plan en als de deadline intussen verschoven is. Een klik op het i-tekentje toont de oorspronkelijke deadline (op papier staat ze erbij). Filter in de actielijst: "Achterstallig".
- Een plan dat nog niet vastgesteld is, of gewijzigd werd na de laatste vaststelling, staat altijd duidelijk als **"Concept – niet bevestigd"** of **"Gewijzigd na vaststelling – niet bevestigd"**. **[BESLIST]**
- Vaststellen: datum (niet in de toekomst) en een vrije vermelding (bv. "na advies comité PBW van 12/01"). De databank bewaart een vaste momentopname; elke vaststelling krijgt een volgend versienummer en is achteraf niet te wijzigen. Welk advies of welke goedkeuring nodig is, beslist de preventieadviseur. **[TE VALIDEREN]**
- Voortgang en status tellen niet als wijziging van het plan (opvolging maakt het plan dus niet opnieuw "concept"). Inhoud, verantwoordelijke, deadline en opname/verwijdering wel.

### Logboek → actie **[BESLIST]**
- Vanuit een logboekitem: een nieuwe actie maken of koppelen aan een bestaande actie. Er komt een koppeling plus een vaste herkomstvermelding (wat er op dat moment gemeld werd). Die vermelding blijft, ook als het logboekitem later wijzigt.
- Bijlagen van een niet-vertrouwelijk item gaan mee naar de actie. Bij een vertrouwelijk item ziet wie geen vertrouwelijke items mag lezen enkel dat er een vertrouwelijke bron is.
- Koppelen haalt een gearchiveerd logboekitem automatisch terug uit het archief (bestaande regel uit stap 4).

### Evaluatie en vervolg **[BESLIST, vraag 7]**
- Bij een uitgevoerde actie: een veld **Evaluatie** (vrije tekst, max. 2000 tekens) en het vinkje **"Er is een vervolg nodig"**.
- Vervolg kan op twee manieren: de actie opnemen in een later JAP of GPP, of een **vervolgactie** maken (een nieuwe actie, gekoppeld aan de oorspronkelijke, eventueel meteen in een plan).
- **Uitgevoerd zonder vervolg = "Doeltreffend (afgeleid)".** Dat is een afleiding door KIS, geen uitdrukkelijk oordeel van iemand; het scherm zegt dat er ook. Zo kan het later meegenomen worden in de directiebeoordeling (nog uit te werken, Rob geeft nog info).

### Domeinen **[VOORSTEL, TE VALIDEREN]**
- Basislijst per bedrijf: veiligheid, gezondheid, psychosociale aspecten, ergonomie, arbeidshygiëne, verfraaiing werkplaatsen, milieu (voor zover invloed op welzijn), brand en noodsituaties, andere. Gebaseerd op de welzijnsdomeinen; de exacte lijst is na te kijken. Admin kan hernoemen, toevoegen en (de)activeren.

### Rechten
- Nieuwe module **Acties, GPP en JAP** (basismodule **[BESLIST]**): zien = acties en plannen bekijken, bewerken = alles beheren en vaststellen. Domeinen: enkel admin.
- Mijn taken: altijd voor iedereen (basisrecht), enkel voor eigen acties.

## 4. Techniek

- Migraties **0020** (tabellen), **0021** (regels, triggers, rijbeveiliging, rechten), **0022** (evaluatie en vervolg) en **0023** (rollend GPP: kolom `vorig_gpp_id`, GPP = 5 jaar, geen nieuwe acties in een vervangen GPP) en **0024** (verantwoordelijke van vier soorten met CHECK "hoogstens één", gepland jaar, Codexboek, kenmerken op `bedrijf`, historiek en momentopname uitgebreid).
- Tabellen: `actie_domein`, `actie`, `actie_gebeurtenis` (historiek, enkel via triggers), `actie_bron` (herkomst), `plan`, `planopname`, `plan_vaststelling` (momentopname jsonb).
- Code: `src/kern/acties.ts`, `plannen.ts`, `actie-domeinen.ts`, regels zonder databank in `actie-regels.ts`. Pagina's onder `src/app/gpp-jap/` en `src/app/taken/`.
- Tests: `tests/acties.test.ts` (31 tests), totaal **157 tests groen**. Typecontrole, lint en productiebuild in orde.

## 5. Hoe uitproberen (lokaal)

1. Acties, GPP en JAP › GPP en JAP: maak een GPP (bv. 2026–2030) en een JAP 2026.
2. Snelle invoer op het beginscherm: meld iets. Open het logboekitem › "Naar een actie" › nieuwe actie, met een verantwoordelijke die een gebruikersaccount heeft en in het JAP.
3. Meld aan als die gebruiker: de actie staat in Mijn taken. Zet ze op Uitgevoerd met een notitie.
4. Terug als admin: de actie staat overal op Uitgevoerd/100 %, met "Doeltreffend (afgeleid)". Vul eventueel een evaluatie in of maak een vervolgactie.
5. Open het JAP: status "Concept – niet bevestigd". Stel het vast; bekijk Versie 1.
6. Open het GPP › "Actualiseren naar GPP 2027–2031". In het nieuwe GPP staan de niet-uitgevoerde acties klaar om over te nemen; vink er eentje uit en neem de rest over. Klik bij een achterstallige actie op het i-tekentje.
7. Maak een JAP voor volgend jaar en neem de lopende acties van dit jaar over.
8. Maak acties met prioriteit hoog, middel en laag zonder gepland jaar en kijk naar de kolom "Deadline of jaar". Maak een JAP voor een later jaar: het voorstel toont de acties van dat jaar en de achterstallige.
9. Kies als verantwoordelijke "Werkgever" of een afdeling; koppel een document uit de bibliotheek; vul Bedrijfsprofiel › Kenmerken in.

Klikproef in de cloud gedaan met testgegevens (stappen 1-6, ook "Geen toegang" voor een gebruiker zonder recht op de module).

## 6. Nog niet / later

- Directiebeoordeling (Rob geeft nog info).
- Agenda en meldingen bij verstreken deadlines (stap 9).
- Export/afdruk van GPP en JAP volgens centrale sjablonen (stap 12 en 14); nu enkel afdrukvriendelijk scherm.
- Koppeling van acties aan risicoanalyses, inspecties, ongevallen: volgt met die modules (via dezelfde koppelingen).

## 7. Te valideren door de preventieadviseur

- Welke adviesprocedure (comité PBW, werknemers) voor GPP en JAP nodig is. (Duur van het GPP: beslist, 5 jaar, jaarlijks geactualiseerd.)
- Domeinenlijst.
- Of "doeltreffend (afgeleid)" volstaat als basis voor de directiebeoordeling.
- Verdeelsleutel prioriteit → jaar (+0/+2/+4), categorie onderneming en opleidingsniveaus IPA (Codex boek II).
