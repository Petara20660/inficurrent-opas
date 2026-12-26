import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateCalendarTasks, validateMealPlan } from "./app.js";
import { openDatabase } from "./db.mjs";
import {
    cookiesAreSecure,
    createCsrfToken,
    createSessionToken,
    hashPassword,
    hashToken,
    normalizeEmail,
    parseCookies,
    safeEqual,
    serializeCookie,
    serializeUser,
    validatePassword,
    verifyLogin
} from "./auth.mjs";
import { ALLERGIES, validateSyncPayload } from "./pro-shared.mjs";
import { buildProgramWeek, getMonthlyTheme } from "./pro-content.mjs";
import { createPaddleClient, verifyPaddleSignature } from "./paddle.mjs";
import { processPaddleWebhook } from "./billing.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 16_384;
const MAX_SYNC_BYTES = 262_144;
const MAX_WEBHOOK_BYTES = 65_536;
const DIETS = new Set(["Kaikkiruokainen (Välimeri)", "Pescovegetaarinen", "Vähähiilihydraattinen", "Kasvipohjainen"]);
const STATIC_FILES = new Map([
    ["/", { file: "index.html", type: "text/html; charset=utf-8" }],
    ["/index.html", { file: "index.html", type: "text/html; charset=utf-8" }],
    ["/app.js", { file: "app.js", type: "text/javascript; charset=utf-8" }],
    ["/pro.js", { file: "pro.js", type: "text/javascript; charset=utf-8" }],
    ["/api.js", { file: "api.js", type: "text/javascript; charset=utf-8" }],
    ["/pro-shared.mjs", { file: "pro-shared.mjs", type: "text/javascript; charset=utf-8" }]
]);

export function validateMealPlanInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Pyynnön rungon on oltava JSON-objekti.");
    }
    if (!DIETS.has(value.diet)) throw new Error("Valittu ruokavalio ei ole kelvollinen.");

    const limits = {
        calories: [500, 10_000],
        protein: [0, 1000],
        fats: [0, 1000],
        carbs: [0, 1500]
    };
    const normalized = { diet: value.diet };

    for (const [field, [minimum, maximum]] of Object.entries(limits)) {
        const number = value[field];
        if (typeof number !== "number" || !Number.isFinite(number) || number < minimum || number > maximum) {
            throw new Error(`Kenttä ${field} on sallittujen rajojen ulkopuolella.`);
        }
        normalized[field] = Math.round(number);
    }

    if (value.allergies !== undefined) {
        if (!Array.isArray(value.allergies) || value.allergies.some(allergy => !ALLERGIES.includes(allergy))) {
            throw new Error("Allergeenivalinta on virheellinen.");
        }
        normalized.allergies = [...new Set(value.allergies)];
    }
    if (value.dislikes !== undefined) {
        if (typeof value.dislikes !== "string" || value.dislikes.length > 200) throw new Error("Ruokatoive on virheellinen.");
        normalized.dislikes = value.dislikes.trim();
    }

    return normalized;
}

export function createMealPlanPrompt(value) {
    const input = validateMealPlanInput(value);
    const allergies = input.allergies?.length ? input.allergies.join(", ") : "ei ilmoitettu";
    const dislikes = input.dislikes || "ei ilmoitettu";
    return `Luo suomenkielinen 7 päivän pitkäikäisyyttä tukeva ruokalista. Tavoitekalorit: ${input.calories} kcal/vrk, proteiini: ${input.protein} g, rasva: ${input.fats} g, hiilihydraatit: ${input.carbs} g. Ruokavalio: ${input.diet}. Allergeenit, joita EI SAA käyttää: ${allergies}. Muut vältettävät ruoat: ${dislikes}. Tarkista jokainen ateria ja ostoslistan tuote allergeenien varalta; tekoälyn vastaus on aina käyttäjän tarkistettava. Painota polyfenoleja, omega-3-rasvahappoja ja sulforafaania. Sisällytä aterioihin kellonajat ja annoskoot sekä arvio päivän energiasta ja proteiinista. Älä lupaa sairauksien hoitoa tai ikääntymisen kääntämistä. Palauta VAIN puhdas JSON-objekti täsmälleen muodossa {"days":[{"day":"Maanantai","meals":""},{"day":"Tiistai","meals":""},{"day":"Keskiviikko","meals":""},{"day":"Torstai","meals":""},{"day":"Perjantai","meals":""},{"day":"Lauantai","meals":""},{"day":"Sunnuntai","meals":""}],"shoppingList":"..."}. Päivät ovat tässä järjestyksessä. Ostoslistassa on viikon tarvikkeet ja määrät.`;
}

