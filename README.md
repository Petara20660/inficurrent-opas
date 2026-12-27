# InfiCurrent-opas

InfiCurrent-sivuston kehitys.

## Suomenkielinen PDF-opas

`deliverables/inficurrent-opas-fi.pdf` on noin 30-sivuinen tulostettava opas, joka sisältää sivuston suomenkielisen sisällön, esimerkkiruokaviikon, ostoslistan, tavoitekalenterin ja tutkimuslähteet.

Päivitä PDF sivuston sisältömuutosten jälkeen:

```bash
python3 scripts/generate_fi_pdf.py
```

Generaattori käyttää Pythonin vakiokirjastoa ja projektin olemassa olevaa Node.js:ää sekä `meal-plan.js`-tiedostoa. Erillisiä paketteja ei tarvita.
