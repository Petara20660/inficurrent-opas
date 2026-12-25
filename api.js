let csrfToken = null;

export async function refreshCsrf() {
    const response = await fetch("/api/auth/csrf", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error("CSRF-tunnuksen haku epäonnistui.");
    const data = await response.json();
    csrfToken = data.token;
    return csrfToken;
}

async function request(path, options, allowRetry) {
    const method = (options.method || "GET").toUpperCase();
    const headers = new Headers(options.headers || {});
    const mutating = !["GET", "HEAD", "OPTIONS"].includes(method);

    if (mutating) {
        if (!csrfToken) await refreshCsrf();
        headers.set("X-CSRF-Token", csrfToken);
    }
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

    const response = await fetch(path, { ...options, method, headers, credentials: "same-origin" });
    if (allowRetry && mutating && response.status === 403) {
        const data = await response.clone().json().catch(() => null);
        if (data?.code === "CSRF_FAILED") {
            csrfToken = null;
            return request(path, options, false);
        }
    }
    return response;
}

export function apiFetch(path, options = {}) {
    return request(path, options, true);
}

export async function apiJson(path, options = {}) {
    const response = await apiFetch(path, options);
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const error = new Error(data?.message || `Palvelin vastasi tilakoodilla ${response.status}.`);
        error.code = data?.code;
        error.status = response.status;
        throw error;
    }
    return data;
}
