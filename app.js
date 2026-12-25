import { apiFetch } from "./api.js";
import { getWeekKey } from "./pro-shared.mjs";

export const DAYS_ORDER = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"];
export const TASK_CATEGORIES = ["Ravinto", "Liikunta", "Lisäravinteet", "Palautuminen"];

const GOALS = new Set(["longevity", "muscle", "metabolic"]);
const ACTIVITY_MULTIPLIERS = new Set([28, 32, 36]);

const DEFAULT_TASKS = [
    { id: 1, day: "Maanantai", time: "08:00", cat: "Lisäravinteet", text: "Aamuvalo 15 min + D3/K2 & Omega-3", done: false },
    { id: 2, day: "Maanantai", time: "12:00", cat: "Ravinto", text: "16h paaston katkaisu + 40g proteiinia", done: false },
    { id: 3, day: "Maanantai", time: "17:00", cat: "Liikunta", text: "Koko kehon voimaharjoitus (45 min)", done: false },
    { id: 4, day: "Maanantai", time: "21:30", cat: "Palautuminen", text: "Magnesiumbisglysinaatti + ruutuvapaa tunti", done: false },
    { id: 5, day: "Tiistai", time: "08:30", cat: "Ravinto", text: "Vihreä tee (EGCG) + paastoikkuna", done: false },
    { id: 6, day: "Tiistai", time: "17:30", cat: "Liikunta", text: "Zone 2 -peruskestävyys 50 min", done: false },
    { id: 7, day: "Keskiviikko", time: "08:00", cat: "Lisäravinteet", text: "Kreatiini 5g + mustikat (polyfenolit)", done: false },
    { id: 8, day: "Keskiviikko", time: "19:30", cat: "Palautuminen", text: "Sauna + kylmäaltistus 2 min", done: false },
    { id: 9, day: "Torstai", time: "17:00", cat: "Liikunta", text: "Voimaharjoittelu (ylävartalo & puristusvoima)", done: false },
    { id: 10, day: "Perjantai", time: "12:30", cat: "Ravinto", text: "Villilohi + parsakaalin idut (sulforafaani)", done: false },
    { id: 11, day: "Lauantai", time: "10:30", cat: "Liikunta", text: "VO2 Max 4x4 min intervallit", done: false },
    { id: 12, day: "Sunnuntai", time: "18:00", cat: "Palautuminen", text: "Viikon HRV- ja unidatan tarkastus", done: false }
];

const FALLBACK_MEAL_PLAN = {
    days: [
        { day: "Maanantai", meals: "12:00 Paaston katkaisu: Villilohi-parsakaalisalaatti + ekstra-neitsytoliiviöljy. 16:00 Mustikka-kollageenismoothie + saksanpähkinät. 19:30 Kanapata, kurkuma & kvinoa." },
        { day: "Tiistai", meals: "12:00 Kananmuna-avokadokulho & parsakaalin idut (sulforafaani). 16:00 Kreikkalainen jogurtti + pellavansiemenet. 19:30 Uunimakrilli, paahdettu kukkakaali & pinaatti." },
        { day: "Keskiviikko", meals: "12:00 Linssi-lehtikaalikeitto + hapanjuurileipä & oliiviöljy. 16:00 Vihreä tee (EGCG) + kourallinen manteleita. 19:30 Kalkkunanfilee, bataatti & ruusukaali." },
        { day: "Torstai", meals: "12:00 Savulohisalaatti, kaprikset & tummanvihreät kasvikset. 16:00 Chia-vanukas marjoilla. 19:30 Tofu-kasviswokki, inkivääri & musta riisi." },
        { day: "Perjantai", meals: "12:00 Munakas pinaatilla, herkkusienillä ja fetalla. 16:00 Proteiinipirtelö + kaakaojauhe (flavanolit). 19:30 Paistettu kuha, parsakaali & sitruuna-oliiviöljykastike." },
        { day: "Lauantai", meals: "11:00 Kaurapuuro, mustikat, heraproteiini & saksanpähkinät. 15:30 Tomaatti-linssisalaatti. 19:30 Riista- tai kasvispata juureksilla." },
        { day: "Sunnuntai", meals: "12:00 Välimeren tonnikala-papusalaatti. 16:00 Omena + maapähkinävoi. 19:30 Uunilohi, uunijuurekset & hapankaali (suolistomikrobisto)." }
    ],
    shoppingList: "Villilohi / kirjolohi (800g), kuha tai makrilli (400g), kananmunat (12 kpl), luomukana/kalkkuna (600g), tofu (300g), parsakaali (3 kpl), parsakaalin idut, lehtikaali, pinaatti, ruusukaali, avokado (4 kpl), suomalaiset mustikat (500g), ekstra-neitsytoliiviöljy, saksanpähkinät, mantelit, chia- ja pellavansiemenet, linssit, kvinoa, hapankaali, kurkuma & inkivääri."
};

