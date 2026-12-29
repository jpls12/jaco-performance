# Deze week (dashboard)

Het extra paneel op Vandaag toont maandag–zondag de planning tegenover gesynchroniseerde activiteiten t/m vandaag. Het gebruikt uitsluitend de bestaande lokale plannings- en Intervals.icu-status, zonder nieuwe API, opslag, coachbesluit of export. Het bestaande resultaatenscherm blijft de plek voor details en splits.

- Afstand per sport (zwemmen in meters), geplande en gemeten minuten, dagbalken.
- Aanvullende kracht en mobiliteit in de planning; alleen gesynchroniseerde activiteiten tellen in de uitvoering om lokale/horlogeregistraties niet dubbel op te tellen.
- HRV, rusthartslag en slaap op basis van aanwezige meetdagen. Ontbrekende waarden blijven onbekend. Weekgegevens tonen de laatste activiteitensync; oudere/onvolledige sync wordt expliciet vermeld.
- De analyseknop opent de bestaande activiteitselectie.

## Validatie

`node --test tests/*.test.cjs` — 169 slagen (inclusief vijf nieuwe tests).
`NODE_PATH=/path/to/jsdom/node_modules node tests/ui/week-dashboard.smoke.cjs` — nieuw volledige DOM-smoke met fictieve gegevens, offline toestand, analyseknop en ongewijzigde planner.

De bestaande rolling-coach-smoke slaagt. De interface- en calibration-smoke geven in dezelfde jsdom-omgeving reeds op de ongewijzigde basiscommit dezelfde fouten; die vallen buiten deze wijziging.

Er zijn geen persoonlijke meetgegevens of geheimen opgenomen en er is geen live COROS/Intervals.icu-account getest. Controleer na livegang één recente run op datum, sport, afstand en beweegtijd in COROS → Intervals.icu → Jaco Performance.
