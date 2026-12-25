import { apiJson } from "./api.js";
import {
    applyCalendarTasks,
    escapeHTML,
    getCalendarTasks,
    setProEntitlement,
    validateCalendarTasks
} from "./app.js";
import {
    completeProgramWeek,
    createDefaultNutritionState,
    createDefaultProgramState,
    getWeekKey,
    validateNutritionState,
    validateProgramState,
    validateSyncPayload
} from "./pro-shared.mjs";

let currentUser = null;
let appConfig = { billingConfigured: false, billingEnvironment: "sandbox", priceLabel: "19 €/kk" };
let programState = createDefaultProgramState();
let nutritionState = createDefaultNutritionState();
let remindersEnabled = false;
let syncTimer = null;
let syncInFlight = false;
let syncQueued = false;
let reminderTimer = null;
const notifiedTasks = new Set();
let initialized = false;
let proWeeks = [];
let monthlyTheme = null;
let contentLoading = false;
let contentRequest = 0;

function element(id) {
    return document.getElementById(id);
}

function setStatus(id, message, tone = "") {
    const target = element(id);
    if (!target) return;
    target.textContent = message;
    if (tone) target.dataset.tone = tone;
    else delete target.dataset.tone;
}

function isPro() {
    return Boolean(currentUser?.pro);
}

function requirePro() {
    if (isPro()) return true;
    openAccount();
    setStatus("proStatus", "Toiminto vaatii kirjautumisen ja aktiivisen Pro-tilauksen.", "warning");
    return false;
}

function openAccount() {
    const dialog = element("accountDialog");
    if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
    } else {
        dialog.setAttribute("open", "");
    }
}

function formatDate(value) {
    if (!value) return "";
    return new Intl.DateTimeFormat("fi-FI", { dateStyle: "medium" }).format(new Date(value));
}

function renderSession() {
    const authenticated = Boolean(currentUser);
    element("authView").classList.toggle("hidden", authenticated);
    element("accountView").classList.toggle("hidden", !authenticated);
    element("openAccountBtn").textContent = authenticated ? "Oma tili" : "Kirjaudu / luo tili";

    if (authenticated) {
        element("accountEmail").textContent = currentUser.email;
        const status = currentUser.pro
            ? `Pro aktiivinen${currentUser.currentPeriodEnd ? ` · nykyinen kausi ${formatDate(currentUser.currentPeriodEnd)} asti` : ""}`
            : currentUser.subscriptionStatus === "past_due"
                ? "Tilauksen maksu on epäonnistunut. Päivitä maksutapa Paddle-portaalissa."
                : "Ei aktiivista Pro-tilausta.";
        element("subscriptionStatus").textContent = status;
        element("proStatus").textContent = currentUser.pro ? "Pro on aktiivinen tällä tilillä." : "Kirjautunut ilman aktiivista Pro-tilausta.";
    } else {
        element("proStatus").textContent = "Et ole kirjautunut. Perussisältö on vapaata; Pro-toiminnot vaativat tilin ja tilauksen.";
    }

    const checkoutButton = element("checkoutBtn");
    checkoutButton.disabled = !authenticated || !appConfig.billingConfigured || isPro();
    checkoutButton.textContent = appConfig.billingConfigured
        ? `Siirry Paddle-kassalle · ${appConfig.priceLabel} · ${appConfig.billingEnvironment}`
        : "Maksuja ei ole määritetty";
    element("portalBtn").disabled = !authenticated || !isPro() || !appConfig.billingConfigured;
    element("checkoutPrice").textContent = appConfig.billingConfigured
        ? `${appConfig.priceLabel} · Paddle ${appConfig.billingEnvironment === "production" ? "production" : "sandbox/testitila"}`
        : "Maksujen käyttöönotto kesken";

    setProEntitlement(isPro());
    const pro = isPro();
    if (!pro) {
        proWeeks = [];
        monthlyTheme = null;
        contentRequest += 1;
        contentLoading = false;
    }
    element("startProgramBtn").disabled = !pro;
    element("printReportBtn").disabled = !pro;
    element("enableRemindersBtn").disabled = !pro;
    element("allergyFieldset").disabled = !pro;
    element("dietDislikes").disabled = !pro;
    element("programLevel").disabled = !pro;
    element("programGoal").disabled = !pro;
    element("exportCloudBtn").disabled = !pro;
    element("deleteCloudBtn").disabled = !pro;
    element("syncStatus").textContent = pro ? "Pilvisynkronointi on käytettävissä." : "Pilvisynkronointi vaatii Pro-tilauksen.";
}