let currentMacros = { calories: 2400, protein: 120, fats: 85, carbs: 289, goal: "longevity" };
let macrosValid = true;
let aiRequestActive = false;
let calendarTasks = [];
let isProUnlocked = false;
let termGlossary = {};

export function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

export function computeBioAge({ chrono, rhr, sleep, exercise, stress, toxin }) {
    let delta = 0;
    const tips = [];

    if (rhr <= 58) delta -= 2.2;
    else if (rhr <= 68) delta -= 0.5;
    else {
        delta += (rhr - 68) * 0.18;
        tips.push("Laske leposykettä lisäämällä 2–3 viikoittaista Zone 2 -peruskestävyysharjoitusta.");
    }

    if (sleep >= 7.5 && sleep <= 8.5) delta -= 1.5;
    else if (sleep < 7) {
        delta += (7 - sleep) * 1.4;
        tips.push("Pidennä yöunia vähintään 7,5 tuntiin; kokeile iltarutiinina magnesiumbisglysinaattia.");
    }

    if (exercise >= 4) delta -= 2.4;
    else if (exercise >= 2) delta -= 0.8;
    else {
        delta += 2.0;
        tips.push("Nosta viikoittainen liikuntamäärä vähintään 3–4 tuntiin (voima + kestävyys).");
    }

    if (stress <= 3) delta -= 1.0;
    else if (stress >= 7) {
        delta += (stress - 5) * 0.65;
        tips.push("Korkea stressi lyhentää telomeerejä – lisää päivään 10 min hengitysharjoitus tai luontokävely.");
    }

    if (toxin === "moderate") {
        delta += 1.2;
        tips.push("Alkoholin vähentäminen parantaa syvän unen laatua ja sykevälivaihtelua (HRV).");
    } else if (toxin === "high") {
        delta += 5.5;
        tips.push("Nikotiinin ja runsaan alkoholin lopettaminen on tehokkain yksittäinen teko solujen suojaamiseksi.");
    }

    if (tips.length === 0) {
        tips.push("Erinomainen taso! Jatka nykyistä rytmiä ja seuraa biomarkkereita (ApoB, HbA1c) vuosittain.");
    }

    const bioAge = Math.max(16, chrono + delta);
    return { bioAge, diff: bioAge - chrono, tips };
}

export function computeMacros(weight, multiplier, goal) {
    if (!Number.isFinite(weight) || weight < 40 || weight > 180) {
        throw new Error("Anna paino väliltä 40–180 kg.");
    }
    if (!ACTIVITY_MULTIPLIERS.has(multiplier)) {
        throw new Error("Valitse kelvollinen aktiivisuustaso.");
    }
    if (!GOALS.has(goal)) {
        throw new Error("Valitse kelvollinen päätavoite.");
    }

    let calories = Math.round(weight * multiplier);
    const protein = Math.round(weight * (goal === "muscle" ? 2.0 : 1.6));
    if (goal === "metabolic") calories = Math.round(calories * 0.9);

    const fats = Math.round((calories * 0.32) / 9);
    const carbs = Math.round((calories - (protein * 4) - (fats * 9)) / 4);
    if (carbs < 0) throw new Error("Annettuja arvoja ei voi yhdistää kelvolliseksi makrojakaumaksi.");

    return { calories, protein, fats, carbs, goal };
}

