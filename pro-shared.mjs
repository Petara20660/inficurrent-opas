export const EXPERIENCE_LEVELS = ["aloittelija", "keskitaso", "kokenut"];
export const PROGRAM_GOALS = ["kunto", "voima", "palautuminen"];
export const ALLERGIES = ["maito", "gluteeni", "kala", "äyriäiset", "pähkinät", "kananmuna", "soija", "seesami"];

export function getWeekKey(date = new Date()) {
    const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const day = target.getUTCDay() || 7;
    target.setUTCDate(target.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((target - yearStart) / 86_400_000) + 1) / 7);
    return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function createDefaultProgramState() {
    return { version: 1, level: "aloittelija", goal: "kunto", started: false, startDate: null, currentWeek: 1, completed: [] };
}

export function validateProgramState(value) {
    if (!value || typeof value !== "object" || value.version !== 1 || !EXPERIENCE_LEVELS.includes(value.level) || !PROGRAM_GOALS.includes(value.goal) || typeof value.started !== "boolean") {
        throw new Error("Ohjelman tila on virheellinen.");
    }
    if (value.startDate !== null && (typeof value.startDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.startDate))) {
        throw new Error("Ohjelman aloituspäivä on virheellinen.");
    }
    if (!Number.isInteger(value.currentWeek) || value.currentWeek < 1 || value.currentWeek > 8 || !Array.isArray(value.completed)) {
        throw new Error("Ohjelman edistyminen on virheellinen.");
    }
    const completed = [...new Set(value.completed)];
    if (completed.length > 8 || completed.some(week => !Number.isInteger(week) || week < 1 || week > 8)) {
        throw new Error("Ohjelman suoritetut viikot ovat virheellisiä.");
    }
    return { version: 1, level: value.level, goal: value.goal, started: value.started, startDate: value.startDate, currentWeek: value.currentWeek, completed: completed.sort((a, b) => a - b) };
}

export function completeProgramWeek(value, week) {
    const state = validateProgramState(value);
    if (!Number.isInteger(week) || week < 1 || week > 8) throw new Error("Viikon numero on virheellinen.");
    const completed = [...new Set([...state.completed, week])].sort((a, b) => a - b);
    let currentWeek = 8;
    for (let candidate = 1; candidate <= 8; candidate += 1) {
        if (!completed.includes(candidate)) {
            currentWeek = candidate;
            break;
        }
    }
    return { ...state, completed, currentWeek };
}

export function createDefaultNutritionState() {
    return { allergies: [], dislikes: "" };
}

export function validateNutritionState(value) {
    if (!value || typeof value !== "object" || !Array.isArray(value.allergies) || typeof value.dislikes !== "string" || value.dislikes.length > 200) {
        throw new Error("Ravintotoiveet ovat virheellisiä.");
    }
    const allergies = [...new Set(value.allergies)];
    if (allergies.some(allergy => !ALLERGIES.includes(allergy))) throw new Error("Tuntematon allergeeni.");
    return { allergies, dislikes: value.dislikes.trim() };
}

export function createDefaultSyncData() {
    return {
        version: 1,
        calendarTasks: [],
        program: createDefaultProgramState(),
        nutrition: createDefaultNutritionState(),
        settings: { remindersEnabled: false, weekKey: getWeekKey() }
    };
}

export function validateSyncPayload(value) {
    if (!value || typeof value !== "object" || value.version !== 1 || !Array.isArray(value.calendarTasks) || value.calendarTasks.length > 500 || !value.settings || typeof value.settings.remindersEnabled !== "boolean" || typeof value.settings.weekKey !== "string" || !/^\d{4}-W\d{2}$/.test(value.settings.weekKey)) {
        throw new Error("Synkroitavan tiedon rakenne on virheellinen.");
    }
    return {
        version: 1,
        calendarTasks: value.calendarTasks,
        program: validateProgramState(value.program),
        nutrition: validateNutritionState(value.nutrition),
        settings: { remindersEnabled: value.settings.remindersEnabled, weekKey: value.settings.weekKey }
    };
}