function renderProgram() {
    const completed = programState.completed.length;
    element("programProgress").textContent = programState.started
        ? `${completed}/8 viikkoa suoritettu · taso: ${programState.level} · tavoite: ${programState.goal}`
        : "Valitse taso ja tavoite, ja aloita 8 viikon ohjelma.";
    element("startProgramBtn").textContent = programState.started ? "Päivitä ohjelman valinnat" : "Aloita 8 viikon ohjelma";
    element("programLevel").value = programState.level;
    element("programGoal").value = programState.goal;

    const grid = element("programGrid");
    if (!isPro()) {
        grid.innerHTML = '<div class="card"><h3>Pro-ohjelma on lukittu</h3><p>Kirjaudu sisään ja aktivoi Pro-tilaus nähdäksesi kahdeksan viikon ohjelman ja sen tehtävät.</p></div>';
        return;
    }
    if (proWeeks.length !== 8) {
        grid.innerHTML = '<div class="card"><h3>Pro-sisältöä ladataan</h3><p>Haetaan ohjelmaa palvelimelta.</p></div>';
        if (!contentLoading) loadProContent();
        return;
    }

    grid.innerHTML = proWeeks.map((week, index) => {
        const weekNumber = index + 1;
        const done = programState.completed.includes(weekNumber);
        const disabled = !programState.started;
        return `
            <article class="card program-week ${done ? "program-week-done" : ""}">
                <span class="tag text-cyan">Viikko ${weekNumber}${done ? " · suoritettu" : ""}</span>
                <h3>${escapeHTML(week.title)}</h3>
                <p>${escapeHTML(week.focus)}</p>
                <ul class="program-task-list">
                    ${week.tasks.map(task => `<li><strong>${escapeHTML(task.day)} ${escapeHTML(task.time)}</strong><br>${escapeHTML(task.text)}</li>`).join("")}
                </ul>
                <p class="program-nutrition"><strong>Ravinto:</strong> ${escapeHTML(week.nutrition)}</p>
                <div class="program-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-action="add-week" data-week="${weekNumber}" ${disabled ? "disabled" : ""}>Lisää kalenteriin</button>
                    <button type="button" class="btn ${done ? "btn-emerald" : "btn-secondary"} btn-sm" data-action="complete-week" data-week="${weekNumber}" ${disabled ? "disabled" : ""}>${done ? "✓ Suoritettu" : "Merkitse suoritetuksi"}</button>
                </div>
            </article>
        `;
    }).join("");
}

async function loadProContent() {
    if (!isPro()) return false;
    const requestId = ++contentRequest;
    contentLoading = true;
    setStatus("programStatus", "Ladataan Pro-sisältöä palvelimelta…");
    try {
        const query = new URLSearchParams({ level: programState.level, goal: programState.goal });
        const data = await apiJson(`/api/pro/bootstrap?${query}`);
        if (requestId !== contentRequest) return false;
        const validWeeks = Array.isArray(data?.weeks) && data.weeks.length === 8 && data.weeks.every((week, index) =>
            week && week.week === index + 1 && typeof week.title === "string" && typeof week.focus === "string" && typeof week.nutrition === "string" && Array.isArray(week.tasks) && week.tasks.every(task =>
                task && typeof task.day === "string" && typeof task.time === "string" && typeof task.cat === "string" && typeof task.text === "string"
            )
        );
        const validTheme = data?.monthlyTheme && typeof data.monthlyTheme.title === "string" && typeof data.monthlyTheme.description === "string" && typeof data.monthlyTheme.action === "string";
        if (!validWeeks || !validTheme) throw new Error("Palvelimen Pro-sisällön rakenne on virheellinen.");
        proWeeks = data.weeks;
        monthlyTheme = data.monthlyTheme;
        renderProgram();
        renderMonthlyTheme();
        setStatus("programStatus", "");
        return true;
    } catch (error) {
        if (requestId === contentRequest) {
            proWeeks = [];
            monthlyTheme = null;
            element("programGrid").innerHTML = `<div class="card"><h3>Pro-sisällön haku epäonnistui</h3><p>${escapeHTML(error.message)}</p></div>`;
            element("monthlyThemeTitle").textContent = "Kuukauden teeman haku epäonnistui";
            element("monthlyThemeDescription").textContent = "Päivitä tilauksen tila tai yritä myöhemmin uudelleen.";
            element("monthlyThemeAction").textContent = "";
            setStatus("programStatus", `Pro-sisällön haku epäonnistui: ${error.message}`, "error");
        }
        return false;
    } finally {
        if (requestId === contentRequest) contentLoading = false;
    }
}

