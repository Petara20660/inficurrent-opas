# InfiCurrent-opas

Suomenkielinen hyvinvointisivusto ja Pro-beta. Projekti sisältää staattisen käyttöliittymän, Node-palvelimen, SQLite-tietokannan, käyttäjätilit, pilvisynkronoinnin ja Paddle Billing -integraation. Selain ei käsittele Mistral- tai Paddle-salaisuuksia.

## Nykyinen tila

Toteutus on **beta-valmis koodi, ei vielä aktivoitu oikea maksullinen palvelu**. Paddle toimii oletuksena sandbox-tilassa. Oikea 19 €/kk myynti edellyttää ulkoiset käyttöönottovaiheet tämän tiedoston lopussa.

### Vapaa sisältö

- Biologisen iän suuntaa-antava laskuri ja makrolaskuri.
- Palvelinpohjainen perusruokalista ja erillinen yleinen esimerkkilista.
- Maanantain tavoitekalenteri paikallisella tallennuksella.
- Klikattavat siniset termit ja yhteinen selitysdialogi.

### Pro-beta

- Käyttäjätili, kirjautuminen ja palvelinpuolen Pro-käyttöoikeus.
- Paddle-checkout, tilauksen hallintaportaali ja allekirjoitetut webhookit.
- Kalenterin, ohjelman ja ravintotoiveiden pilvisynkronointi sekä JSON-vienti ja pilvitietojen poisto.
- Kahdeksan viikon ohjelma kolmella kokemustasolla ja kolmella tavoitteella. Sisältö haetaan Pro-oikeuden vaativalta `/api/pro/bootstrap`-päätepisteeltä, ja viikon tehtävät voi viedä kalenteriin.
- Allergeenit ja muut ruokatoiveet AI-ruokalistan promptissa. Käyttäjän on aina tarkistettava ainesosat itse.
- Viikkona toistuvat rutiinit, joiden suoritukset nollautuvat ISO-viikon vaihtuessa maanantaina, sekä selaimen ilmoitukset **vain sivun ollessa auki**.
- Kuukausittain vaihtuva teema ja tulostettava / PDF:ksi tallennettava raportti.

Sähköposti- ja taustapush-muistutuksia ei ole vielä kytketty ulkoiseen palveluun. Laboratoriotuloksia, wearable-dataa tai tekoälyn terveysdiagnooseja ei kerätä.

## Käynnistys

Vaatii **Node.js 22.5 tai uudemman**, koska tietokanta käyttää Noden `node:sqlite`-moduulia. Ulkoisia pakettiriippuvuuksia ei ole. Node voi tulostaa SQLite-moduulin kokeellisuudesta varoituksen.

```bash
npm start
```

Avaa `http://127.0.0.1:3000`. Palvelin kuuntelee oletuksena vain loopback-osoitetta. Tietokanta luodaan oletuksena hakemistoon `data/`, jota Git ei seuraa.

`.env.example` listaa ympäristömuuttujat. Palvelin ei lataa `.env`-tiedostoa automaattisesti; käytä hosting-ympäristön muuttujia tai Node 22:n env-tiedostotukea:

```bash
node --env-file=.env server.mjs
```

## Ympäristömuuttujat

| Muuttuja | Tarkoitus |
| --- | --- |
| `DATABASE_PATH` | SQLite-tiedoston polku. Oletus `data/inficurrent.db`. |
| `NODE_ENV=production` | Ottaa Secure-evästeet käyttöön. |
| `COOKIE_SECURE=true` | Secure-evästeet myös muussa HTTPS-ympäristössä. |
| `MISTRAL_API_KEY` | Valinnainen AI-ruokalistan palvelinavain. |
| `MISTRAL_MODEL` | AI-malli, oletus `mistral-large-latest`. |
| `PADDLE_ENV` | `sandbox` tai `production`. Oletus `sandbox`. |
| `PADDLE_API_KEY` | Paddle API -avain vain palvelimella. |
| `PADDLE_PRICE_ID` | Toistuvan EUR-hinnan `pri_...`-tunniste. |
| `PADDLE_WEBHOOK_SECRET` | Webhook-päätepisteen allekirjoitussalaisuus. |
| `PRO_PRICE_LABEL` | Käyttöliittymässä näkyvä hinta. Sen on vastattava Paddle-hintaa. |

Betaan voi asettaa esimerkiksi `PRO_PRICE_LABEL=9 €/kk` ja betan oma sandbox-hintatunnisteen. Tuotantoon vaihdetaan sekä oikea hinta että `PRO_PRICE_LABEL=19 €/kk`. Pelkkä tekstin muuttaminen ei muuta veloitusta.

## Paddle-käyttöönotto

1. Luo Paddle-tili ja sandbox-tuote, jonka toistuva EUR-hinta on betan hinta. Kopioi hinnan `pri_...`-tunniste.
2. Määritä Padlen vaatima default payment link ja hyväksytty domain. Checkout luodaan palvelimen `POST /transactions`-kutsulla, ja selain ohjataan palautettuun `checkout.url`-osoitteeseen.
3. Luo notification destination -päätepisteeksi `https://SINUN-DOMAIN/api/webhooks/paddle`.
4. Tilaa vähintään tapahtumat `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.canceled`, `subscription.past_due`, `subscription.paused` ja `subscription.resumed`.
5. Aseta API-avain, hintatunniste ja notification destinationin salaisuus palvelimen ympäristöön. Älä committaa niitä.
6. Testaa sandbox-checkout, onnistunut tilaus, peruutus, epäonnistunut maksu ja webhookin uudelleenlähetys. Pro aktivoituu vasta hyväksytyn webhookin jälkeen, ei pelkän checkout-ohjauksen perusteella.

