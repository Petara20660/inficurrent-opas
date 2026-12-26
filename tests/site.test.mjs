import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
    computeBioAge,
    computeMacros,
    escapeHTML,
    getFallbackMealPlan,
    validateCalendarTasks,
    validateMealPlan
} from "../app.js";
import {
    createMealPlanPrompt,
    createRateLimiter,
    validateMealPlanInput
} from "../server.mjs";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const appSource = await readFile(new URL("../app.js", import.meta.url), "utf8");
const proSource = await readFile(new URL("../pro.js", import.meta.url), "utf8");
const validInput = {
    calories: 2400,
    protein: 120,
    fats: 85,
    carbs: 289,
    diet: "Kaikkiruokainen (Välimeri)"
};

test("biological age calculation keeps the original default result", () => {
    const result = computeBioAge({ chrono: 40, rhr: 62, sleep: 7.5, exercise: 4, stress: 4, toxin: "none" });
    assert.ok(Math.abs(result.bioAge - 35.6) < 1e-9);
    assert.ok(Math.abs(result.diff + 4.4) < 1e-9);
    assert.equal(result.tips.length, 1);
});

test("macro calculation returns balanced default macros", () => {
    assert.deepEqual(computeMacros(75, 32, "longevity"), {
        calories: 2400,
        protein: 120,
        fats: 85,
        carbs: 289,
        goal: "longevity"
    });
});

test("macro calculation rejects invalid input", () => {
    assert.throws(() => computeMacros(20, 32, "longevity"), /40–180/);
    assert.throws(() => computeMacros(75, 30, "longevity"), /aktiivisuustaso/);
    assert.throws(() => computeMacros(75, 32, "unknown"), /päätavoite/);
});

