import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { openDatabase } from "../db.mjs";
import {
    createSessionToken,
    hashPassword,
    hashToken,
    normalizeEmail,
    validatePassword,
    verifyPassword
} from "../auth.mjs";
import { createPaddleClient, verifyPaddleSignature } from "../paddle.mjs";
import { processPaddleWebhook } from "../billing.mjs";
import {
    completeProgramWeek,
    createDefaultProgramState,
    createDefaultSyncData,
    getWeekKey,
    validateSyncPayload
} from "../pro-shared.mjs";
import { buildProgramWeek, getMonthlyTheme } from "../pro-content.mjs";
import { createMealPlanPrompt, validateMealPlanInput } from "../server.mjs";

const SUBSCRIPTION_ID = `sub_${"a".repeat(26)}`;
const PRICE_ID = `pri_${"b".repeat(26)}`;
const password = "correct-horse-battery-staple";

test("program contains eight weeks and adapts intensity to experience and goal", () => {
    for (let week = 1; week <= 8; week += 1) {
        const program = buildProgramWeek(week, "aloittelija", "kunto");
        assert.equal(program.week, week);
        assert.ok(program.tasks.length >= 6);
        assert.ok(program.nutrition.length > 10);
    }
    assert.equal(buildProgramWeek(5, "aloittelija", "kunto").intervals, false);
    assert.equal(buildProgramWeek(5, "kokenut", "kunto").intervals, true);
    assert.equal(buildProgramWeek(5, "kokenut", "palautuminen").intervals, false);
    assert.ok(buildProgramWeek(3, "aloittelija", "voima").strength >= 3);
});

test("program completion advances to the first incomplete week", () => {
    let state = createDefaultProgramState();
    state = { ...state, started: true };
    state = completeProgramWeek(state, 1);
    assert.equal(state.currentWeek, 2);
    assert.deepEqual(state.completed, [1]);
    for (let week = 2; week <= 8; week += 1) state = completeProgramWeek(state, week);
    assert.equal(state.completed.length, 8);
    assert.equal(state.currentWeek, 8);
});

test("monthly content rotates by calendar month", () => {
    assert.equal(getMonthlyTheme(new Date(2026, 0, 1)).title, "Uuden alun rutiinit");
    assert.equal(getMonthlyTheme(new Date(2026, 11, 1)).title, "Joulukuun yhteenveto");
});

test("ISO week key changes on Monday and across year boundaries", () => {
    assert.equal(getWeekKey(new Date(2024, 11, 29)), "2024-W52");
    assert.equal(getWeekKey(new Date(2024, 11, 30)), "2025-W01");
    assert.equal(getWeekKey(new Date(2021, 0, 1)), "2020-W53");
});

test("sync payload validates program, nutrition and settings", () => {
    const data = createDefaultSyncData();
    assert.deepEqual(validateSyncPayload(data), data);
    assert.throws(() => validateSyncPayload({
        ...data,
        nutrition: { allergies: ["tuntematon"], dislikes: "" }
    }), /allergeeni/);
    assert.throws(() => validateSyncPayload({ ...data, calendarTasks: Array(501).fill({}) }), /rakenne/);
});

test("password hashing verifies only the correct password", async () => {
    const stored = await hashPassword(password);
    assert.match(stored, /^scrypt\$/);
    assert.equal(await verifyPassword(password, stored), true);
    assert.equal(await verifyPassword("wrong-password", stored), false);
    assert.equal(normalizeEmail(" User@Example.COM "), "user@example.com");
    assert.throws(() => validatePassword("short"), /12–128/);
});

test("database isolates users, hashes session lookup and expires sessions", async t => {
    const database = openDatabase(":memory:");
    t.after(() => database.close());
    const stored = await hashPassword(password);
    const userId = database.createUser("user@example.com", stored);
    const otherId = database.createUser("other@example.com", stored);
    assert.equal(database.getUserByEmail("USER@example.com").id, userId);

    const session = createSessionToken(1000);
    database.createSession(session.tokenHash, userId, session.expiresAt, session.createdAt);
    assert.equal(database.getSessionUserId(hashToken(session.token), 1001), userId);
    assert.equal(database.getSessionUserId(session.token, 1001), null);
    assert.equal(database.getSessionUserId(hashToken(session.token), session.expiresAt), null);

    database.saveUserData(userId, createDefaultSyncData(), 100);
    assert.equal(database.getUserData(userId).updatedAt, 100);
    assert.equal(database.getUserData(otherId), null);
});