function renderNutrition() {
    document.querySelectorAll('input[name="allergy"]').forEach(input => {
        input.checked = nutritionState.allergies.includes(input.value);
    });
    element("dietDislikes").value = nutritionState.dislikes;
    element("nutritionStatus").textContent = isPro()
        ? "Allergeenivalinnat lähetetään vain Pro-tilauksen AI-pyyntöihin. Tarkista aina ainesosat itse; tekoäly voi tehdä virheitä."
        : "Allergia- ja ruokatoivepohjainen AI-suunnittelu vaatii Pro-tilauksen. Yleinen esimerkkilista piilotetaan allergeenivalintojen kanssa.";
}

function renderMonthlyTheme() {
    if (!isPro()) {
        element("monthlyThemeTitle").textContent = "Kuukauden teema on Pro-sisältöä";
        element("monthlyThemeDescription").textContent = "Kirjaudu sisään ja aktivoi tilaus nähdäksesi kuukauden ohjelman ja tehtävän.";
        element("monthlyThemeAction").textContent = "";
        return;
    }
    if (!monthlyTheme) {
        element("monthlyThemeTitle").textContent = "Kuukauden teemaa ladataan";
        element("monthlyThemeDescription").textContent = "Haetaan sisältöä palvelimelta.";
        element("monthlyThemeAction").textContent = "";
        if (!contentLoading) loadProContent();
        return;
    }
    element("monthlyThemeTitle").textContent = monthlyTheme.title;
    element("monthlyThemeDescription").textContent = monthlyTheme.description;
    element("monthlyThemeAction").textContent = monthlyTheme.action;
}

function renderReminder() {
    element("enableRemindersBtn").textContent = remindersEnabled ? "Selaimen muistutukset päällä" : "Ota selaimen muistutukset käyttöön";
    element("reminderStatus").textContent = remindersEnabled
        ? "Muistutukset toimivat vain, kun tämä sivu on auki tässä selaimessa. Ne eivät toimi taustalla tai toisella laitteella."
        : "Valinnaiset muistutukset käyttävät selaimen Notification APIa vain avoinna olevalla sivulla.";
}

function renderAll() {
    renderSession();
    renderProgram();
    renderNutrition();
    renderMonthlyTheme();
    renderReminder();
}

function buildSyncData() {
    const calendarTasks = validateCalendarTasks(getCalendarTasks());
    return validateSyncPayload({
        version: 1,
        calendarTasks,
        program: validateProgramState(programState),
        nutrition: validateNutritionState(nutritionState),
        settings: { remindersEnabled, weekKey: getWeekKey() }
    });
}

function scheduleSync() {
    if (!isPro()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncNow, 800);
}

async function syncNow() {
    if (!isPro()) return;
    if (syncInFlight) {
        syncQueued = true;
        return;
    }
    syncInFlight = true;
    syncQueued = false;
    setStatus("syncStatus", "Tallennetaan pilveen…");
    try {
        const updatedAt = Date.now();
        await apiJson("/api/sync", {
            method: "PUT",
            body: JSON.stringify({ data: buildSyncData(), updatedAt })
        });
        setStatus("syncStatus", `Pilveen tallennettu ${new Intl.DateTimeFormat("fi-FI", { timeStyle: "medium" }).format(new Date(updatedAt))}.`, "success");
    } catch (error) {
        setStatus("syncStatus", `Pilvitallennus epäonnistui: ${error.message}`, "error");
    } finally {
        syncInFlight = false;
        if (syncQueued) syncNow();
    }
}