export function validateMealPlan(value) {
    if (!value || typeof value !== "object" || !Array.isArray(value.days) || value.days.length !== DAYS_ORDER.length) {
        throw new Error("Ruokalistan päivien rakenne on virheellinen.");
    }
    if (typeof value.shoppingList !== "string" || !value.shoppingList.trim() || value.shoppingList.length > 5000) {
        throw new Error("Ostoslistan rakenne on virheellinen.");
    }

    const days = value.days.map((item, index) => {
        if (!item || item.day !== DAYS_ORDER[index] || typeof item.meals !== "string" || !item.meals.trim() || item.meals.length > 5000) {
            throw new Error(`Ruokalistan päivä ${DAYS_ORDER[index]} on virheellinen.`);
        }
        return { day: item.day, meals: item.meals.trim() };
    });

    return { days, shoppingList: value.shoppingList.trim() };
}

export function validateCalendarTasks(value) {
    if (!Array.isArray(value)) throw new Error("Kalenteritiedot eivät ole luettelo.");

    return value.map(task => {
        if (!task || typeof task !== "object") throw new Error("Kalenteritehtävä on virheellinen.");
        const id = Number(task.id);
        if (!Number.isSafeInteger(id) || !DAYS_ORDER.includes(task.day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.time) || !TASK_CATEGORIES.includes(task.cat) || typeof task.text !== "string" || !task.text.trim() || task.text.length > 500 || typeof task.done !== "boolean") {
            throw new Error("Kalenteritehtävän kentät ovat virheellisiä.");
        }
        return { id, day: task.day, time: task.time, cat: task.cat, text: task.text.trim(), done: task.done };
    });
}

export function getFallbackMealPlan() {
    return {
        days: FALLBACK_MEAL_PLAN.days.map(day => ({ ...day })),
        shoppingList: FALLBACK_MEAL_PLAN.shoppingList
    };
}

function formatDecimal(value) {
    return value.toFixed(1).replace(".", ",");
}

function setStatus(id, message, tone = "") {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = message;
    if (tone) element.dataset.tone = tone;
    else delete element.dataset.tone;
}

function calcBioAge() {
    const chrono = Number(document.getElementById("chronoInput").value);
    const rhr = Number(document.getElementById("rhrInput").value);
    const sleep = Number(document.getElementById("sleepInput").value);
    const exercise = Number(document.getElementById("exerciseInput").value);
    const stress = Number(document.getElementById("stressInput").value);
    const toxin = document.getElementById("toxinInput").value;

    document.getElementById("chronoVal").textContent = `${chrono} v`;
    document.getElementById("rhrVal").textContent = `${rhr} bpm`;
    document.getElementById("sleepVal").textContent = `${formatDecimal(sleep)} h`;
    document.getElementById("exerciseVal").textContent = `${formatDecimal(exercise)} h`;
    document.getElementById("stressVal").textContent = `${stress} / 10`;

    const { bioAge, diff, tips } = computeBioAge({ chrono, rhr, sleep, exercise, stress, toxin });
    document.getElementById("outChrono").textContent = `${formatDecimal(chrono)} v`;
    document.getElementById("outBio").textContent = `${formatDecimal(bioAge)} v`;

    const badge = document.getElementById("bioDiffBadge");
    if (diff < 0) {
        badge.textContent = `${formatDecimal(Math.abs(diff))} vuotta kronologista ikääsi nuorempi`;
        badge.className = "badge badge-good";
    } else if (diff > 0) {
        badge.textContent = `+${formatDecimal(diff)} vuotta kronologista ikääsi korkeampi`;
        badge.className = "badge badge-warn";
    } else {
        badge.textContent = "Sama kuin kronologinen ikä";
        badge.className = "badge badge-good";
    }

    const list = document.getElementById("bioTips");
    list.replaceChildren();
    tips.slice(0, 3).forEach(tip => {
        const item = document.createElement("li");
        const bullet = document.createElement("span");
        bullet.className = "text-emerald";
        bullet.textContent = "•";
        item.append(bullet, document.createTextNode(` ${tip}`));
        list.append(item);
    });
}

