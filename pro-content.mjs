import { EXPERIENCE_LEVELS, PROGRAM_GOALS } from "./pro-shared.mjs";

const PROGRAM_WEEKS = [
    { week: 1, title: "Perusteet", focus: "Opi liikkeet ja rakenna realistinen viikkorytmi.", minutes: [20, 30, 40], strength: 2, intervals: false, recovery: "Pidä yksi rauhallinen kävely- ja venyttelyhetki.", nutrition: "Säännöllinen ateriarytmi ja proteiinin lähde joka aterialla." },
    { week: 2, title: "Rutiini", focus: "Vakiinnuta harjoituspäivät ja seuraa jaksamista.", minutes: [25, 35, 45], strength: 2, intervals: false, recovery: "Priorisoi uni ja pidä yksi kokonaan kevyt päivä.", nutrition: "Lisää lautaselle värikkäitä kasviksia ja kuitua." },
    { week: 3, title: "Voima", focus: "Kasvata hallitusti voimaharjoittelun toistoja tai vastusta.", minutes: [25, 35, 45], strength: 3, intervals: false, recovery: "Vältä peräkkäisiä raskaita voimapäiviä.", nutrition: "Jaa proteiini tasaisesti päivän aterioille." },
    { week: 4, title: "Kestävyys", focus: "Pidennä rauhallisia kestävyysharjoituksia maltillisesti.", minutes: [30, 40, 50], strength: 2, intervals: false, recovery: "Tarkista, että palautuminen on edelleen riittävää.", nutrition: "Ajoita hiilihydraatit harjoittelun ja arjen tarpeen mukaan." },
    { week: 5, title: "Kuormitus", focus: "Yhdistä voima ja kestävyys hallitusti omalla tasollasi.", minutes: [35, 45, 55], strength: 3, intervals: true, recovery: "Pidä vähintään yksi täysi lepopäivä.", nutrition: "Huolehdi nesteestä ja monipuolisesta energiasta." },
    { week: 6, title: "Kevennys", focus: "Anna kehon palautua ja tarkista tekniikka.", minutes: [20, 25, 30], strength: 2, intervals: false, recovery: "Tee kevyttä liikkuvuutta ja priorisoi unta.", nutrition: "Pidä ruokavalio edelleen säännöllisenä ja monipuolisena." },
    { week: 7, title: "Suorituskyky", focus: "Kokeile aiempaa hieman reippaampaa tempoa vain oman tuntemuksen mukaan.", minutes: [30, 40, 50], strength: 3, intervals: true, recovery: "Lopeta harjoitus, jos tunnet kipua tai poikkeavaa huonoa oloa.", nutrition: "Suunnittele ateriat etukäteen kiireisiä päiviä varten." },
    { week: 8, title: "Yhteenveto", focus: "Arvioi mikä toimi ja valitse seuraava realistinen tavoite.", minutes: [25, 35, 45], strength: 2, intervals: false, recovery: "Pidä palauttava viikko ja juhlista opittuja rutiineja.", nutrition: "Kirjaa ylös 2–3 ruokarutiinia, jotka haluat säilyttää." }
];

export const MONTHLY_THEMES = [
    { title: "Uuden alun rutiinit", description: "Rakenna pieni ja pysyvä aamurutiini.", action: "Valitse yksi kahden minuutin tapa tälle viikolle." },
    { title: "Voimaa arkeen", description: "Keskity hallittuun tekniikkaan ja säännöllisyyteen.", action: "Kirjaa ylös jokainen voimaharjoitus." },
    { title: "Kevään askelmat", description: "Lisää päivään luonnollista kävelyä.", action: "Tee yksi ylimääräinen 10 minuutin kävely." },
    { title: "Kasvisten kirjo", description: "Kokeile viikon aikana uutta värikästä kasvista.", action: "Lisää uusi kasvis yhteen ateriaan." },
    { title: "Palautumisen kuukausi", description: "Tarkista unen ja lepopäivien toteutuminen.", action: "Suunnittele yksi ruuduton iltarutiini." },
    { title: "Kestävyys ulkona", description: "Nauti rauhallisesta peruskestävyydestä ulkona.", action: "Tee puhetestillä sopiva Zone 2 -lenkki." },
    { title: "Heinäkuun keveys", description: "Suosi helppoja ja ravitsevia aterioita.", action: "Valmista yksi suuri salaatti jaettavaksi." },
    { title: "Elokuun energia", description: "Palauta säännöllinen viikkorytmi vähitellen.", action: "Merkitse harjoitukset kalenteriin etukäteen." },
    { title: "Syksyn voimavarat", description: "Vahvista lihaskuntoa ja arjen jaksamista.", action: "Tee koko kehon hallittu voimaharjoitus." },
    { title: "Lokakuun palautuminen", description: "Kuuntele kuormituksen ja levon tasapainoa.", action: "Pidä yksi ylimääräinen lepopäivä tarpeen mukaan." },
    { title: "Marraskuun rutiinit", description: "Pidä kiinni pienistä tavoista pimeänä kautena.", action: "Suunnittele viikon ateriat etukäteen." },
    { title: "Joulukuun yhteenveto", description: "Arvioi opittua ilman täydellisyyden vaatimusta.", action: "Valitse kolme tapaa, jotka jatkuvat ensi vuonna." }
];


export function buildProgramWeek(weekNumber, level = "aloittelija", goal = "kunto") {
    const template = PROGRAM_WEEKS[weekNumber - 1];
    if (!template || !EXPERIENCE_LEVELS.includes(level) || !PROGRAM_GOALS.includes(goal)) throw new Error("Ohjelman valinnat ovat virheellisiä.");

    const levelIndex = EXPERIENCE_LEVELS.indexOf(level);
    let strength = template.strength;
    let minutes = template.minutes[levelIndex];
    let intervals = template.intervals && level === "kokenut";
    if (goal === "voima") {
        strength = Math.min(3, strength + 1);
        minutes = Math.max(15, minutes - 5);
        intervals = false;
    }
    if (goal === "palautuminen") {
        strength = Math.min(strength, 2);
        intervals = false;
    }

    const effort = ["2 sarjaa ja rauhallinen tekniikka", "3 sarjaa hallittua tekniikkaa", "3–4 sarjaa omaa tekniikkaa"][levelIndex];
    const tasks = [
        { day: "Maanantai", time: "17:00", cat: "Liikunta", text: `Koko kehon voima: ${effort}.` },
        { day: "Tiistai", time: "17:30", cat: "Liikunta", text: `Rauhallinen Zone 2 -harjoitus ${minutes} min.` },
        { day: "Keskiviikko", time: "20:00", cat: "Palautuminen", text: template.recovery },
        { day: "Torstai", time: "17:00", cat: "Liikunta", text: `Voimaharjoitus: ${effort}.` }
    ];
    if (strength >= 3) tasks.push({ day: "Perjantai", time: "17:00", cat: "Liikunta", text: `Kolmas voimaharjoitus: ${effort}.` });
    tasks.push({ day: "Lauantai", time: "10:00", cat: "Liikunta", text: intervals ? "Kevyet intervallit vain kokeneelle ja hyvällä palautumisella; vaihtoehtona rauhallinen lenkki." : `Vapaavalintainen rauhallinen liikunta ${minutes} min.` });
    tasks.push({ day: "Sunnuntai", time: "18:00", cat: "Palautuminen", text: "Viikon tuntemusten ja edistymisen kirjaaminen." });

    return { ...template, strength, minutes, intervals, tasks, nutrition: template.nutrition };
}


export function getMonthlyTheme(date = new Date()) {
    return MONTHLY_THEMES[date.getMonth()];
}
