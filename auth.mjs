import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SCRYPT_OPTIONS = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function normalizeEmail(value) {
    if (typeof value !== "string") throw new Error("Anna kelvollinen sähköpostiosoite.");
    const email = value.trim().toLowerCase();
    if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Anna kelvollinen sähköpostiosoite.");
    }
    return email;
}

export function validatePassword(value) {
    if (typeof value !== "string" || value.length < 12 || value.length > 128) {
        throw new Error("Salasanan on oltava 12–128 merkkiä.");
    }
    return value;
}

export async function hashPassword(password) {
    const salt = randomBytes(16);
    const derived = await scryptAsync(password, salt, 64, SCRYPT_OPTIONS);
    return ["scrypt", SCRYPT_OPTIONS.N, SCRYPT_OPTIONS.r, SCRYPT_OPTIONS.p, salt.toString("base64"), Buffer.from(derived).toString("base64")].join("$");
}

export async function verifyPassword(password, stored) {
    try {
        const [algorithm, n, r, p, saltValue, hashValue] = String(stored).split("$");
        if (algorithm !== "scrypt") return false;
        const options = { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT_OPTIONS.maxmem };
        if (!options.N || !options.r || !options.p) return false;
        const derived = Buffer.from(await scryptAsync(password, Buffer.from(saltValue, "base64"), 64, options));
        const expected = Buffer.from(hashValue, "base64");
        return derived.length === expected.length && timingSafeEqual(derived, expected);
    } catch {
        return false;
    }
}

const DUMMY_PASSWORD_HASH = await hashPassword("dummy-password-for-timing");

export async function verifyLogin(password, user) {
    const valid = await verifyPassword(password, user?.password_hash || DUMMY_PASSWORD_HASH);
    return Boolean(user && valid);
}

export function hashToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

export function createSessionToken(now = Date.now()) {
    const token = randomBytes(32).toString("base64url");
    return { token, tokenHash: hashToken(token), expiresAt: now + SESSION_TTL_MS, createdAt: now };
}

export function createCsrfToken() {
    return randomBytes(32).toString("base64url");
}

export function safeEqual(left, right) {
    const leftBuffer = Buffer.from(String(left));
    const rightBuffer = Buffer.from(String(right));
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function parseCookies(header = "") {
    const cookies = {};
    for (const part of header.split(";")) {
        const separator = part.indexOf("=");
        if (separator < 0) continue;
        const name = part.slice(0, separator).trim();
        const value = part.slice(separator + 1).trim();
        if (!name) continue;
        try {
            cookies[name] = decodeURIComponent(value);
        } catch {
            cookies[name] = value;
        }
    }
    return cookies;
}

export function serializeCookie(name, value, { maxAge, httpOnly = false, secure = false } = {}) {
    const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "SameSite=Strict", `Max-Age=${maxAge}`];
    if (httpOnly) parts.push("HttpOnly");
    if (secure) parts.push("Secure");
    return parts.join("; ");
}

export function cookiesAreSecure(env = process.env) {
    return env.NODE_ENV === "production" || env.COOKIE_SECURE === "true";
}

export function serializeUser(user, entitlement) {
    return {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
        pro: entitlement.pro,
        subscriptionStatus: entitlement.status,
        currentPeriodEnd: entitlement.currentPeriodEnd
    };
}