test("entitlement requires an active subscription and a valid period", t => {
    const database = openDatabase(":memory:");
    t.after(() => database.close());
    const userId = database.createUser("pro@example.com", "not-used");
    database.upsertSubscription({
        userId,
        paddleSubscriptionId: SUBSCRIPTION_ID,
        status: "active",
        currentPeriodEnd: 2000,
        updatedAt: 1000,
        eventOccurredAt: 1000
    });
    assert.equal(database.getEntitlement(userId, 1500).pro, true);
    assert.equal(database.getEntitlement(userId, 2000).pro, false);

    database.upsertSubscription({
        userId,
        paddleSubscriptionId: SUBSCRIPTION_ID,
        status: "past_due",
        currentPeriodEnd: null,
        updatedAt: 2000,
        eventOccurredAt: 2000
    });
    assert.equal(database.getEntitlement(userId, 2500).pro, false);
});

test("Paddle signature verifies raw body, timestamp and rotated signatures", () => {
    const secret = "test-webhook-secret";
    const body = Buffer.from('{"event_id":"evt_1"}');
    const timestamp = 1000;
    const signature = createHmac("sha256", secret).update(Buffer.concat([Buffer.from(`${timestamp}:`), body])).digest("hex");
    const header = `ts=${timestamp};h1=${signature}`;
    assert.equal(verifyPaddleSignature(body, header, secret, 1000), true);
    assert.equal(verifyPaddleSignature(body, header, secret, 1006), false);
    assert.equal(verifyPaddleSignature(Buffer.from("tampered"), header, secret, 1000), false);
    assert.equal(verifyPaddleSignature(body, `ts=${timestamp};h1=${"0".repeat(64)};h1=${signature}`, secret, 1000), true);
});

test("Paddle client creates checkout and portal requests without real network", async () => {
    const calls = [];
    const fetchImpl = async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith("/transactions")) {
            return new Response(JSON.stringify({ data: { id: "txn_test", checkout: { url: "https://checkout.paddle.com/test" } } }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: { management_urls: { view_subscription: "https://buyer-portal.paddle.com/test" } } }), { status: 200 });
    };
    const client = createPaddleClient({ apiKey: "test-api-key", environment: "sandbox", fetchImpl });
    const checkout = await client.createCheckout({ priceId: PRICE_ID, userId: 7 });
    assert.equal(checkout.checkoutUrl, "https://checkout.paddle.com/test");
    assert.match(calls[0].url, /^https:\/\/sandbox-api\.paddle\.com\/transactions$/);
    const body = JSON.parse(calls[0].options.body);
    assert.deepEqual(body.items, [{ price_id: PRICE_ID, quantity: 1 }]);
    assert.deepEqual(body.custom_data, { user_id: "7" });

    const portal = await client.getPortalUrl(SUBSCRIPTION_ID);
    assert.equal(portal, "https://buyer-portal.paddle.com/test");
    assert.match(calls[1].url, /\/subscriptions\/sub_/);
});

test("webhooks activate, deduplicate and cannot be overwritten by older events", t => {
    const database = openDatabase(":memory:");
    t.after(() => database.close());
    const userId = database.createUser("webhook@example.com", "not-used");
    const baseEvent = {
        event_id: "evt_activated",
        event_type: "subscription.activated",
        occurred_at: new Date(1000).toISOString(),
        data: {
            id: SUBSCRIPTION_ID,
            status: "active",
            custom_data: { user_id: String(userId) },
            current_billing_period: { ends: new Date(5000).toISOString() }
        }
    };
    assert.equal(processPaddleWebhook(database, baseEvent, 2000).processed, true);
    assert.equal(database.getEntitlement(userId, 2500).pro, true);
    assert.equal(processPaddleWebhook(database, baseEvent, 2000).duplicate, true);

    processPaddleWebhook(database, {
        ...baseEvent,
        event_id: "evt_canceled",
        event_type: "subscription.canceled",
        occurred_at: new Date(3000).toISOString(),
        data: { ...baseEvent.data, status: "canceled" }
    }, 3500);
    assert.equal(database.getEntitlement(userId, 3500).pro, false);

    processPaddleWebhook(database, {
        ...baseEvent,
        event_id: "evt_older",
        occurred_at: new Date(2500).toISOString()
    }, 4000);
    assert.equal(database.getEntitlement(userId, 4000).status, "canceled");
});

test("allergy and dislike values are included in the AI prompt", () => {
    const input = validateMealPlanInput({
        calories: 2400,
        protein: 120,
        fats: 85,
        carbs: 289,
        diet: "Kasvipohjainen",
        allergies: ["pähkinät", "soija"],
        dislikes: "sienet"
    });
    const prompt = createMealPlanPrompt(input);
    assert.match(prompt, /pähkinät, soija/);
    assert.match(prompt, /sienet/);
    assert.match(prompt, /EI SAA käyttää/);
});
