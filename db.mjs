import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export function openDatabase(filePath = process.env.DATABASE_PATH || path.join(ROOT, "data", "inficurrent.db")) {
    if (filePath !== ":memory:") {
        mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
        process.umask(0o077);
    }

    const database = new DatabaseSync(filePath);
    if (filePath !== ":memory:") chmodSync(filePath, 0o600);
    database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    if (filePath !== ":memory:") database.exec("PRAGMA journal_mode = WAL;");
    database.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL COLLATE NOCASE UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
        CREATE TABLE IF NOT EXISTS user_data (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            data TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subscriptions (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            paddle_subscription_id TEXT UNIQUE,
            status TEXT NOT NULL,
            current_period_end INTEGER,
            updated_at INTEGER NOT NULL,
            event_occurred_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS webhook_events (
            event_id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            occurred_at TEXT NOT NULL,
            processed_at INTEGER NOT NULL
        );
        PRAGMA user_version = 1;
    `);

    return {
        createUser(email, passwordHash) {
            const result = database.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(email, passwordHash);
            return Number(result.lastInsertRowid);
        },
        getUserByEmail(email) {
            return database.prepare("SELECT id, email, password_hash, created_at FROM users WHERE email = ? COLLATE NOCASE").get(email) || null;
        },
        getUserById(userId) {
            const user = database.prepare("SELECT id, email, created_at FROM users WHERE id = ?").get(userId);
            if (!user) return null;
            const subscription = database.prepare("SELECT status, current_period_end FROM subscriptions WHERE user_id = ?").get(userId);
            return {
                id: user.id,
                email: user.email,
                createdAt: user.created_at,
                subscriptionStatus: subscription?.status || null,
                currentPeriodEnd: subscription?.current_period_end || null
            };
        },
        createSession(tokenHash, userId, expiresAt, createdAt) {
            database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(tokenHash, userId, expiresAt, createdAt);
        },
        getSessionUserId(tokenHash, now) {
            const session = database.prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?").get(tokenHash);
            if (!session) return null;
            if (session.expires_at <= now) {
                database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
                return null;
            }
            return session.user_id;
        },
        deleteSession(tokenHash) {
            database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
        },
        deleteExpiredSessions(now) {
            database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
        },
        getUserData(userId) {
            const row = database.prepare("SELECT data, updated_at FROM user_data WHERE user_id = ?").get(userId);
            if (!row) return null;
            return { data: JSON.parse(row.data), updatedAt: row.updated_at };
        },
        saveUserData(userId, data, updatedAt) {
            const serialized = JSON.stringify(data);
            database.prepare(`
                INSERT INTO user_data (user_id, data, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
                WHERE excluded.updated_at >= user_data.updated_at
            `).run(userId, serialized, updatedAt);
        },
        deleteUserData(userId) {
            database.prepare("DELETE FROM user_data WHERE user_id = ?").run(userId);
        },
        getEntitlement(userId, now) {
            const subscription = database.prepare("SELECT status, current_period_end FROM subscriptions WHERE user_id = ?").get(userId);
            if (!subscription) return { pro: false, status: null, currentPeriodEnd: null };
            const periodActive = !subscription.current_period_end || subscription.current_period_end > now;
            const pro = ["active", "trialing"].includes(subscription.status) && periodActive;
            return { pro, status: subscription.status, currentPeriodEnd: subscription.current_period_end };
        },
        getSubscription(userId) {
            return database.prepare("SELECT paddle_subscription_id, status, current_period_end FROM subscriptions WHERE user_id = ?").get(userId) || null;
        },
        findUserIdByPaddleSubscription(paddleSubscriptionId) {
            const row = database.prepare("SELECT user_id FROM subscriptions WHERE paddle_subscription_id = ?").get(paddleSubscriptionId);
            return row?.user_id || null;
        },
        upsertSubscription({ userId, paddleSubscriptionId, status, currentPeriodEnd, updatedAt, eventOccurredAt }) {
            database.prepare(`
                INSERT INTO subscriptions (
                    user_id, paddle_subscription_id, status, current_period_end, updated_at, event_occurred_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    paddle_subscription_id = excluded.paddle_subscription_id,
                    status = excluded.status,
                    current_period_end = excluded.current_period_end,
                    updated_at = excluded.updated_at,
                    event_occurred_at = excluded.event_occurred_at
                WHERE excluded.event_occurred_at >= subscriptions.event_occurred_at
            `).run(userId, paddleSubscriptionId, status, currentPeriodEnd, updatedAt, eventOccurredAt);
        },
        recordWebhookEvent(eventId, eventType, occurredAt, processedAt) {
            const result = database.prepare("INSERT OR IGNORE INTO webhook_events (event_id, event_type, occurred_at, processed_at) VALUES (?, ?, ?, ?)").run(eventId, eventType, occurredAt, processedAt);
            return Number(result.changes) === 1;
        },
        close() {
            database.close();
        }
    };
}
