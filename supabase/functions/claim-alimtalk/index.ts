// 보상관리 → 카카오 알림톡 자동 발송 (Supabase Edge Function: claim-alimtalk)
// 지사 카카오톡 채널 1개로, 어느 직원이 청구하든 같은 채널에서 고객 접수안내·담당자 전송완료 알림이 나갑니다.
// 발송 대행: 솔라피(SOLAPI) REST API v4. 키는 코드에 넣지 않고 Supabase Secrets에만 둡니다.
//
// 필요한 Secrets (Supabase 대시보드 → Edge Functions → Secrets)
//   SOLAPI_API_KEY, SOLAPI_API_SECRET   솔라피 [API Key 관리]에서 발급
//   SOLAPI_PFID                         솔라피에 연동한 카카오톡 채널의 pfId (KA01PF…)
//   ALIMTALK_TPL_CUSTOMER               고객 접수안내 템플릿 ID (KA01TP…)
//   ALIMTALK_TPL_STAFF                  담당자 전송완료 템플릿 ID (KA01TP…)
//   SOLAPI_FROM (선택)                  솔라피에 등록한 발신번호. 넣으면 카톡이 없는 고객에게 문자로 대신 보냄
// 함수 설정: Verify JWT 끔 (아래에서 업무툴 로그인으로 직접 확인)

const env = (k: string) => Deno.env.get(k) ?? "";
const ALLOW = ["https://insulawcheonan.com", "https://www.insulawcheonan.com", "https://rlatldn0410-ux.github.io"];

// 템플릿마다 쓰는 변수 (솔라피에 등록한 템플릿 문구의 #{…}와 같아야 합니다)
const TPL_VARS: Record<string, string[]> = {
  customer: ["고객명", "보험사", "전송일자", "콜센터", "담당자", "담당자연락처"],
  staff: ["담당자", "고객명", "보험사", "수신번호", "발신번호", "전송일시", "페이지수", "콜센터"],
};
const TPL_ENV: Record<string, string> = { customer: "ALIMTALK_TPL_CUSTOMER", staff: "ALIMTALK_TPL_STAFF" };

const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOW.includes(origin) ? origin : ALLOW[0],
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const reply = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const mobile = (v: unknown) => { const d = digits(v); return /^01\d{8,9}$/.test(d) ? d : ""; };
const text = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120);

// 솔라피 인증 헤더: HMAC-SHA256(secret, date + salt) → hex
export async function solapiAuth(apiKey: string, apiSecret: string, date = new Date().toISOString(), salt = crypto.randomUUID().replace(/-/g, "")) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(apiSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(date + salt)));
  const hex = Array.from(sig, b => b.toString(16).padStart(2, "0")).join("");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${hex}`;
}

export async function handle(req: Request): Promise<Response> {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return reply({ ok: false, error: "method" }, 405, h);

  const missing = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_PFID", "ALIMTALK_TPL_CUSTOMER", "ALIMTALK_TPL_STAFF"].filter(k => !env(k));
  if (missing.length) return reply({ ok: false, error: "not_configured", missing }, 503, h);

  // 1) 업무툴에 로그인한 '승인된 직원'만 보낼 수 있음 (업무툴과 같은 rpc/touch로 확인)
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") || env("SUPABASE_ANON_KEY");
  if (!/^Bearer\s+\S+$/.test(auth)) return reply({ ok: false, error: "login" }, 401, h);
  let me: { status?: string } | null = null;
  try {
    const t = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/touch`, {
      method: "POST", headers: { apikey, Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ v: "bosang" }),
    });
    if (t.ok) { const r = await t.json(); me = Array.isArray(r) ? r[0] : r; }
  } catch { /* 아래에서 거절 */ }
  if (!me || me.status !== "approved") return reply({ ok: false, error: "not_approved" }, 403, h);

  // 2) 받는 사람·변수 정리 (고객, 담당자 각 1건까지)
  let body: Record<string, { to?: string; vars?: Record<string, string> }>;
  try { body = await req.json(); } catch { return reply({ ok: false, error: "body" }, 400, h); }
  const from = digits(env("SOLAPI_FROM"));
  const kinds: string[] = [], messages: unknown[] = [], tos: string[] = [];
  for (const kind of ["customer", "staff"]) {
    const m = body?.[kind]; const to = mobile(m?.to);
    if (!to) continue;
    const variables = Object.fromEntries(TPL_VARS[kind].map(k => [`#{${k}}`, text(m?.vars?.[k]) || "-"]));
    messages.push({ to, ...(from ? { from } : {}), kakaoOptions: { pfId: env("SOLAPI_PFID"), templateId: env(TPL_ENV[kind]), variables, disableSms: !from } });
    kinds.push(kind); tos.push(to);
  }
  if (!messages.length) return reply({ ok: false, error: "no_recipient" }, 400, h);

  // 3) 솔라피로 발송
  let r: Response;
  try {
    r = await fetch("https://api.solapi.com/messages/v4/send-many/fast", {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
    });
  } catch { return reply({ ok: false, error: "solapi_network" }, 502, h); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return reply({ ok: false, error: "solapi", status: r.status, detail: text(out?.errorMessage || out?.message || out?.errorCode) }, 502, h);
  const failed = (out?.failedMessageList ?? []).map((f: { to?: string; statusCode?: string; statusMessage?: string }) => ({ to: f.to, code: f.statusCode, msg: text(f.statusMessage) }));
  const result = Object.fromEntries(kinds.map((k, i) => [k, failed.some((f: { to?: string }) => digits(f.to) === tos[i]) ? "failed" : "sent"]));
  return reply({ ok: Object.values(result).includes("sent"), result, failed, groupId: out?.groupInfo?.groupId ?? "" }, 200, h);
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(handle);
