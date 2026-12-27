# InfiCurrent-opas

InfiCurrent-sivuston kehitys.

## Suomenkielinen PDF-opas

`deliverables/inficurrent-opas-fi.pdf` on noin 30-sivuinen tulostettava opas, joka sisältää sivuston suomenkielisen sisällön, esimerkkiruokaviikon, ostoslistan, tavoitekalenterin ja tutkimuslähteet.

Päivitä PDF sivuston sisältömuutosten jälkeen:

```bash
python3 scripts/generate_fi_pdf.py
```

Generaattori käyttää Pythonin vakiokirjastoa ja projektin olemassa olevaa Node.js:ää sekä `meal-plan.js`-tiedostoa. Erillisiä paketteja ei tarvita.

## PWA ja offline-käyttö

Sivusto on asennettava PWA-sovellus. `manifest.webmanifest` määrittää nimen, värit, ikonit ja pikavalinnat. `sw.js` tallentaa välimuistiin sivuston paikalliset tiedostot ja PDF-oppaan. Ensimmäisen verkkovierailun jälkeen kielet, laskurit, ruokalista, ostoslista ja tavoitekalenteri toimivat myös offline-tilassa. Ulkoiset tutkimus- ja Wikipedia-linkit vaativat verkkoyhteyden.

Asenna Android-laitteella selaimen **Asenna sovellus** -valinnalla. iPhonella ja iPadilla valitse Safarin jakovalikosta **Lisää kotinäytölle**. PWA ja PDF-lataus toimivat HTTPS-osoitteessa, eivät suoraan paikallisena `file://`-tiedostona.

Päivitä ikonit tarvittaessa:

```bash
python3 scripts/generate_pwa_icons.py
```

Kun julkaistuja tiedostoja muutetaan, kasvata `sw.js`-tiedoston `CACHE_NAME`-versionumeroa, jotta vanha välimuisti poistuu aktivoinnissa.