export function createRateLimiter({ limit = 5, windowMs = 60_000 } = {}) {
    const buckets = new Map();

    return (key, now = Date.now()) => {
        let bucket = buckets.get(key);
        if (!bucket || now - bucket.startedAt >= windowMs) {
            bucket = { startedAt: now, count: 0 };
            buckets.set(key, bucket);
        }
        bucket.count += 1;

        if (buckets.size > 1000) {
            for (const [storedKey, storedBucket] of buckets) {
                if (now - storedBucket.startedAt >= windowMs) buckets.delete(storedKey);
            }
        }

        return bucket.count > limit;
    };
}

function sendJson(response, status, payload, headers = {}) {
    response.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        ...headers
    });
    response.end(JSON.stringify(payload));
}

function sendError(response, status, code, message, headers = {}) {
    sendJson(response, status, { code, message }, headers);
}

function httpError(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function inputValue(callback) {
    try {
        return callback();
    } catch (error) {
        throw httpError(400, error.message);
    }
}

function allowMethod(request, response, expected) {
    if (request.method === expected) return true;
    sendError(response, 405, "METHOD_NOT_ALLOWED", `Käytä ${expected}-metodia.`, { Allow: expected });
    return false;
}

async function readRawBody(request, maximumBytes) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let tooLarge = false;

        request.on("data", chunk => {
            if (tooLarge) return;
            size += chunk.length;
            if (size > maximumBytes) {
                tooLarge = true;
                chunks.length = 0;
                return;
            }
            chunks.push(chunk);
        });
        request.on("end", () => {
            if (tooLarge) {
                reject(httpError(413, "Pyynnön runko on liian suuri."));
                return;
            }
            resolve(Buffer.concat(chunks));
        });
        request.on("error", reject);
    });
}

async function readJsonBody(request, maximumBytes = MAX_BODY_BYTES) {
    const contentType = request.headers["content-type"] || "";
    if (!contentType.includes("application/json")) throw httpError(415, "Käytä Content-Type: application/json -otsikkoa.");
    const body = await readRawBody(request, maximumBytes);
    try {
        return JSON.parse(body.toString("utf8"));
    } catch {
        throw httpError(400, "Pyynnön runko ei ole kelvollista JSON:ia.");
    }
}

