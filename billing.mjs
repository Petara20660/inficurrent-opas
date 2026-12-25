const SUBSCRIPTION_EVENTS = new Set([
    "subscription.created",
    "subscription.activated",
    "subscription.updated",
    "subscription.canceled",
    "subscription.past_due",
    "subscription.paused",
    "subscription.resumed"
]);

function parseDate(value) {
    if (value === null || value === undefined) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
}

export function processPaddleWebhook(database, event, now = Date.now()) {
    if (!event || typeof event !== "object" || typeof event.event_id !== "string" || !event.event_id || event.event_id.length > 200 || typeof event.event_type !== "string" || !event.data || typeof event.data !== "object") {
        throw new Error("Webhook-tapahtuman rakenne on virheellinen.");
    }

    const occurredAt = Date.parse(event.occurred_at);
    if (!Number.isFinite(occurredAt)) throw new Error("Webhook-tapahtuman aikaleima on virheellinen.");

    if (!SUBSCRIPTION_EVENTS.has(event.event_type)) {
        database.recordWebhookEvent(event.event_id, event.event_type, event.occurred_at, now);
        return { processed: false, ignored: true };
    }

    const paddleSubscriptionId = event.data.id;
    if (!/^sub_[a-z\d]{26}$/.test(paddleSubscriptionId || "")) throw new Error("Tilauksen tunniste on virheellinen.");

    const customUserId = Number(event.data.custom_data?.user_id);
    const userId = Number.isSafeInteger(customUserId) && customUserId > 0
        ? customUserId
        : database.findUserIdByPaddleSubscription(paddleSubscriptionId);

    if (!userId || !database.getUserById(userId)) {
        database.recordWebhookEvent(event.event_id, event.event_type, event.occurred_at, now);
        return { processed: false, ignored: true };
    }

    const status = event.data.status;
    if (typeof status !== "string" || !status || status.length > 50) throw new Error("Tilauksen tila on virheellinen.");
    const currentPeriodEnd = parseDate(event.data.current_billing_period?.ends ?? event.data.next_billed_at);

    database.upsertSubscription({
        userId,
        paddleSubscriptionId,
        status,
        currentPeriodEnd,
        updatedAt: now,
        eventOccurredAt: occurredAt
    });
    const firstProcessing = database.recordWebhookEvent(event.event_id, event.event_type, event.occurred_at, now);
    return { processed: true, duplicate: !firstProcessing, userId, status };
}
