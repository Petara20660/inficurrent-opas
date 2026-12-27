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

Asenna ylävalikon kielivalitsimen vieressä olevalla latauskuvakkeella. Painike avaa selaimen native-asennusikkunan, kun se on saatavilla; muulloin se avaa sivun oman asennusdialogin, jossa on laitekohtaiset ohjeet ja **Sulje**-painike. Android-laitteella voit vaihtoehtoisesti käyttää selaimen **Asenna sovellus** -valintaa. iPhonella ja iPadilla valitse Safarin jakovalikosta **Lisää kotinäytölle**. Firefoxin työpöytäversio ei tue PWA-asennusta; sen dialogi ohjaa käyttämään Chromea tai Edgeä ja tarjoaa suoran PDF-latauslinkin. Kuvake piilotetaan, kun sovellus on jo asennettu standalone-tilassa. PWA ja PDF-lataus toimivat HTTPS-osoitteessa, eivät suoraan paikallisena `file://`-tiedostona.

Päivitä ikonit tarvittaessa:

```bash
python3 scripts/generate_pwa_icons.py
```

Kun julkaistuja tiedostoja muutetaan, kasvata `sw.js`-tiedoston `CACHE_NAME`-versionumeroa, jotta vanha välimuisti poistuu aktivoinnissa.
