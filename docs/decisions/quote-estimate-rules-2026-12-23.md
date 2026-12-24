# Offertestimat vid årsskiftet 2026–2027

**Beslutat av Rasmus, produktägare, den 23 december 2026.** Beslutet gäller
Kopplas offertestimat från den 1 januari 2027 och bekräftar de tre föreslagna
beräkningsreglerna. Tidigare sparade offertversioner behåller sina frysta
belopp, datum, personfördelningar och regelversioner.

## 1. Avrundning sker i tre steg

1. Avrunda varje rads nettobelopp till hela ören. Vid exakt ett halvt öre
   avrundas beloppet från noll.
2. Summera de avrundade radnettona per momskategori på offerten. Avrunda
   momsen en gång per kombination av momstyp och momssats.
3. Beräkna ROT och grön teknik var för sig. Stryk örena en gång på det
   sammanlagda avdraget för respektive typ på offerten. Behåll fördelningen
   av grön teknik på solceller, lagring och laddning enligt största rest.
   Vid lika rest gäller den ordningen.

Exempel med två delar av samma gröna avdrag på 100,60 kr vardera ger
201,20 kr före trunkering och 201 kr att fördela. Beräkningsenheten är
offerten. Den bekräftade modellen har ingen separat avrundning per
installation. Samma kostnadsunderlag får bara användas för ett av avdragen.

## 2. Kundens underlag och fördelning mellan personer

Kunden ansvarar för uppgifterna om varje persons kvarvarande utrymme.
Fördela avdraget i hela kronor i angiven personordning. Använd varje persons
utrymme upp till tillämpliga tak innan nästa person får återstoden. För ROT
begränsar även det gemensamma ROT/RUT-utrymmet avdraget. Grön teknik har
eget utrymme. Avvisa fördelningen om utrymmet inte räcker till hela avdraget.
Spara fördelningen på offertversionen.

**Beslutad reservregel för estimatet.** Om det gemensamma kvarvarande
ROT/RUT-utrymmet saknas används regelversionens kombinerade årstak som
gräns. Personens uppgivna ROT-utrymme och ROT-taket gäller fortfarande.
Ett uttryckligt nollbelopp ger noll utrymme. Antagandet om årstaket är
ingen verifiering av hur mycket kunden har kvar.

**Skillnad mot implementationen den 23 december.** Den vanliga inmatningen
kräver både ROT-utrymme och gemensamt utrymme när en person har ROT.
[Formuläret](../../src/features/calculations/form-parsing.ts),
[valideringen av skatteunderlaget](../../src/lib/money/tax-input.ts) och
[databasens kontroll](../../supabase/migrations/20260805120000_tax_answer_reconciliation.sql)
avvisar ett utelämnat gemensamt belopp i det moderna formatet.
[Beräkningen](../../src/lib/money/tax-answer.ts) har redan reservregeln för
kompatibla indata, exempelvis ett äldre ROT-underlag med ett enda angivet
utrymme. Att införa regeln för tomma fält i nya offerter återstår. Bevara
skillnaden mellan saknat, ogiltigt och uttryckligen noll i den ändringen.

## 3. Datum vid årsskiftet

- ROT använder ett planerat betalningsdatum för kunden. Faktiska
  ROT-betalningar på olika sidor av årsskiftet behöver bedömas separat
  per år. Ett offertestimat med ett datum kan inte representera båda.
- Grön teknik använder ett eget slutbetalningsdatum för installationen.
  Vid förskott i december och färdigställande och slutbetalning i januari
  används januari för estimatet.
- Offertens beräkningsdatum styr valet av momsprofil. En och samma
  offert kan därför använda olika års regelversioner för moms, ROT
  och grön teknik. Saknas en giltig regelversion för ett datum ska
  beräkningen stoppas.

## Spårbarhet och avgränsning

Beslutet gäller produktens estimat. Det fastställer inga nya skattesatser
eller beloppsgränser och omfattar varken faktisk ansökan, hantering av
delbetalningar eller driftsättning. Det dokumenterar produktägarens besked.
Tidigare [redovisningssvar från juli](../discovery/phase-b-accountant-answers-2026-07-26.md)
är ett separat underlag.

Se [arkitektur §12A](../../_bmad-output/planning-artifacts/architecture-phase-b.md),
[Story 10.6](../../_bmad-output/implementation-artifacts/spec-10-6-tax-answer-reconciliation.md),
[regelregistret och fördelningen](../../src/lib/money/tax-policy.ts) och
[regressionstesterna](../../tests/unit/lib/money/tax-answer-reconciliation.atdd.test.ts).