async function loadCloud() {
    if (!isPro()) return;
    try {
        const saved = await apiJson("/api/sync");
        if (saved.data) {
            const data = validateSyncPayload(saved.data);
            validateCalendarTasks(data.calendarTasks);
            const weekKey = getWeekKey();
            const resetWeek = data.settings.weekKey !== weekKey;
            const tasks = resetWeek ? data.calendarTasks.map(task => ({ ...task, done: false })) : data.calendarTasks;
            applyCalendarTasks(tasks);
            programState = data.program;
            nutritionState = data.nutrition;
            remindersEnabled = data.settings.remindersEnabled;
            proWeeks = [];
            monthlyTheme = null;
            contentRequest += 1;
            contentLoading = false;
            renderAll();
            if (resetWeek) scheduleSync();
            setStatus("syncStatus", resetWeek ? "Uusi viikko aloitettu: suoritukset nollattiin ja pilvipäivitys jonotetaan." : "Pilvitiedot palautettu.", "success");
        } else {
            await syncNow();
        }
        startReminderTimer();
    } catch (error) {
        setStatus("syncStatus", `Pilvitietojen haku epäonnistui: ${error.message}`, "error");
    }
}

async function refreshSession() {
    const data = await apiJson("/api/auth/me");
    const previousUserId = currentUser?.id;
    currentUser = data.user;
    if (previousUserId !== currentUser?.id) {
        proWeeks = [];
        monthlyTheme = null;
        contentRequest += 1;
        contentLoading = false;
    }
    if (!currentUser) {
        programState = createDefaultProgramState();
        nutritionState = createDefaultNutritionState();
        remindersEnabled = false;
    }
    renderAll();
    if (isPro()) await loadCloud();
    else {
        setProEntitlement(false);
        stopReminderTimer();
    }
}

async function loadConfig() {
    try {
        appConfig = await apiJson("/api/config");
    } catch {
        appConfig = { billingConfigured: false, billingEnvironment: "sandbox", priceLabel: "19 €/kk" };
        setStatus("billingStatus", "Palvelin ei ole käytettävissä. Tili- ja maksupalvelut eivät toimi staattisessa hostingissa.", "warning");
    }
}

async function handleAuthForm(formId, endpoint) {
    const form = element(formId);
    const email = form.elements.email.value;
    const password = form.elements.password.value;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    setStatus("authStatus", "Odota hetki…");
    try {
        const data = await apiJson(endpoint, {
            method: "POST",
            body: JSON.stringify({ email, password })
        });
        currentUser = data.user;
        proWeeks = [];
        monthlyTheme = null;
        contentRequest += 1;
        contentLoading = false;
        form.reset();
        renderAll();
        setStatus("authStatus", endpoint.endsWith("register") ? "Tili luotu ja kirjautuminen onnistui." : "Kirjautuminen onnistui.", "success");
        if (isPro()) await loadCloud();
    } catch (error) {
        setStatus("authStatus", error.message, "error");
    } finally {
        button.disabled = false;
    }
}

async function logout() {
    try {
        await apiJson("/api/auth/logout", { method: "POST" });
        currentUser = null;
        programState = createDefaultProgramState();
        nutritionState = createDefaultNutritionState();
        remindersEnabled = false;
        stopReminderTimer();
        renderAll();
        setStatus("authStatus", "Kirjauduit ulos. Paikalliset tiedot säilyvät tässä selaimessa.", "success");
    } catch (error) {
        setStatus("authStatus", error.message, "error");
    }
}

async function checkout() {
    if (!currentUser) {
        openAccount();
        return;
    }
    const button = element("checkoutBtn");
    button.disabled = true;
    setStatus("billingStatus", "Luodaan Paddle-checkoutia…");
    try {
        const data = await apiJson("/api/billing/checkout", { method: "POST" });
        location.assign(data.checkoutUrl);
    } catch (error) {
        setStatus("billingStatus", error.message, "error");
        button.disabled = false;
    }
}

async function openPortal() {
    if (!requirePro()) return;
    const button = element("portalBtn");
    button.disabled = true;
    setStatus("billingStatus", "Haetaan tilauksen hallintaosoitetta…");
    try {
        const data = await apiJson("/api/billing/portal", { method: "POST" });
        location.assign(data.portalUrl);
    } catch (error) {
        setStatus("billingStatus", error.message, "error");
        button.disabled = false;
    }
}

