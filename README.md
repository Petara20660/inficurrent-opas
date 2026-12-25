# InfiCurrent-opas

Suomenkielinen pitkäikäisyys- ja hyvinvointisivusto. Projekti sisältää staattisen käyttöliittymän sekä Node-palvelimen, joka välittää tekoälyruokalistapyynnöt Mistral API:lle. Selain ei koskaan vastaanota tai lähetä Mistral API -avainta.

## Ominaisuudet

- Biologisen iän suuntaa-antava laskuri ja makrolaskuri.
- Palvelinpohjainen 7 päivän tekoälyruokalista ja erillinen, selkeästi merkitty yleinen esimerkkilista.
- Muokattava tavoitekalenteri, jonka Pro-lukitus on avoimesti demo eikä maksullinen tilaus.
- Klikattavat siniset termit, joiden selitykset avautuvat saavutettavaan dialogiin. Sana ja selitys säilyvät samoina kaikissa esiintymissä.
- Ulkoisen tekstin turvallinen renderöinti, syötteiden validointi ja palvelimen pyyntörajoitus.

## Käynnistys

Vaatii Node.js 18 tai uudemman. Projektilla ei ole ulkoisia pakettiriippuvuuksia.

```bash
npm start
```

Avaa sen jälkeen `http://127.0.0.1:3000`. Palvelin kuuntelee oletuksena vain loopback-osoitetta `127.0.0.1`.

Tekoälyruokalistaa varten aseta palvelimen ympäristöön `MISTRAL_API_KEY`. Voit vaihtaa mallin `MISTRAL_MODEL`-muuttujalla; oletus on `mistral-large-latest`. Älä tallenna avainta lähdekoodiin tai Gitiin.

Ilman API-avainta muut sivuston toiminnot ja yleinen esimerkkilista toimivat. Tekoälypainike näyttää tällöin selkeän virhetilan.

## Testaus

```bash
npm run check
npm test
```

Testit käyttävät Noden sisäänrakennettua testirunneria. Ne kattavat laskennan, validoinnin, rate limitin, selainpuolen API-avaimen poissaolon, turvallisen renderöinnin, Pro-demon sekä termien ja sanaston vastaavuuden.

## Rakenne

- `index.html` — sivun rakenne, tyylit, termipainikkeet ja JSON-muotoinen sanasto.
- `app.js` — selainlogiikka ja jaetut validointi- sekä laskentafunktiot.
- `server.mjs` — staattisten tiedostojen tarjoilu ja `/api/meal-plan`-proxy.
- `tests/site.test.mjs` — automaattiset testit.

## Termin lisääminen

1. Lisää `index.html`:n `termGlossary`-JSON-objektiin uusi avain sekä `term`- ja `definition`-kentät.
2. Merkitse sana sivulla painikkeella, jonka luokat ja attribuutti ovat `class="term" data-term="avain"`.
3. Aja `npm test`. Testi varmistaa, että jokaisella sinisellä termillä on selitys ja jokainen sanaston termi on käytössä.

## Julkaisu

Staattisella hostingilla `index.html` ja `app.js` toimivat, mutta `/api/meal-plan` vaatii Node-palvelimen. Staattisessa julkaisussa tekoälypyyntö näyttää virheen ja erillinen esimerkkilista jää käytettäväksi.

Älä altista kehityspalvelinta suoraan internetiin. Tuotantokäytössä käytä HTTPS:ää, hallittua reverse proxyä, käyttäjäkohtaista käyttöoikeuden tarkistusta ja palveluntarjoajan pyyntörajoja. Palvelimen nykyinen rajoitus on 5 API-pyyntöä minuutissa IP-osoitetta kohden, 16 kt:n runkoraja ja 20 sekunnin upstream-aikakatkaisu.
