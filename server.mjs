import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateMealPlan } from "./app.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 16_384;
const DIETS = new Set(["Kaikkiruokainen (Välimeri)", "Pescovegetaarinen", "Vähähiilihydraattinen", "Kasvipohjainen"]);
const STATIC_FILES = new Map([
    ["/", { file: "index.html", type: "text/html; charset=utf-8" }],
    ["/index.html", { file: "index.html", type: "text/html; charset=utf-8" }],
    ["/app.js", { file: "app.js", type: "text/javascript; charset=utf-8" }]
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

    return normalized;
}

export function createMealPlanPrompt(value) {
    const input = validateMealPlanInput(value);
    return `Luo suomenkielinen 7 päivän pitkäikäisyyttä tukeva ruokalista. Tavoitekalorit: ${input.calories} kcal/vrk, proteiini: ${input.protein} g, rasva: ${input.fats} g, hiilihydraatit: ${input.carbs} g. Ruokavalio: ${input.diet}. Painota polyfenoleja, omega-3-rasvahappoja ja sulforafaania. Sisällytä aterioihin kellonajat ja annoskoot sekä arvio päivän energiasta ja proteiinista. Älä lupaa sairauksien hoitoa tai ikääntymisen kääntämistä. Palauta VAIN puhdas JSON-objekti täsmälleen muodossa {"days":[{"day":"Maanantai","meals":"..."},{"day":"Tiistai","meals":"..."},{"day":"Keskiviikko","meals":"..."},{"day":"Torstai","meals":"..."},{"day":"Perjantai","meals":"..."},{"day":"Lauantai","meals":"..."},{"day":"Sunnuntai","meals":"..."}],"shoppingList":"..."}. Päivät ovat tässä järjestyksessä. Ostoslistassa on viikon tarvikkeet ja määrät.`;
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

const isRateLimited = createRateLimiter();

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

async function readJsonBody(request) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let tooLarge = false;

        request.on("data", chunk => {
            if (tooLarge) return;
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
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
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
            } catch {
                reject(httpError(400, "Pyynnön runko ei ole kelvollista JSON:ia."));
            }
        });
        request.on("error", reject);
    });
}

async function handleApi(request, response) {
    if (request.method !== "POST") {
        sendError(response, 405, "METHOD_NOT_ALLOWED", "Käytä POST-metodia.", { Allow: "POST" });
        return;
    }

    if (isRateLimited(request.socket.remoteAddress || "unknown")) {
        sendError(response, 429, "RATE_LIMITED", "Liikaa pyyntöjä. Yritä hetken kuluttua uudelleen.", { "Retry-After": "60" });
        return;
    }

    let body;
    try {
        body = await readJsonBody(request);
    } catch (error) {
        sendError(response, error.statusCode || 400, "INVALID_JSON", error.message);
        return;
    }

    let input;
    try {
        input = validateMealPlanInput(body);
    } catch (error) {
        sendError(response, 400, "INVALID_REQUEST", error.message);
        return;
    }

    const apiKey = process.env.MISTRAL_API_KEY;
    if (!apiKey) {
        sendError(response, 503, "AI_NOT_CONFIGURED", "Tekoälypalvelua ei ole määritetty palvelimelle.");
        return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    try {
        const upstream = await fetch("https://api.mistral.ai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: process.env.MISTRAL_MODEL || "mistral-large-latest",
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
        if (error.name === "AbortError") {
            sendError(response, 504, "AI_TIMEOUT", "Tekoälypalvelun pyyntö aikakatkaistiin.");
        } else {
            sendError(response, 502, "AI_REQUEST_FAILED", "Yhteys tekoälypalveluun epäonnistui.");
        }
    } finally {
        clearTimeout(timeout);
    }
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

export const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/api/meal-plan") {
        await handleApi(request, response);
        return;
    }
    await handleStatic(request, response, url.pathname);
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const port = Number(process.env.PORT || 3000);
    const host = process.env.HOST || "127.0.0.1";
    server.listen(port, host, () => {
        console.log(`InfiCurrent kuuntelee osoitteessa http://${host}:${port}`);
    });
}
