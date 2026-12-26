import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createAppServer } from "../server.mjs";
import { openDatabase } from "../db.mjs";
import { createDefaultSyncData } from "../pro-shared.mjs";

const NOW = 1_000_000;
const PRICE_ID = `pri_${"b".repeat(26)}`;
const SUBSCRIPTION_ID = `sub_${"a".repeat(26)}`;
const WEBHOOK_SECRET = "http-test-webhook-secret";

async function startServer(t, envOverrides = {}) {
    const database = openDatabase(":memory:");
    const paddleCalls = [];
    const paddleClient = {
        async createCheckout(input) {
            paddleCalls.push({ type: "checkout", input });
            return { transactionId: "txn_test", checkoutUrl: "https://checkout.paddle.com/test" };
        },
        async getPortalUrl(subscriptionId) {
            paddleCalls.push({ type: "portal", subscriptionId });
            return "https://buyer-portal.paddle.com/test";
        }
    };
    const server = createAppServer({
        database,
        paddleClient,
        now: () => NOW,
        env: {
            NODE_ENV: "test",
            PADDLE_API_KEY: "test-api-key",
            PADDLE_PRICE_ID: PRICE_ID,
            PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
            PADDLE_ENV: "sandbox",
            PRO_PRICE_LABEL: "9 €/kk",
            ...envOverrides
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(async () => {
        await new Promise(resolve => {
            server.close(resolve);
            server.closeAllConnections();
        });
        database.close();
    });
    return { database, paddleCalls, base: `http://127.0.0.1:${server.address().port}` };
}

async function getCsrf(base) {
    const response = await fetch(`${base}/api/auth/csrf`);
    assert.equal(response.status, 200);
    const data = await response.json();
    return { token: data.token, cookie: response.headers.get("set-cookie").split(";")[0] };
}

async function register(base, email = "user@example.com", password = "correct-horse-battery-staple") {
    const csrf = await getCsrf(base);
    const response = await fetch(`${base}/api/auth/register`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf.token,
            Cookie: csrf.cookie
        },
        body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    return {
        response,
        data,
        csrf,
        session: response.headers.get("set-cookie")?.split(";")[0] || ""
    };
}

function headers(csrf, session, includeJson = true) {
    return {
        ...(includeJson ? { "Content-Type": "application/json" } : {}),
        "X-CSRF-Token": csrf.token,
        Cookie: `${csrf.cookie}; ${session}`
    };
}

function activate(database, userId, status = "active", subscriptionId = SUBSCRIPTION_ID) {
    database.upsertSubscription({
        userId,
        paddleSubscriptionId: subscriptionId,
        status,
        currentPeriodEnd: null,
        updatedAt: NOW,
        eventOccurredAt: NOW
    });
}

test("HTTP auth flow enforces CSRF and secure session cookies", async t => {
    const { base } = await startServer(t);
    const config = await (await fetch(`${base}/api/config`)).json();
    assert.equal(config.billingConfigured, true);
    assert.equal(config.priceLabel, "9 €/kk");

    const anonymous = await fetch(`${base}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "user@example.com", password: "correct-horse-battery-staple" })
    });
    assert.equal(anonymous.status, 403);

    const registered = await register(base);
    assert.equal(registered.response.status, 201);
    assert.equal(registered.data.user.pro, false);
    assert.match(registered.response.headers.get("set-cookie"), /HttpOnly/);
    assert.match(registered.response.headers.get("set-cookie"), /SameSite=Strict/);

    const me = await fetch(`${base}/api/auth/me`, { headers: { Cookie: registered.session } });
    assert.equal((await me.json()).user.email, "user@example.com");
    const sync = await fetch(`${base}/api/sync`, { headers: { Cookie: registered.session } });
    assert.equal(sync.status, 403);
    assert.equal((await sync.json()).code, "PRO_REQUIRED");

    const csrf = await getCsrf(base);
    const wrongLogin = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: headers(csrf, ""),
        body: JSON.stringify({ email: "user@example.com", password: "wrong-password" })
    });
    assert.equal(wrongLogin.status, 401);

    const login = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: headers(csrf, ""),
        body: JSON.stringify({ email: "user@example.com", password: "correct-horse-battery-staple" })
    });
    assert.equal(login.status, 200);
    const session = login.headers.get("set-cookie").split(";")[0];
    const logout = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: headers(csrf, session) });
    assert.equal(logout.status, 200);
    const afterLogout = await fetch(`${base}/api/auth/me`, { headers: { Cookie: session } });
    assert.equal((await afterLogout.json()).user, null);
});

test("HTTP sync is Pro-only and isolated per user", async t => {
    const { base, database } = await startServer(t);
    const first = await register(base, "first@example.com");
    activate(database, first.data.user.id);

    const empty = await fetch(`${base}/api/sync`, { headers: { Cookie: first.session } });
    assert.equal(empty.status, 200);
    assert.equal((await empty.json()).data, null);

    const payload = createDefaultSyncData();
    const saved = await fetch(`${base}/api/sync`, {
        method: "PUT",
        headers: headers(first.csrf, first.session),
        body: JSON.stringify({ data: payload, updatedAt: NOW })
    });
    assert.equal(saved.status, 200);
    const restored = await fetch(`${base}/api/sync`, { headers: { Cookie: first.session } });
    assert.deepEqual((await restored.json()).data, payload);
    const deleted = await fetch(`${base}/api/sync`, {
        method: "DELETE",
        headers: headers(first.csrf, first.session)
    });
    assert.equal(deleted.status, 200);
    const afterDelete = await fetch(`${base}/api/sync`, { headers: { Cookie: first.session } });
    assert.equal((await afterDelete.json()).data, null);

    const second = await register(base, "second@example.com");
    activate(database, second.data.user.id, "active", `sub_${"c".repeat(26)}`);
    const secondData = await fetch(`${base}/api/sync`, { headers: { Cookie: second.session } });
    assert.equal((await secondData.json()).data, null);
});

test("HTTP checkout and portal use the authenticated user and subscription", async t => {
    const { base, database, paddleCalls } = await startServer(t);
    const registered = await register(base);
    const userId = registered.data.user.id;

    const checkout = await fetch(`${base}/api/billing/checkout`, {
        method: "POST",
        headers: headers(registered.csrf, registered.session)
    });
    assert.equal(checkout.status, 200);
    assert.equal((await checkout.json()).checkoutUrl, "https://checkout.paddle.com/test");
    assert.deepEqual(paddleCalls[0].input, { priceId: PRICE_ID, userId });

    const missingPortal = await fetch(`${base}/api/billing/portal`, {
        method: "POST",
        headers: headers(registered.csrf, registered.session)
    });
    assert.equal(missingPortal.status, 404);

    activate(database, userId);
    const duplicate = await fetch(`${base}/api/billing/checkout`, {
        method: "POST",
        headers: headers(registered.csrf, registered.session)
    });
    assert.equal(duplicate.status, 409);
    const portal = await fetch(`${base}/api/billing/portal`, {
        method: "POST",
        headers: headers(registered.csrf, registered.session)
    });
    assert.equal(portal.status, 200);
    assert.equal((await portal.json()).portalUrl, "https://buyer-portal.paddle.com/test");
});

test("HTTP Paddle webhook verifies signature and activates Pro", async t => {
    const { base } = await startServer(t);
    const registered = await register(base);
    const event = {
        event_id: "evt_http_activated",
        event_type: "subscription.activated",
        occurred_at: new Date(NOW).toISOString(),
        data: {
            id: SUBSCRIPTION_ID,
            status: "active",
            custom_data: { user_id: String(registered.data.user.id) },
            current_billing_period: { ends: null }
        }
    };
    const raw = JSON.stringify(event);
    const timestamp = Math.floor(NOW / 1000);
    const signature = createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}:${raw}`).digest("hex");
    const webhook = await fetch(`${base}/api/webhooks/paddle`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Paddle-Signature": `ts=${timestamp};h1=${signature}` },
        body: raw
    });
    assert.equal(webhook.status, 200);
    assert.equal((await webhook.json()).processed, true);

    const me = await fetch(`${base}/api/auth/me`, { headers: { Cookie: registered.session } });
    assert.equal((await me.json()).user.pro, true);

    const invalid = await fetch(`${base}/api/webhooks/paddle`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Paddle-Signature": `ts=${timestamp};h1=${"0".repeat(64)}` },
        body: raw
    });
    assert.equal(invalid.status, 401);
});

test("HTTP Pro bootstrap requires entitlement and is not a static public file", async t => {
    const { base, database } = await startServer(t);
    const registered = await register(base);
    const locked = await fetch(`${base}/api/pro/bootstrap`, { headers: { Cookie: registered.session } });
    assert.equal(locked.status, 403);

    activate(database, registered.data.user.id);
    const response = await fetch(`${base}/api/pro/bootstrap?level=kokenut&goal=kunto`, { headers: { Cookie: registered.session } });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.weeks.length, 8);
    assert.equal(data.weeks[4].intervals, true);
    assert.equal(typeof data.monthlyTheme.title, "string");

    const staticContent = await fetch(`${base}/pro-content.mjs`);
    assert.equal(staticContent.status, 404);
});

test("HTTP meal plan requires CSRF and reports missing AI configuration", async t => {
    const { base } = await startServer(t, { MISTRAL_API_KEY: "" });
    const csrf = await getCsrf(base);
    const body = JSON.stringify({
        calories: 2400,
        protein: 120,
        fats: 85,
        carbs: 289,
        diet: "Kaikkiruokainen (Välimeri)"
    });
    const missingCsrf = await fetch(`${base}/api/meal-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body
    });
    assert.equal(missingCsrf.status, 403);

    const missingKey = await fetch(`${base}/api/meal-plan`, {
        method: "POST",
        headers: headers(csrf, ""),
        body
    });
    assert.equal(missingKey.status, 503);
    assert.equal((await missingKey.json()).code, "AI_NOT_CONFIGURED");

    const wrongMethod = await fetch(`${base}/api/meal-plan`);
    assert.equal(wrongMethod.status, 405);
});