test("HTML escaping covers markup and attribute delimiters", () => {
    assert.equal(escapeHTML('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    assert.equal(escapeHTML("Tom & Jerry's"), "Tom &amp; Jerry&#39;s");
});

test("fallback meal plan satisfies the shared schema", () => {
    const plan = validateMealPlan(getFallbackMealPlan());
    assert.equal(plan.days.length, 7);
    assert.equal(plan.days[0].day, "Maanantai");
    assert.equal(plan.days[6].day, "Sunnuntai");
    assert.ok(plan.shoppingList.length > 0);
});

test("meal plan validation rejects missing or reordered days", () => {
    const plan = getFallbackMealPlan();
    plan.days[0].day = "Tiistai";
    assert.throws(() => validateMealPlan(plan), /Maanantai/);
    assert.throws(() => validateMealPlan({ days: [], shoppingList: "Lista" }), /rakenne/);
});

test("calendar validation accepts safe structure and rejects invalid categories", () => {
    const tasks = validateCalendarTasks([
        { id: 1, day: "Maanantai", time: "09:00", cat: "Ravinto", text: "<b>Ei HTML:ää</b>", done: false }
    ]);
    assert.equal(tasks[0].text, "<b>Ei HTML:ää</b>");
    assert.throws(() => validateCalendarTasks([
        { id: 2, day: "Maanantai", time: "09:00", cat: "Unknown", text: "Testi", done: false }
    ]), /kentät/);
});

test("API input validation accepts expected values and rejects invalid diets", () => {
    assert.deepEqual(validateMealPlanInput(validInput), validInput);
    assert.throws(() => validateMealPlanInput({ ...validInput, diet: "Tuntematon" }), /ruokavalio/);
    assert.throws(() => validateMealPlanInput({ ...validInput, calories: -1 }), /calories/);
});

test("server prompt contains macros, diet and exact JSON requirements", () => {
    const prompt = createMealPlanPrompt(validInput);
    assert.match(prompt, /2400 kcal/);
    assert.match(prompt, /Kaikkiruokainen \(Välimeri\)/);
    assert.match(prompt, /VAIN puhdas JSON-objekti/);
    assert.match(prompt, /Sunnuntai/);
});

test("rate limiter separates clients and resets after the window", () => {
    const isLimited = createRateLimiter({ limit: 2, windowMs: 1000 });
    assert.equal(isLimited("a", 0), false);
    assert.equal(isLimited("a", 1), false);
    assert.equal(isLimited("a", 2), true);
    assert.equal(isLimited("b", 2), false);
    assert.equal(isLimited("a", 1000), false);
});

test("browser code contains no API key field, direct Mistral URL or inline handlers", () => {
    assert.doesNotMatch(html, /mistralApiKey|api\.mistral\.ai|onclick=|oninput=|onchange=/);
    assert.doesNotMatch(appSource, /mistralApiKey|api\.mistral\.ai/);
    assert.match(appSource, /apiFetch\("\/api\/meal-plan"/);
    assert.match(html, /<script type="module" src="app\.js"><\/script>/);
});

test("AI and example states are separate and external text is rendered safely", () => {
    assert.match(html, /id="aiExampleBtn"/);
    assert.match(appSource, /Yleinen esimerkkilista: ei tekoälyä/);
    assert.match(appSource, /meals\.textContent = day\.meals/);
    assert.match(appSource, /escapeHTML\(task\.text\)/);
    assert.doesNotMatch(appSource, /innerHTML = planData/);
});

test("Pro locking uses server entitlement instead of a browser demo flag", () => {
    assert.doesNotMatch(html, /Pro -demo|Avaa demo|demo-painikkeella/);
    assert.doesNotMatch(appSource, /inficurrent_pro_unlocked|unlockCalendar/);
    assert.match(appSource, /export function setProEntitlement/);
    assert.match(appSource, /Valittu päivä on lukittu\. Kirjaudu sisään/);
    assert.match(proSource, /\/api\/billing\/checkout/);
    assert.match(proSource, /\/api\/sync/);
    assert.match(proSource, /\/api\/pro\/bootstrap/);
    assert.match(proSource, /Pro-ohjelma on lukittu/);
    assert.doesNotMatch(proSource, /buildProgramWeek|getMonthlyTheme/);
    assert.match(appSource, /Lukittu Pro-sisältö/);
});

test("body care section is linked and covers the daily routine", () => {
    const navigation = html.match(/<div class="nav-links">([\s\S]*?)<\/div>/);
    assert.ok(navigation, "navigation is missing");
    assert.match(navigation[1], /<a href="#kehonhuolto">Kehonhuolto<\/a>/);

    const section = html.match(/<section id="kehonhuolto">([\s\S]*?)<\/section>\s*<section id="tiede">/);
    assert.ok(section, "body care must be the first main section");
    for (const text of [
        "Kehonhuolto – Palautumista, liikkuvuutta ja tasapainoa arkeen",
        "Kehonhuollon keskeiset osa-alueet",
        "Täsmällinen aamurutiini",
        "Täsmällinen kuntoilu päivän aikana",
        "Tarkka iltarutiini",
        "Miksi kehonhuoltoon kannattaa panostaa?",
        "3 helppoa vinkkiä"
    ]) {
        assert.ok(section[1].includes(text), `missing body care content: ${text}`);
    }
});

test("body care includes a schedule and safety-conscious exercise guides", () => {
    const section = html.match(/<section id="kehonhuolto">([\s\S]*?)<\/section>\s*<section id="tiede">/);
    assert.ok(section, "body care section is missing");

    for (const text of [
        "Täsmällinen päivärytmi (10 + 5 + 30 + 15 min)",
        "Harjoitusohjeet: Ota rutiinit heti käyttöön",
        "Aamu: Viisi tiibetiläistä riittiä (n. 10 min)",
        "Ilta: 4-7-8-hengitys ja mielen tyhjennys (n. 10 min)",
        "1. Pyöriminen (valinnainen)",
        "4. Ajatusten irti päästäminen (2 min)"
    ]) {
        assert.ok(section[1].includes(text), `missing exercise content: ${text}`);
    }
    assert.equal((section[1].match(/<tr>/g) || []).length, 5, "schedule needs a header and four rows");
    assert.match(section[1], /tabindex="0" role="region"/);
    assert.match(section[1], /Älä jatka huimaukseen asti/);
    assert.match(section[1], /Hengityksen pidättäminen ei sovi kaikille/);
    assert.doesNotMatch(section[1], /aktivoi kehon energiavirrat|laskee stressihormoni|uutta happea aivoille|käynnistää aineenvaihdunnan|aktivoi suoraan vagushermoa/);
});

test("every blue term has a glossary entry and every glossary entry is used", () => {
    const match = html.match(/<script type="application\/json" id="termGlossary">([\s\S]*?)<\/script>/);
    assert.ok(match, "glossary JSON is missing");
    const glossary = JSON.parse(match[1]);
    const terms = [...html.matchAll(/data-term="([^"]+)"/g)].map(result => result[1]);

    assert.ok(terms.length >= 20);
    assert.deepEqual(new Set(terms), new Set(Object.keys(glossary)));
    for (const key of terms) {
        assert.equal(html.includes(`class="term" data-term="${key}"`), true);
        assert.ok(glossary[key].term.length > 0);
        assert.ok(glossary[key].definition.length > 20);
    }
    assert.match(html, /<dialog id="termDialog"/);
    assert.match(html, /background: rgba\(56, 189, 248, 0\.2\)/);
});

test("HTML IDs are unique", () => {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(result => result[1]);
    assert.equal(ids.length, new Set(ids).size);
});

test("every JavaScript element reference exists in the HTML", () => {
    const references = [...appSource.matchAll(/getElementById\("([^"]+)"\)/g)].map(result => result[1]);
    assert.ok(references.length > 30);
    for (const id of new Set(references)) {
        assert.match(html, new RegExp(`id="${id}"`), `missing HTML id: ${id}`);
    }
});

test("every Pro module element reference exists in the HTML", () => {
    const references = [...proSource.matchAll(/element\("([^"]+)"\)/g)].map(result => result[1]);
    assert.ok(references.length > 30);
    for (const id of new Set(references)) {
        assert.match(html, new RegExp(`id="${id}"`), `missing Pro HTML id: ${id}`);
    }
    assert.match(html, /<script type="module" src="pro\.js"><\/script>/);
});