function generatePlan() {
    const weight = Number(document.getElementById("weightInput").value);
    const multiplier = Number(document.getElementById("activityInput").value);
    const goal = document.getElementById("goalInput").value;
    const tableBody = document.getElementById("planTableBody");

    try {
        currentMacros = computeMacros(weight, multiplier, goal);
        macrosValid = true;
        setStatus("planStatus", "");

        const rows = [
            { area: "Energia (kalorit)", amount: `${currentMacros.calories} kcal`, detail: goal === "longevity" ? "Suositellaan 16:8 pätkäpaastoa solujen autofagian tukemiseksi" : "Tasainen jako 3–4 aterialle päivässä" },
            { area: "Proteiini", amount: `${currentMacros.protein} g`, detail: "Kala, kananmuna, palkokasvit, hera/kasviproteiini (väh. 30 g/ateria)" },
            { area: "Terveelliset rasvat", amount: `${currentMacros.fats} g`, detail: "Ekstra-neitsytoliiviöljy, avokado, saksanpähkinät, rasvainen kala" },
            { area: "Kuitupitoiset hiilihydraatit", amount: `${currentMacros.carbs} g`, detail: "Marjat, parsakaali, kaura, kvinoa (matala glykeeminen kuorma)" },
            { area: "Perusravintolisät", amount: "Yksilöllinen pino", detail: "D3 (50–100 µg) + K2, Omega-3 (2 g EPA/DHA), Kreatiini (5 g), Magnesium (300 mg)" }
        ];

        tableBody.replaceChildren();
        rows.forEach(row => {
            const tr = document.createElement("tr");
            [row.area, row.amount, row.detail].forEach((value, index) => {
                const td = document.createElement("td");
                td.textContent = value;
                if (index === 0) {
                    td.style.fontWeight = "700";
                    td.style.color = "var(--emerald)";
                } else if (index === 1) {
                    td.style.fontWeight = "700";
                    td.style.color = "#fff";
                } else {
                    td.style.color = "var(--muted)";
                }
                tr.append(td);
            });
            tableBody.append(tr);
        });
    } catch (error) {
        macrosValid = false;
        tableBody.replaceChildren();
        setStatus("planStatus", error.message, "error");
    }

    document.getElementById("aiGenerateBtn").disabled = !macrosValid || aiRequestActive;
}

function renderMealPlan(value) {
    const plan = validateMealPlan(value);
    const grid = document.getElementById("mealDaysGrid");
    grid.replaceChildren();

    plan.days.forEach(day => {
        const card = document.createElement("div");
        card.className = "meal-card";
        const title = document.createElement("div");
        title.style.fontWeight = "700";
        title.style.color = "var(--cyan)";
        title.style.marginBottom = "6px";
        title.textContent = day.day;
        const meals = document.createElement("p");
        meals.style.color = "#cbd5e1";
        meals.style.lineHeight = "1.5";
        meals.textContent = day.meals;
        card.append(title, meals);
        grid.append(card);
    });

    document.getElementById("shoppingListText").textContent = plan.shoppingList;
}

async function generateAIMealPlan() {
    if (!macrosValid || aiRequestActive) return;

    const diet = document.getElementById("dietInput").value;
    const allergies = [...document.querySelectorAll('input[name="allergy"]:checked')].map(input => input.value);
    const dislikes = document.getElementById("dietDislikes")?.value.trim() || "";
    const loading = document.getElementById("aiLoading");
    const resultBox = document.getElementById("aiMealResult");
    const generateButton = document.getElementById("aiGenerateBtn");
    const exampleButton = document.getElementById("aiExampleBtn");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    aiRequestActive = true;
    generateButton.disabled = true;
    exampleButton.disabled = true;
    loading.classList.remove("hidden");
    resultBox.classList.add("hidden");
    setStatus("aiStatus", "Lähetetään pyyntö palvelimelle…");

    try {
        const response = await apiFetch("/api/meal-plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                calories: currentMacros.calories,
                protein: currentMacros.protein,
                fats: currentMacros.fats,
                carbs: currentMacros.carbs,
                diet,
                allergies,
                dislikes
            }),
            signal: controller.signal
        });

        const data = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(data?.message || `Palvelin vastasi tilakoodilla ${response.status}.`);
        }

        renderMealPlan(data);
        resultBox.classList.remove("hidden");
        setStatus("aiStatus", "Tekoäly loi ruokalistan. Tarkista annoskoot ja ravintosisällöt ennen käyttöä.", "success");
    } catch (error) {
        resultBox.classList.add("hidden");
        const message = error.name === "AbortError" ? "Pyyntö aikakatkaistiin. Yritä uudelleen." : error.message;
        setStatus("aiStatus", `Tekoälyruokalistan luonti epäonnistui: ${message} Voit avata yleisen esimerkkilistan erikseen.`, "error");
    } finally {
        clearTimeout(timeout);
        aiRequestActive = false;
        loading.classList.add("hidden");
        generateButton.disabled = !macrosValid;
        exampleButton.disabled = false;
    }
}

