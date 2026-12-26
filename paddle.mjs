import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyPaddleSignature(rawBody, signatureHeader, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 5) {
    if (!secret || !signatureHeader) return false;
    let timestamp = null;
    const signatures = [];

    for (const part of String(signatureHeader).split(";")) {
        const separator = part.indexOf("=");
        if (separator < 0) continue;
        const key = part.slice(0, separator);
        const value = part.slice(separator + 1);
        if (key === "ts") timestamp = value;
        if (key === "h1") signatures.push(value);
    }

    if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false;
    const eventTime = Number(timestamp);
    if (!Number.isSafeInteger(eventTime) || Math.abs(nowSeconds - eventTime) > toleranceSeconds) return false;

    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), "utf8");
    const signedPayload = Buffer.concat([Buffer.from(`${timestamp}:`, "utf8"), body]);
    const expected = createHmac("sha256", secret).update(signedPayload).digest();

    return signatures.some(signature => {
        if (!/^[a-f\d]{64}$/i.test(signature)) return false;
        const received = Buffer.from(signature, "hex");
        return received.length === expected.length && timingSafeEqual(received, expected);
    });
}

function assertHttpsUrl(value) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Paddle palautti virheellisen HTTPS-osoitteen.");
    return url.toString();
}

export function createPaddleClient({ apiKey, environment = "sandbox", fetchImpl = fetch, timeoutMs = 10_000 }) {
    if (environment !== "sandbox" && environment !== "production") throw new Error("PADDLE_ENV on oltava sandbox tai production.");
    const baseUrl = environment === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";

    async function request(pathname, options = {}) {
        if (!apiKey) throw new Error("Paddle API -avainta ei ole määritetty.");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetchImpl(`${baseUrl}${pathname}`, {
                method: options.method || "GET",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${apiKey}`,
                    ...options.headers
                },
                body: options.body ? JSON.stringify(options.body) : undefined,
                signal: controller.signal
            });
            const text = await response.text();
            let payload = null;
            try {
                payload = text ? JSON.parse(text) : null;
            } catch {
                payload = null;
            }
            if (!response.ok) {
                const error = new Error(`Paddle API vastasi tilakoodilla ${response.status}.`);
                error.statusCode = response.status;
                throw error;
            }
            return payload?.data || payload;
        } finally {
            clearTimeout(timeout);
        }
    }

    return {
        environment,
        async createCheckout({ priceId, userId }) {
            if (!/^pri_[a-z\d]{26}$/.test(priceId || "") || !Number.isSafeInteger(userId) || userId < 1) {
                throw new Error("Paddle-checkoutin tiedot ovat virheellisiä.");
            }
            const data = await request("/transactions", {
                method: "POST",
                body: {
                    items: [{ price_id: priceId, quantity: 1 }],
                    custom_data: { user_id: String(userId) }
                }
            });
            if (!data?.checkout?.url) throw new Error("Paddle ei palauttanut checkout-osoitetta.");
            return { transactionId: data.id, checkoutUrl: assertHttpsUrl(data.checkout.url) };
        },
        async getPortalUrl(subscriptionId) {
            if (!/^sub_[a-z\d]{26}$/.test(subscriptionId || "")) throw new Error("Tilauksen tunniste on virheellinen.");
            const data = await request(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
            const url = data?.management_urls?.view_subscription || data?.management_urls?.update_payment_method || data?.management_urls?.cancel;
            if (!url) throw new Error("Paddle ei palauttanut tilauksen hallintaosoitetta.");
            return assertHttpsUrl(url);
        }
    };
}