Rajapintojen viralliset ohjeet:

- [Paddle: create transaction](https://developer.paddle.com/api-reference/transactions/create-transaction/)
- [Paddle: verify webhook signatures](https://developer.paddle.com/webhooks/about/signature-verification/)
- [Paddle: get subscription and management URLs](https://developer.paddle.com/api-reference/subscriptions/get-subscription/)

## Tietoturva

- Salasanat: scrypt-tiivisteet, ei selväkielisiä salasanoja.
- Istunnot: satunnainen tunniste selaimelle, vain SHA-256-tiiviste tietokannassa.
- Evästeet: HttpOnly, SameSite=Strict ja tuotannossa Secure.
- Muuttavat API-kutsut: double-submit CSRF-tunniste.
- Paddle-webhookit: raaka runko, `ts:rawBody`-HMAC-SHA256, aikaleiman toleranssi, usean `h1`-allekirjoituksen tuki, tapahtumien deduplikointi ja vanhojen tapahtumien ylikirjoituksen esto.
- Pro-oikeus: vain palvelimen tietokannassa oleva `active`- tai `trialing`-tilaus ja voimassa oleva kausi. Selain ei voi myöntää sitä itselleen. Myös ohjelman ja kuukausiteeman API vaatii saman oikeuden.
- Rate limitit AI-:lle, kirjautumiselle, rekisteröitymiselle, synkronoinnille ja webhokeille.
- Käyttäjäkohtainen tietokantaeristys ja validoidut synkrointipaketit.

Tietokantahakemiston oikeudet rajataan arvoon 700 ja SQLite-tiedoston arvoon 600. SQLite on yhden palvelinprosessin beta-ratkaisu. Tuotannossa käytä pysyvää ja salattua levyä, varmuuskopioita, valvontaa ja tarvittaessa hallittua PostgreSQL-palvelua. Tee tietoturva- ja tietosuojakatselmus ennen terveystietojen laajempaa keräämistä.

## Testaus

```bash
npm run check
npm test
```

Testejä on 37. Ne kattavat laskennan, XSS-suojauksen, sanaston, kehonhuolto-osion aikataulun ja harjoitusohjeet, salasanat, istunnot, CSRF:n, käyttäjäeristyksen, Pro-oikeuden, synkronoinnin ja sen poiston, Paddle-checkoutin, portaalin, webhookien allekirjoituksen ja järjestyksen sekä 8 viikon ohjelman. HTTP-testit ajavat oikeaa palvelinta loopback-osoitteessa. Paddle ja Mistral on mockattu; testeissä ei tehdä oikeita maksuja tai API-kutsuja.

## Rakenne

- `index.html` — sivusto, Pro-osio, tilidialogi ja termit.
- `app.js` — peruslaskurit, AI-ruokalista, kalenteri ja glossaari.
- `pro.js` — tilit, tilaus, pilvisynkronointi, ohjelma, muistutukset ja raportti.
- `api.js` — yhteinen API- ja CSRF-avustaja.
- `pro-shared.mjs` — jaetut tietomallit ja validoinnit.
- `pro-content.mjs` — palvelinpuolen ohjelma- ja kuukausisisältö; ei staattisena tiedostona.
- `server.mjs` — HTTP-reitit, AI-proxy ja sovelluksen koonti.
- `db.mjs` — SQLite-skeema ja tietokantatoiminnot.
- `auth.mjs` — salasanat, istunnot, evästeet ja CSRF-apurit.
- `paddle.mjs` — Paddle API -asiakas ja allekirjoituksen varmistus.
- `billing.mjs` — webhook-tapahtumien käsittely.
- `tests/` — yksikkö- ja HTTP-integraatiotestit.

## Ennen oikeaa myyntiä

Seuraavat vaiheet ovat vielä tekemättä eikä niitä voi suorittaa pelkällä koodilla:

- [ ] Paddle-tilin hyväksyntä, yritystiedot ja oikea toistuva EUR-hinta.
- [ ] Julkinen HTTPS-osoite ja Node-palvelin, jolla on pysyvä tietokantalevy.
- [ ] Tuotannon API-avain, hintatunniste ja webhook-salaisuus ympäristöön.
- [ ] Sandboxissa varmistettu tilaus, uusiminen, peruutus, maksuhäiriö ja palautus.
- [ ] Käyttöehdot, tietosuojaseloste, palautuskäytäntö, ALV-tiedot ja asiakastuen yhteystiedot.
- [ ] Sähköpostin varmistus, salasanan palautus ja tilin poistoprosessi.
- [ ] Varmuuskopiot, lokien valvonta, hälytykset ja tietoturvakatselmus.
- [ ] Ulkoinen sähköposti-/push-palvelu, jos muistutusten halutaan toimivan suljetulla sivulla.
- [ ] Suljettu beta 10–20 käyttäjälle ennen julkista 19 €/kk hintaa.

Jos repository on julkinen, myös palvelinpuolen tiedostot ovat luettavissa GitHubista. API estää normaalin käytön ilman tilausta, mutta julkinen lähdekoodi ei ole DRM:ää. Kaupallinen erikoissisältö kannattaa pitää yksityisessä repossa tai siirtää tietokantaan ja erilliseen sisällönhallintaan.

Staattinen GitHub Pages -hosting riittää vain vapaalle sisällölle. Tilit, pilvisynkronointi, AI-proxy ja Paddle vaativat Node-palvelimen.