function showExampleMealPlan() {
    const allergies = [...document.querySelectorAll('input[name="allergy"]:checked')].map(input => input.value);
    if (allergies.length > 0) {
        document.getElementById("aiMealResult").classList.add("hidden");
        setStatus("aiStatus", "Yleinen esimerkkilista voi sisältää valitsemiasi allergeeneja, joten sitä ei näytetä allergeenivalintojen kanssa.", "error");
        return;
    }
    renderMealPlan(getFallbackMealPlan());
    document.getElementById("aiMealResult").classList.remove("hidden");
    setStatus("aiStatus", "Yleinen esimerkkilista: ei tekoälyä eikä valittuihin makroihin tai ruokavalioon perustuvaa suunnittelua.", "warning");
}

async function copyShoppingList() {
    const button = document.getElementById("copyShopBtn");
    const text = document.getElementById("shoppingListText").textContent;

    try {
        if (!navigator.clipboard) throw new Error("Clipboard API ei ole käytettävissä.");
        await navigator.clipboard.writeText(text);
        button.textContent = "✓ Kopioitu!";
        setTimeout(() => { button.textContent = "Kopioi ostoslista"; }, 2000);
    } catch {
        setStatus("aiStatus", "Ostoslistan kopiointi epäonnistui. Valitse teksti ja kopioi se manuaalisesti.", "error");
    }
}

function loadFromDatabase() {
    isProUnlocked = false;
    try {
        const saved = localStorage.getItem("inficurrent_tasks_v1");
        calendarTasks = saved ? validateCalendarTasks(JSON.parse(saved)) : DEFAULT_TASKS.map(task => ({ ...task }));
    } catch {
        calendarTasks = DEFAULT_TASKS.map(task => ({ ...task }));
        setStatus("calendarStatus", "Tallennettuja kalenteritietoja ei voitu lukea. Näytetään oletustehtävät.", "warning");
    }

    try {
        const weekKey = getWeekKey();
        if (localStorage.getItem("inficurrent_week_key") !== weekKey) {
            calendarTasks = calendarTasks.map(task => ({ ...task, done: false }));
            localStorage.setItem("inficurrent_tasks_v1", JSON.stringify(calendarTasks));
        }
        localStorage.setItem("inficurrent_week_key", weekKey);
    } catch {
        setStatus("calendarStatus", "Viikkonollausta ei voitu tallentaa tähän selaimeen.", "warning");
    }

    updateProButtonUI();
}

function saveToDatabase() {
    try {
        localStorage.setItem("inficurrent_tasks_v1", JSON.stringify(calendarTasks));
        localStorage.setItem("inficurrent_week_key", getWeekKey());
    } catch {
        setStatus("calendarStatus", "Kalenterin tallentaminen tähän selaimeen epäonnistui.", "error");
    }
    document.dispatchEvent(new CustomEvent("inficurrent:calendar-changed", { detail: { tasks: getCalendarTasks() } }));
}

export function getCalendarTasks() {
    return calendarTasks.map(task => ({ ...task }));
}

export function applyCalendarTasks(tasks) {
    calendarTasks = validateCalendarTasks(tasks);
    if (typeof localStorage !== "undefined") {
        try {
            localStorage.setItem("inficurrent_tasks_v1", JSON.stringify(calendarTasks));
            localStorage.setItem("inficurrent_week_key", getWeekKey());
        } catch {
            setStatus("calendarStatus", "Kalenterin paikallinen tallentaminen epäonnistui.", "warning");
        }
    }
    if (typeof document !== "undefined") renderCalendar();
}

