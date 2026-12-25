interface KvNamespace {
  get(key: string, type?: "text"): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface SyncEnv {
  SHUATI_SYNC_KV?: KvNamespace;
}

interface PagesContext {
  request: Request;
  env: SyncEnv;
}

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Sync-Key",
  "Cache-Control": "no-store",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

async function resolveKvKey(request: Request): Promise<{ ok: true; key: string } | { ok: false; response: Response }> {
  const rawKey = (request.headers.get("X-Sync-Key") ?? "").trim();
  if (rawKey.length < 4 || rawKey.length > 128) {
    return {
      ok: false,
      response: jsonResponse({ error: "INVALID_KEY", message: "同步口令长度需在 4 到 128 个字符之间。" }, 400),
    };
  }
  const data = new TextEncoder().encode(`shuati-atlas-sync-v1:${rawKey}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { ok: true, key: `sync:${hex}` };
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { env, request } = context;
  if (!env.SHUATI_SYNC_KV) {
    return jsonResponse(
      {
        error: "KV_NOT_BOUND",
        message: "尚未在 Cloudflare Pages 绑定 SHUATI_SYNC_KV 命名空间。",
      },
      503,
    );
  }

  const resolved = await resolveKvKey(request);
  if (!resolved.ok) return resolved.response;

  const stored = await env.SHUATI_SYNC_KV.get(resolved.key, "text");
  if (!stored) {
    return jsonResponse({ exists: false, updatedAt: 0, payload: null });
  }

  try {
    const parsed = JSON.parse(stored) as { updatedAt?: number; payload?: unknown };
    return jsonResponse({
      exists: true,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
      payload: parsed.payload ?? null,
    });
  } catch {
    return jsonResponse({ exists: false, updatedAt: 0, payload: null });
  }
}

export async function onRequestPut(context: PagesContext): Promise<Response> {
  const { env, request } = context;
  if (!env.SHUATI_SYNC_KV) {
    return jsonResponse(
      {
        error: "KV_NOT_BOUND",
        message: "尚未在 Cloudflare Pages 绑定 SHUATI_SYNC_KV 命名空间。",
      },
      503,
    );
  }

  const resolved = await resolveKvKey(request);
  if (!resolved.ok) return resolved.response;

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "PAYLOAD_TOO_LARGE", message: "同步数据超过 2MB 上限。" }, 413);
  }

  let body: { payload?: unknown } | null = null;
  try {
    body = JSON.parse(text) as { payload?: unknown };
  } catch {
    return jsonResponse({ error: "INVALID_JSON", message: "请求体不是合法的 JSON。" }, 400);
  }

  const payload = body?.payload as { format?: unknown } | undefined;
  if (!payload || typeof payload !== "object" || payload.format !== "shuati-atlas-backup") {
    return jsonResponse({ error: "INVALID_PAYLOAD", message: "同步数据格式不正确。" }, 400);
  }

  const updatedAt = Date.now();
  await env.SHUATI_SYNC_KV.put(resolved.key, JSON.stringify({ updatedAt, payload }));

  return jsonResponse({ ok: true, updatedAt });
}