export function createAppServer({ database = openDatabase(), env = process.env, paddleClient = null, fetchImpl = fetch, now = () => Date.now() } = {}) {
    const paddle = paddleClient || createPaddleClient({
        apiKey: env.PADDLE_API_KEY,
        environment: env.PADDLE_ENV || "sandbox",
        fetchImpl
    });
    const billingConfigured = Boolean(env.PADDLE_API_KEY && env.PADDLE_PRICE_ID && env.PADDLE_WEBHOOK_SECRET);
    const secureCookies = cookiesAreSecure(env);
    const aiLimit = createRateLimiter({ limit: 5, windowMs: 60_000 });
    const authLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60_000 });
    const registerLimit = createRateLimiter({ limit: 5, windowMs: 60 * 60_000 });
    const syncLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });
    const webhookLimit = createRateLimiter({ limit: 60, windowMs: 60_000 });

    function clientKey(request) {
        return request.socket.remoteAddress || "unknown";
    }

    function sessionToken(request) {
        return parseCookies(request.headers.cookie).infi_session || null;
    }

    function currentUser(request, response) {
        const token = sessionToken(request);
        const userId = token ? database.getSessionUserId(hashToken(token), now()) : null;
        const user = userId ? database.getUserById(userId) : null;
        if (!user) {
            sendError(response, 401, "AUTH_REQUIRED", "Kirjaudu sisään jatkaaksesi.");
            return null;
        }
        return user;
    }

    function entitlement(userId) {
        return database.getEntitlement(userId, now());
    }

    function userPayload(user) {
        return serializeUser(user, entitlement(user.id));
    }

    function requirePro(user, response) {
        const access = entitlement(user.id);
        if (!access.pro) {
            sendError(response, 403, "PRO_REQUIRED", "Toiminto vaatii aktiivisen Pro-tilauksen.");
            return null;
        }
        return access;
    }

    function checkCsrf(request, response) {
        const cookies = parseCookies(request.headers.cookie);
        const header = request.headers["x-csrf-token"];
        if (!cookies.infi_csrf || !header || !safeEqual(cookies.infi_csrf, header)) {
            sendError(response, 403, "CSRF_FAILED", "Pyynnön CSRF-tunniste puuttuu tai on virheellinen.");
            return false;
        }
        return true;
    }

    function sessionCookie(token, maxAge) {
        return serializeCookie("infi_session", token, { maxAge, httpOnly: true, secure: secureCookies });
    }

    async function handleRegister(request, response) {
        if (!allowMethod(request, response, "POST") || !checkCsrf(request, response)) return;
        if (registerLimit(clientKey(request), now())) {
            sendError(response, 429, "RATE_LIMITED", "Liikaa rekisteröitymisyrityksiä. Yritä myöhemmin.");
            return;
        }
        const body = await readJsonBody(request);
        const email = inputValue(() => normalizeEmail(body.email));
        const password = inputValue(() => validatePassword(body.password));
        if (database.getUserByEmail(email)) {
            sendError(response, 409, "EMAIL_EXISTS", "Tällä sähköpostiosoitteella on jo tili.");
            return;
        }
        const passwordHash = await hashPassword(password);
        let userId;
        try {
            userId = database.createUser(email, passwordHash);
        } catch {
            sendError(response, 409, "EMAIL_EXISTS", "Tällä sähköpostiosoitteella on jo tili.");
            return;
        }
        const session = createSessionToken(now());
        database.createSession(session.tokenHash, userId, session.expiresAt, session.createdAt);
        const user = database.getUserById(userId);
        sendJson(response, 201, { user: userPayload(user) }, {
            "Set-Cookie": sessionCookie(session.token, Math.floor((session.expiresAt - now()) / 1000))
        });
    }

    async function handleLogin(request, response) {
        if (!allowMethod(request, response, "POST") || !checkCsrf(request, response)) return;
        if (authLimit(clientKey(request), now())) {
            sendError(response, 429, "RATE_LIMITED", "Liikaa kirjautumisyrityksiä. Yritä myöhemmin.");
            return;
        }
        const body = await readJsonBody(request);
        let email;
        try {
            email = normalizeEmail(body.email);
        } catch {
            sendError(response, 401, "INVALID_LOGIN", "Sähköposti tai salasana on virheellinen.");
            return;
        }
        const password = typeof body.password === "string" && body.password.length <= 128 ? body.password : "";
        const user = database.getUserByEmail(email);
        if (!await verifyLogin(password, user)) {
            sendError(response, 401, "INVALID_LOGIN", "Sähköposti tai salasana on virheellinen.");
            return;
        }
        const session = createSessionToken(now());
        database.createSession(session.tokenHash, user.id, session.expiresAt, session.createdAt);
        sendJson(response, 200, { user: userPayload(database.getUserById(user.id)) }, {
            "Set-Cookie": sessionCookie(session.token, Math.floor((session.expiresAt - now()) / 1000))
        });
    }

    async function handleLogout(request, response) {
        if (!allowMethod(request, response, "POST") || !checkCsrf(request, response)) return;
        const token = sessionToken(request);
        if (token) database.deleteSession(hashToken(token));
        sendJson(response, 200, { ok: true }, {
            "Set-Cookie": sessionCookie("", 0)
        });
    }

    async function handleMe(request, response) {
        if (request.method !== "GET") {
            sendError(response, 405, "METHOD_NOT_ALLOWED", "Käytä GET-metodia.");
            return;
        }
        const token = sessionToken(request);
        const userId = token ? database.getSessionUserId(hashToken(token), now()) : null;
        const user = userId ? database.getUserById(userId) : null;
        sendJson(response, 200, { user: user ? userPayload(user) : null });
    }

    async function handleSync(request, response) {
        const user = currentUser(request, response);
        if (!user || !requirePro(user, response)) return;

        if (request.method === "GET") {
            const saved = database.getUserData(user.id);
            sendJson(response, 200, { data: saved?.data || null, updatedAt: saved?.updatedAt || null });
            return;
        }
        if (request.method === "DELETE") {
            if (!checkCsrf(request, response)) return;
            database.deleteUserData(user.id);
            sendJson(response, 200, { ok: true });
            return;
        }
        if (!allowMethod(request, response, "PUT") || !checkCsrf(request, response)) return;
        if (syncLimit(clientKey(request), now())) {
            sendError(response, 429, "RATE_LIMITED", "Liikaa synkronointipyyntöjä.");
            return;
        }
        const body = await readJsonBody(request, MAX_SYNC_BYTES);
        if (!Number.isSafeInteger(body.updatedAt) || body.updatedAt < 0 || body.updatedAt > now() + 300_000) {
            throw httpError(400, "Synkronoinnin aikaleima on virheellinen.");
        }
        const data = inputValue(() => validateSyncPayload(body.data));
        inputValue(() => validateCalendarTasks(data.calendarTasks));
        database.saveUserData(user.id, data, body.updatedAt);
        sendJson(response, 200, { ok: true, updatedAt: body.updatedAt });
    }

    async function handleCheckout(request, response) {
        if (!allowMethod(request, response, "POST") || !checkCsrf(request, response)) return;
        const user = currentUser(request, response);
        if (!user) return;
        if (!billingConfigured) {
            sendError(response, 503, "BILLING_NOT_CONFIGURED", "Maksuja ei ole määritetty palvelimelle.");
            return;
        }
        if (entitlement(user.id).pro) {
            sendError(response, 409, "ALREADY_PRO", "Pro-tilaus on jo aktiivinen.");
            return;
        }
        try {
            const checkout = await paddle.createCheckout({ priceId: env.PADDLE_PRICE_ID, userId: user.id });
            sendJson(response, 200, checkout);
        } catch {
            sendError(response, 502, "CHECKOUT_FAILED", "Paddle-checkoutin luonti epäonnistui.");
        }
    }

    async function handlePortal(request, response) {
        if (!allowMethod(request, response, "POST") || !checkCsrf(request, response)) return;
        const user = currentUser(request, response);
        if (!user) return;
        if (!billingConfigured) {
            sendError(response, 503, "BILLING_NOT_CONFIGURED", "Maksuja ei ole määritetty palvelimelle.");
            return;
        }
        const subscription = database.getSubscription(user.id);
        if (!subscription?.paddle_subscription_id) {
            sendError(response, 404, "SUBSCRIPTION_NOT_FOUND", "Hallittavaa tilausta ei löytynyt.");
            return;
        }
        try {
            const portalUrl = await paddle.getPortalUrl(subscription.paddle_subscription_id);
            sendJson(response, 200, { portalUrl });
        } catch {
            sendError(response, 502, "PORTAL_FAILED", "Tilauksen hallintaosoitteen haku epäonnistui.");
        }
    }

    async function handlePaddleWebhook(request, response) {
        if (request.method !== "POST") {
            sendError(response, 405, "METHOD_NOT_ALLOWED", "Käytä POST-metodia.");
            return;
        }
        if (!env.PADDLE_WEBHOOK_SECRET) {
            sendError(response, 503, "WEBHOOK_NOT_CONFIGURED", "Webhookin salaisuutta ei ole määritetty.");
            return;
        }
        if (webhookLimit(clientKey(request), now())) {
            sendError(response, 429, "RATE_LIMITED", "Liikaa webhook-pyyntöjä.");
            return;
        }
        const rawBody = await readRawBody(request, MAX_WEBHOOK_BYTES);
        if (!verifyPaddleSignature(rawBody, request.headers["paddle-signature"], env.PADDLE_WEBHOOK_SECRET, Math.floor(now() / 1000))) {
            sendError(response, 401, "INVALID_SIGNATURE", "Webhookin allekirjoitus on virheellinen.");
            return;
        }
        let event;
        try {
            event = JSON.parse(rawBody.toString("utf8"));
        } catch {
            throw httpError(400, "Webhookin runko ei ole kelvollista JSON:ia.");
        }
        const result = inputValue(() => processPaddleWebhook(database, event, now()));
        sendJson(response, 200, { received: true, ...result });
    }

    async function handleMealPlan(request, response) {
        if (!allowMethod(request, response, "POST") || !checkCsrf(request, response)) return;
        if (aiLimit(clientKey(request), now())) {
            sendError(response, 429, "RATE_LIMITED", "Liikaa pyyntöjä. Yritä hetken kuluttua uudelleen.", { "Retry-After": "60" });
            return;
        }
        const body = await readJsonBody(request);
        const input = inputValue(() => validateMealPlanInput(body));
        if (input.allergies?.length || input.dislikes) {
            const user = currentUser(request, response);
            if (!user || !requirePro(user, response)) return;
        }
        if (!env.MISTRAL_API_KEY) {
            sendError(response, 503, "AI_NOT_CONFIGURED", "Tekoälypalvelua ei ole määritetty palvelimelle.");
            return;
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20_000);
        try {
            const upstream = await fetchImpl("https://api.mistral.ai/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${env.MISTRAL_API_KEY}`
                },
                body: JSON.stringify({
                    model: env.MISTRAL_MODEL || "mistral-large-latest",
                    messages: [
                        { role: "system", content: "Olet ravitsemustiedon avustaja. Anna yleistä tiedollista sisältöä etkä diagnooseja tai yksilöllisiä hoito-ohjeita." },
                        { role: "user", content: createMealPlanPrompt(input) }
                    ],
                    response_format: { type: "json_object" },
                    temperature: 0.4,
                    max_tokens: 4000
                }),
                signal: controller.signal
            });
            if (!upstream.ok) {
                sendError(response, 502, "AI_REQUEST_FAILED", "Tekoälypalvelun pyyntö epäonnistui.");
                return;
            }
            let data;
            try {
                data = await upstream.json();
            } catch {
                sendError(response, 502, "INVALID_AI_RESPONSE", "Tekoälypalvelun vastaus ei ollut kelvollista JSON:ia.");
                return;
            }
            const content = data?.choices?.[0]?.message?.content;
            if (typeof content !== "string") {
                sendError(response, 502, "INVALID_AI_RESPONSE", "Tekoälypalvelun vastauksesta puuttui sisältö.");
                return;
            }
            let plan;
            try {
                plan = validateMealPlan(JSON.parse(content));
            } catch {
                sendError(response, 502, "INVALID_AI_RESPONSE", "Tekoälypalvelun ruokalistan rakenne oli virheellinen.");
                return;
            }
            sendJson(response, 200, plan);
        } catch (error) {
            if (error.name === "AbortError") sendError(response, 504, "AI_TIMEOUT", "Tekoälypalvelun pyyntö aikakatkaistiin.");
            else sendError(response, 502, "AI_REQUEST_FAILED", "Yhteys tekoälypalveluun epäonnistui.");
        } finally {
            clearTimeout(timeout);
        }
    }

    async function handleProBootstrap(request, response) {
        if (!allowMethod(request, response, "GET")) return;
        const user = currentUser(request, response);
        if (!user || !requirePro(user, response)) return;
        const url = new URL(request.url, "http://localhost");
        const level = url.searchParams.get("level") || "aloittelija";
        const goal = url.searchParams.get("goal") || "kunto";
        const weeks = inputValue(() => Array.from({ length: 8 }, (_, index) => buildProgramWeek(index + 1, level, goal)));
        sendJson(response, 200, { weeks, monthlyTheme: getMonthlyTheme(new Date(now())) });
    }

    async function handleStatic(request, response, pathname) {
        const staticFile = STATIC_FILES.get(pathname);
        if (!staticFile || request.method !== "GET") {
            sendError(response, 404, "NOT_FOUND", "Sivua ei löytynyt.");
            return;
        }
        try {
            const content = await readFile(path.join(ROOT, staticFile.file));
            response.writeHead(200, {
                "Content-Type": staticFile.type,
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer"
            });
            response.end(content);
        } catch {
            sendError(response, 500, "STATIC_FILE_ERROR", "Sivuston tiedostoa ei voitu lukea.");
        }
    }

    const server = http.createServer(async (request, response) => {
        try {
            const url = new URL(request.url, "http://localhost");
            if (url.pathname === "/api/auth/csrf" && request.method === "GET") {
                const token = createCsrfToken();
                sendJson(response, 200, { token }, {
                    "Set-Cookie": serializeCookie("infi_csrf", token, { maxAge: 3600, secure: secureCookies })
                });
                return;
            }
            if (url.pathname === "/api/auth/register") return await handleRegister(request, response);
            if (url.pathname === "/api/auth/login") return await handleLogin(request, response);
            if (url.pathname === "/api/auth/logout") return await handleLogout(request, response);
            if (url.pathname === "/api/auth/me") return await handleMe(request, response);
            if (url.pathname === "/api/sync") return await handleSync(request, response);
            if (url.pathname === "/api/billing/checkout") return await handleCheckout(request, response);
            if (url.pathname === "/api/billing/portal") return await handlePortal(request, response);
            if (url.pathname === "/api/webhooks/paddle") return await handlePaddleWebhook(request, response);
            if (url.pathname === "/api/meal-plan") return await handleMealPlan(request, response);
            if (url.pathname === "/api/pro/bootstrap") return await handleProBootstrap(request, response);
            if (url.pathname === "/api/config" && request.method === "GET") {
                sendJson(response, 200, {
                    billingConfigured,
                    billingEnvironment: env.PADDLE_ENV || "sandbox",
                    priceLabel: env.PRO_PRICE_LABEL || "19 €/kk",
                    reminders: "browser-open-page"
                });
                return;
            }
            if (url.pathname.startsWith("/api/")) {
                sendError(response, 404, "NOT_FOUND", "API-päätepistettä ei löytynyt.");
                return;
            }
            await handleStatic(request, response, url.pathname);
        } catch (error) {
            if (response.headersSent) return;
            const status = error.statusCode || 500;
            sendError(response, status, status < 500 ? "INVALID_REQUEST" : "INTERNAL_ERROR", status < 500 ? error.message : "Palvelimella tapahtui virhe.");
        }
    });

    server.requestTimeout = 15_000;
    server.headersTimeout = 10_000;
    return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const database = openDatabase();
    const server = createAppServer({ database });
    const port = Number(process.env.PORT || 3000);
    const host = process.env.HOST || "127.0.0.1";
    server.listen(port, host, () => {
        console.log(`InfiCurrent kuuntelee osoitteessa http://${host}:${port}`);
    });
    const shutdown = () => server.close(() => {
        database.close();
        process.exit(0);
    });
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
}