export function setProEntitlement(pro) {
    isProUnlocked = Boolean(pro);
    if (typeof document !== "undefined") {
        updateProButtonUI();
        renderCalendar();
    }
}

function isDayLocked(day) {
    return day !== "Maanantai" && !isProUnlocked;
}

function renderCalendar() {
    const grid = document.getElementById("calendarGrid");
    grid.innerHTML = DAYS_ORDER.map((day, index) => {
        const tasks = calendarTasks.filter(task => task.day === day).sort((a, b) => a.time.localeCompare(b.time));
        const doneCount = tasks.filter(task => task.done).length;
        const percent = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
        const locked = isDayLocked(day);

        return `
            <div class="day-card ${index === 0 ? "active-day" : ""}">
                ${locked ? `
                    <div class="lock-overlay">
                        <span class="text-amber" style="font-weight:700; font-size:0.9rem; margin-bottom:6px;">🔒 InfiCurrent Pro</span>
                        <p style="font-size:0.8rem; color:var(--muted); margin-bottom:12px;">Avaa ${escapeHTML(day)} ja koko viikko Pro-tilauksella. Käyttöoikeus varmistetaan palvelimelta.</p>
                        <button type="button" data-action="pro" class="btn btn-amber btn-sm">Kirjaudu tai tutustu Pro:hon</button>
                    </div>
                ` : ""}
                <div class="day-top">
                    <strong style="color:#fff;">${escapeHTML(day)}</strong>
                    <span style="font-size:0.75rem; color:var(--emerald); font-weight:700;">${percent}% valmis</span>
                </div>
                <div class="progress-track">
                    <div class="progress-fill" style="width:${percent}%"></div>
                </div>
                <div>
                    ${locked ? '<p style="font-size:0.82rem; color:var(--muted);">Lukittu Pro-sisältö.</p>' : tasks.length === 0 ? '<p style="font-size:0.82rem; color:var(--muted);">Ei vielä tavoitteita.</p>' : tasks.map(task => `
                        <div class="task-item">
                            <label class="task-left">
                                <input type="checkbox" data-action="toggle" data-id="${task.id}" ${task.done ? "checked" : ""} aria-label="${escapeHTML(`Muuta tehtävän ${task.text} tilaa`)}">
                                <div>
                                    <span class="cat-pill cat-${escapeHTML(task.cat)}">${escapeHTML(task.time)} • ${escapeHTML(task.cat)}</span>
                                    <div class="${task.done ? "task-done" : ""}">${escapeHTML(task.text)}</div>
                                </div>
                            </label>
                            <button type="button" class="del-btn" data-action="delete" data-id="${task.id}" title="Poista" aria-label="${escapeHTML(`Poista ${task.text}`)}">✕</button>
                        </div>
                    `).join("")}
                </div>
            </div>
        `;
    }).join("");
}

function addCalendarTask() {
    const day = document.getElementById("newTaskDay").value;
    const time = document.getElementById("newTaskTime").value || "09:00";
    const cat = document.getElementById("newTaskCat").value;
    const input = document.getElementById("newTaskText");
    const text = input.value.trim();

    if (!text) {
        setStatus("calendarStatus", "Kirjoita tavoite ennen lisäämistä.", "error");
        return;
    }
    if (text.length > 500) {
        setStatus("calendarStatus", "Tavoite voi olla enintään 500 merkkiä.", "error");
        return;
    }
    if (isDayLocked(day)) {
        setStatus("calendarStatus", "Valittu päivä on lukittu. Kirjaudu sisään ja avaa koko viikko Pro-tilauksella.", "warning");
        return;
    }

    calendarTasks.push({ id: Date.now(), day, time, cat, text, done: false });
    input.value = "";
    saveToDatabase();
    renderCalendar();
    setStatus("calendarStatus", "Tavoite lisätty.", "success");
}

function toggleTask(id) {
    const task = calendarTasks.find(item => item.id === id);
    if (!task) return;
    if (isDayLocked(task.day)) {
        setStatus("calendarStatus", "Avaa koko viikko Pro-tilauksella ennen tehtävien muokkaamista.", "warning");
        return;
    }

    task.done = !task.done;
    saveToDatabase();
    renderCalendar();
}