function exportCloud() {
    if (!requirePro()) return;
    try {
        const blob = new Blob([JSON.stringify(buildSyncData(), null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "inficurrent-pro-data.json";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus("syncStatus", "Pro-tiedot viety JSON-tiedostoon.", "success");
    } catch (error) {
        setStatus("syncStatus", error.message, "error");
    }
}

async function deleteCloud() {
    if (!requirePro() || !window.confirm("Poistetaanko pilveen tallennetut Pro-tiedot? Paikalliset tiedot säilyvät tässä selaimessa.")) return;
    if (syncInFlight) {
        setStatus("syncStatus", "Odota käynnissä olevan tallennuksen valmistumista ennen poistoa.", "warning");
        return;
    }
    clearTimeout(syncTimer);
    syncQueued = false;
    try {
        await apiJson("/api/sync", { method: "DELETE" });
        setStatus("syncStatus", "Pilvitiedot poistettu. Paikalliset tiedot säilyvät, ja seuraava muutos voi luoda uuden pilvikopion.", "success");
    } catch (error) {
        setStatus("syncStatus", error.message, "error");
    }
}

function startProgram() {
    if (!requirePro()) return;
    const next = validateProgramState({
        ...programState,
        level: element("programLevel").value,
        goal: element("programGoal").value,
        started: true,
        startDate: programState.startDate || new Date().toLocaleDateString("sv-SE")
    });
    programState = next;
    proWeeks = [];
    contentRequest += 1;
    contentLoading = false;
    renderProgram();
    scheduleSync();
    setStatus("programStatus", "Ohjelma on aloitettu. Voit lisätä viikon tehtävät kalenteriin.", "success");
}

async function addWeekToCalendar(weekNumber) {
    if (!requirePro() || !programState.started) return;
    if (proWeeks.length !== 8 && !await loadProContent()) return;
    const week = proWeeks[weekNumber - 1];
    if (!week) {
        setStatus("programStatus", "Valittua viikkoa ei löytynyt.", "error");
        return;
    }
    const existing = getCalendarTasks();
    const existingKeys = new Set(existing.map(task => `${task.day}|${task.time}|${task.text}`));
    const additions = week.tasks.filter(task => !existingKeys.has(`${task.day}|${task.time}|${task.text}`)).map((task, index) => ({
        ...task,
        id: Date.now() + index,
        done: false
    }));
    applyCalendarTasks([...existing, ...additions]);
    scheduleSync();
    setStatus("calendarStatus", `Viikon ${weekNumber} tehtävistä lisättiin ${additions.length} uutta kalenteriin.`, "success");
}

function completeWeek(weekNumber) {
    if (!requirePro() || !programState.started) return;
    programState = completeProgramWeek(programState, weekNumber);
    renderProgram();
    scheduleSync();
    setStatus("programStatus", `Viikko ${weekNumber} merkitty suoritetuksi.`, "success");
}

function updateNutritionFromForm() {
    if (!isPro()) return;
    const allergies = [...document.querySelectorAll('input[name="allergy"]:checked')].map(input => input.value);
    nutritionState = validateNutritionState({ allergies, dislikes: element("dietDislikes").value });
    renderNutrition();
    scheduleSync();
}

function printReport() {
    if (!requirePro()) return;
    const tasks = getCalendarTasks();
    const done = tasks.filter(task => task.done).length;
    const theme = monthlyTheme || { title: "Ei ladattu", description: "", action: "" };
    element("reportContent").textContent = [
        "InfiCurrent Pro -raportti",
        `Tili: ${currentUser.email}`,
        `Raportin aika: ${new Intl.DateTimeFormat("fi-FI", { dateStyle: "long", timeStyle: "short" }).format(new Date())}`,
        "",
        `Ohjelma: ${programState.started ? "aloitettu" : "ei aloitettu"}`,
        `Taso: ${programState.level}`,
        `Tavoite: ${programState.goal}`,
        `Suoritetut viikot: ${programState.completed.length}/8`,
        `Kalenteritehtävät tällä viikolla: ${done}/${tasks.length} suoritettu`,
        "",
        `Kuukauden teema: ${theme.title}`,
        theme.description,
        theme.action,
        "",
        "Tämä on käyttäjän itse seuraama hyvinvointiraportti, ei lääketieteellinen arvio."
    ].join("\n");
    window.print();
}

async function enableReminders() {
    if (!requirePro()) return;
    if (!("Notification" in window)) {
        setStatus("reminderStatus", "Tämä selain ei tue ilmoituksia.", "error");
        return;
    }
    try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
            setStatus("reminderStatus", "Selain ei myöntänyt ilmoituslupaa.", "warning");
            return;
        }
        remindersEnabled = true;
        renderReminder();
        startReminderTimer();
        scheduleSync();
    } catch (error) {
        setStatus("reminderStatus", error.message, "error");
    }
}

function stopReminderTimer() {
    clearInterval(reminderTimer);
    reminderTimer = null;
}

function startReminderTimer() {
    stopReminderTimer();
    if (!remindersEnabled || !isPro() || !("Notification" in window) || Notification.permission !== "granted") return;
    reminderTimer = setInterval(checkReminders, 30_000);
    checkReminders();
}

function checkReminders() {
    if (!remindersEnabled || !isPro() || Notification.permission !== "granted") return;
    const now = new Date();
    const dayNames = ["Sunnuntai", "Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai"];
    const today = dayNames[now.getDay()];
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const dateKey = now.toLocaleDateString("sv-SE");

    for (const task of getCalendarTasks()) {
        if (task.day !== today || task.done) continue;
        const [hours, minutes] = task.time.split(":").map(Number);
        const difference = hours * 60 + minutes - currentMinutes;
        const key = `${dateKey}:${task.id}`;
        if (difference < 0 || difference > 2 || notifiedTasks.has(key)) continue;
        try {
            new Notification("InfiCurrent-muistutus", { body: `${task.time} · ${task.text}` });
            notifiedTasks.add(key);
        } catch (error) {
            setStatus("reminderStatus", error.message, "error");
        }
    }
}

function bindEvents() {
    element("openAccountBtn").addEventListener("click", openAccount);
    document.addEventListener("inficurrent:open-pro", openAccount);
    document.querySelectorAll("[data-close-dialog]").forEach(button => {
        button.addEventListener("click", () => element(button.dataset.closeDialog).close());
    });
    element("loginForm").addEventListener("submit", event => {
        event.preventDefault();
        handleAuthForm("loginForm", "/api/auth/login");
    });
    element("registerForm").addEventListener("submit", event => {
        event.preventDefault();
        handleAuthForm("registerForm", "/api/auth/register");
    });
    element("logoutBtn").addEventListener("click", logout);
    element("refreshSessionBtn").addEventListener("click", async () => {
        try {
            await refreshSession();
            setStatus("billingStatus", "Tilauksen tila päivitetty.", "success");
        } catch (error) {
            setStatus("billingStatus", error.message, "error");
        }
    });
    element("checkoutBtn").addEventListener("click", checkout);
    element("portalBtn").addEventListener("click", openPortal);
    element("exportCloudBtn").addEventListener("click", exportCloud);
    element("deleteCloudBtn").addEventListener("click", deleteCloud);
    element("startProgramBtn").addEventListener("click", startProgram);
    element("printReportBtn").addEventListener("click", printReport);
    element("enableRemindersBtn").addEventListener("click", enableReminders);
    element("nutritionPreferences").addEventListener("change", updateNutritionFromForm);
    element("nutritionPreferences").addEventListener("input", updateNutritionFromForm);
    element("programGrid").addEventListener("click", event => {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        const week = Number(button.dataset.week);
        if (button.dataset.action === "add-week") addWeekToCalendar(week);
        if (button.dataset.action === "complete-week") completeWeek(week);
    });
    document.addEventListener("inficurrent:calendar-changed", scheduleSync);
}

export async function initPro() {
    if (initialized) return;
    initialized = true;
    bindEvents();
    await loadConfig();
    try {
        await refreshSession();
    } catch (error) {
        currentUser = null;
        renderAll();
        setStatus("authStatus", `Tilitoiminnot eivät ole käytettävissä: ${error.message}`, "error");
    }
}

if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initPro, { once: true });
    else initPro();
}