function deleteTask(id) {
    const task = calendarTasks.find(item => item.id === id);
    if (!task) return;
    if (isDayLocked(task.day)) {
        setStatus("calendarStatus", "Avaa koko viikko Pro-tilauksella ennen tehtävien muokkaamista.", "warning");
        return;
    }

    calendarTasks = calendarTasks.filter(item => item.id !== id);
    saveToDatabase();
    renderCalendar();
    setStatus("calendarStatus", "Tavoite poistettu.", "success");
}

function openPro() {
    document.dispatchEvent(new CustomEvent("inficurrent:open-pro"));
}

function updateProButtonUI() {
    const button = document.getElementById("unlockBtn");
    if (!button) return;
    button.textContent = isProUnlocked ? "✓ Pro aktiivinen" : "Kirjaudu tai tutustu Pro:hon";
    button.classList.toggle("btn-emerald", isProUnlocked);
    button.classList.toggle("btn-amber", !isProUnlocked);
    button.setAttribute("aria-pressed", String(isProUnlocked));
}

function exportCalendarJSON() {
    const data = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(calendarTasks, null, 2))}`;
    const link = document.createElement("a");
    link.href = data;
    link.download = "inficurrent-tavoitekalenteri.json";
    document.body.append(link);
    link.click();
    link.remove();
}

function openTerm(key) {
    const entry = termGlossary[key];
    if (!entry) return;

    const dialog = document.getElementById("termDialog");
    document.getElementById("termDialogTitle").textContent = entry.term;
    document.getElementById("termDialogDefinition").textContent = entry.definition;
    if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
    } else {
        dialog.setAttribute("open", "");
    }
}

function initGlossary() {
    try {
        termGlossary = JSON.parse(document.getElementById("termGlossary").textContent);
    } catch {
        termGlossary = {};
        setStatus("termStatus", "Termiselitykset eivät latautuneet.", "error");
    }

    const dialog = document.getElementById("termDialog");
    document.getElementById("termDialogClose").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
    });
    document.addEventListener("click", event => {
        const button = event.target.closest?.(".term[data-term]");
        if (button) openTerm(button.dataset.term);
    });
}

export function init() {
    ["chronoInput", "rhrInput", "sleepInput", "exerciseInput", "stressInput"].forEach(id => {
        document.getElementById(id).addEventListener("input", calcBioAge);
    });
    document.getElementById("toxinInput").addEventListener("change", calcBioAge);
    document.getElementById("weightInput").addEventListener("input", generatePlan);
    document.getElementById("activityInput").addEventListener("change", generatePlan);
    document.getElementById("goalInput").addEventListener("change", generatePlan);
    document.getElementById("aiGenerateBtn").addEventListener("click", generateAIMealPlan);
    document.getElementById("aiExampleBtn").addEventListener("click", showExampleMealPlan);
    document.getElementById("copyShopBtn").addEventListener("click", copyShoppingList);
    document.getElementById("unlockBtn").addEventListener("click", openPro);
    document.getElementById("exportBtn").addEventListener("click", exportCalendarJSON);
    document.getElementById("addTaskBtn").addEventListener("click", addCalendarTask);
    document.getElementById("newTaskText").addEventListener("keydown", event => {
        if (event.key === "Enter") addCalendarTask();
    });

    const calendarGrid = document.getElementById("calendarGrid");
    calendarGrid.addEventListener("change", event => {
        const checkbox = event.target.closest?.('input[data-action="toggle"]');
        if (checkbox) toggleTask(Number(checkbox.dataset.id));
    });
    calendarGrid.addEventListener("click", event => {
        const button = event.target.closest?.("button[data-action]");
        if (!button) return;
        if (button.dataset.action === "delete") deleteTask(Number(button.dataset.id));
        if (button.dataset.action === "pro") openPro();
    });

    calcBioAge();
    generatePlan();
    loadFromDatabase();
    renderCalendar();
    initGlossary();
    document.dispatchEvent(new CustomEvent("inficurrent:ready"));
}

if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
}
