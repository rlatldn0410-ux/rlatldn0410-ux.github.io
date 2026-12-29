/* 간병인 청구: 서버(Supabase) 연결. care.html, care-admin.html, reset.html이 함께 씁니다.
   store: { get, set } — 로그인 정보({ rt, uid, email })를 두는 곳 */
// 담당자 (화면에 이 순서로 나옵니다)
const CARE_STAFF = ["김용기", "김시우", "박도진", "정성호", "박지용", "김용강", "이지영", "권지영", "박동혁", "박건영", "신천용", "박대홍", "박종명", "장응일", "김경은", "정지원"];
// 신청하면 열리는 문자의 받는 사람. 평소에는 신청함(care-box)이 업무툴 직원 명단에서 자동으로 가져온 번호를 쓰고, 아래는 신청함에서 번호를 받지 못했을 때만 씁니다.
// 이 파일은 누구나 볼 수 있으니 공개해도 되는 번호만 적습니다. 없는 사람은 받는 사람이 빈칸으로 열립니다
// 예: { "홍길동": "010-0000-0000" }
const CARE_TEL = {
  "김용기": "010-8191-3784",
  "김시우": "010-5776-1106",
  "정성호": "010-8484-4235",
  "박지용": "010-7543-6728",
  "김용강": "010-9201-5018",
  "이지영": "010-9283-1604",
  "권지영": "010-2504-4448",
  "박건영": "010-5243-0324",
  "박대홍": "010-8050-3785",
};

// 신청함(구글 스크립트 웹 앱) 주소. care-box/의 안내대로 만든 주소를 넣으면 신청이 업무툴 목록에 바로 나옵니다. 비어 있으면 신청 파일을 카톡·문자로 보내는 방식입니다.
// 주소를 넣는 날 care.js의 AGREE_V도 그 날짜로 바꿉니다 (보관 안내 문구가 달라짐)
const CARE_BOX = "https://script.google.com/macros/s/AKfycbwLO92IKja0TQntnO0P0QY3UnPoeLKL-AfO9mF8d2bfyoBsck8hihmcvD7aiCdvAImk/exec";
// 요청 제한 시간. AbortSignal.timeout이 없는 오래된 휴대폰(iOS 15 등)에서도 됩니다
const limit = ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
const CareBox = (() => {
  const SAY = { login: "다시 로그인해 주세요.", not_member: "일반회원만 신청할 수 있습니다.", not_staff: "승인된 직원만 볼 수 있습니다.", too_many: "하루에 신청할 수 있는 횟수를 넘었습니다.", bad_data: "입력한 내용을 다시 확인해 주세요.", not_found: "신청 파일을 찾지 못했습니다.", social: "본인 확인을 마치지 못했습니다. 버튼을 다시 눌러 주세요.", social_off: "지금은 쓸 수 없는 가입 방법입니다. 다른 방법을 골라 주세요.", ticket: "확인한 지 오래되었습니다. 버튼을 다시 눌러 주세요.", already: "이미 처리된 요청입니다. 새로고침해 주세요." };
  let up;
  const net = async (url, opt) => (await fetch(url, { credentials: "omit", ...opt })).json();
  // 우리 신청함이 맞게 응답할 때만 개인정보를 보냅니다
  const info = fresh => { if (fresh) up = null; return up ||= !CARE_BOX ? Promise.resolve(null) : net(CARE_BOX, { signal: limit(15000) }).then(j => { if (j?.care !== 2) throw 0; return j; }).catch(() => { up = null; return null; }); };
  const ready = async () => !!await info();
  async function call(act, token, body) {
    if (!await ready()) throw { msg: "신청함에 연결하지 못했습니다." };
    let j; // 구글 스크립트는 글자(text/plain) 요청만 다른 사이트에서 받습니다
    try { j = await net(CARE_BOX, { method: "POST", body: JSON.stringify({ act, token, ...body }), signal: limit(90000) }); } catch { throw { msg: "신청함에 연결하지 못했습니다." }; }
    if (j.error) throw { code: j.error, why: j.why, msg: (SAY[j.error] || "신청함에서 처리하지 못했습니다.") + (j.why ? ` (${j.why})` : "") };
    return j;
  }
  // 업무툴 직원 명단의 담당자 번호를 신청함에 새로 적습니다 (관리자 로그인일 때만 됨). 실패해도 다음에 다시 하므로 조용히 넘어갑니다
  const sync = token => call("sync", token, { names: CARE_STAFF }).catch(() => null);
  return { ready, info, call, sync }; // info().social: 켜진 간편가입 { kakao: { id, open } }
})();
const CareApi = store => {
  const URL_ = "https://xcwcblnndpwzidnvlgev.supabase.co", KEY = "sb_publishable_bEbrgGLqGaLP3pSwN4aARA_dSYEvjqE";
  let at = "", exp = 0, renewing = null;
  const NOTICE = [
    [/PGRST202|Could not find the function/i, "가입·신청 기능을 준비하고 있습니다. 잠시 후 다시 이용해 주세요."],
    [/already registered|already exists/i, "이미 가입된 이메일입니다. 로그인해 주세요."],
    [/same_password|different from the old/i, "전에 쓰던 비밀번호와 다르게 정해 주세요."],
    [/email_send_rate_limit|only request this after/i, "메일 요청이 많습니다. 잠시 후 다시 시도해 주세요."],
    [/not.authorized|error sending/i, "지금은 메일을 보낼 수 없습니다. 천안지사(010-5776-1106)로 문의해 주세요."],
    [/Invalid login/i, "이메일 또는 비밀번호가 맞지 않습니다."],
    [/not confirmed/i, "가입할 때 받은 확인 메일의 링크를 먼저 눌러 주세요."],
    [/rate limit|too many requests/i, "요청이 많습니다. 잠시 후 다시 시도해 주세요."],
    [/password/i, "더 안전한 비밀번호로 정해 주세요. (8자 이상)"],
    [/invalid.*email|email.*invalid/i, "사용할 수 없는 이메일입니다."],
    [/not_member/, "일반회원만 신청할 수 있습니다."], [/not_admin/, "관리자만 할 수 있습니다."], [/not_staff/, "승인된 직원만 볼 수 있습니다."],
    [/bad_staff/, "담당자를 다시 선택해 주세요."], [/bad_files/, "첨부한 파일을 확인해 주세요."],
    [/too_many/, "하루에 신청할 수 있는 횟수를 넘었습니다."], [/bad_data/, "입력한 내용을 다시 확인해 주세요."],
    [/already/, "이미 처리된 신청입니다. 새로고침해 주세요."], [/bad_seal/, "인감 이미지를 확인해 주세요."],
  ];
  async function send(path, body, token, method = "POST") {
    let r, j = null;
    try {
      r = await fetch(URL_ + path, { method, headers: { apikey: KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: method === "GET" ? undefined : JSON.stringify(body || {}), signal: limit(60000) });
      const t = await r.text(); j = t ? JSON.parse(t) : null;
    } catch { throw { msg: "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요." }; }
    if (r.ok) return j;
    const raw = [j?.code, j?.error_code, j?.message, j?.msg, j?.error_description].filter(Boolean).join(" ");
    throw { status: r.status, msg: NOTICE.find(([re]) => re.test(raw))?.[1] || `처리하지 못했습니다. (${r.status})` };
  }
  function keep(j) {
    if (!j?.access_token) return false;
    at = j.access_token; exp = Date.now() + (j.expires_in || 3600) * 1000;
    const m = j.user?.user_metadata; // 간병인 회원만 가입 정보(meta)를 함께 둡니다
    store.set({ rt: j.refresh_token, uid: j.user?.id, email: j.user?.email, ...(m?.kind === "care" ? { meta: { name: m.name, birth: m.birth, phone: m.phone } } : {}) }); return true;
  }
  async function token() {
    if (at && Date.now() < exp - 60000) return at;
    const s = store.get(); if (!s?.rt) throw { login: true, msg: "로그인해 주세요." };
    // 갱신은 한 번만: 동시에 두 번 쓰면 로그인이 풀립니다
    renewing ||= send("/auth/v1/token?grant_type=refresh_token", { refresh_token: s.rt })
      .catch(e => { if (e.status) { store.set(null); throw { login: true, msg: "다시 로그인해 주세요." }; } throw e; })
      .then(keep).finally(() => { renewing = null; });
    await renewing; return at;
  }
  return {
    signedIn: () => !!store.get()?.rt,
    token,
    member: async () => { await token(); return store.get()?.meta || null; }, // 로그인이 살아 있는지 서버에 확인하고 가입 정보를 돌려줍니다
    rpc: async (fn, body) => send(`/rest/v1/rpc/${fn}`, body, await token()),
    // 업무툴 직원 명단의 이름과 휴대폰. 서버가 관리자에게만 전체를 보여 줍니다
    staffPhones: async () => send("/rest/v1/staff?select=name,phone&status=eq.approved", null, await token(), "GET"),
    enter: keep, // 간편가입: 신청함이 받아 온 로그인을 그대로 씁니다
    login: async (email, password) => keep(await send("/auth/v1/token?grant_type=password", { email, password })),
    async signup(email, password, data) {
      const j = await send("/auth/v1/signup", { email, password, data }), u = j?.user || j;
      if (!j?.access_token && Array.isArray(u?.identities) && !u.identities.length) throw { msg: "이미 가입된 이메일입니다. 로그인해 주세요." };
      return keep(j);
    },
    // 비밀번호 찾기(reset.html). 메일 속 링크를 누르면 back 주소로 돌아옵니다. back은 Supabase의 Redirect URLs에 있어야 합니다
    recover: (email, back) => send(`/auth/v1/recover?redirect_to=${encodeURIComponent(back)}`, { email }),
    setPassword: async password => send("/auth/v1/user", { password }, await token(), "PUT"),
    async logout() {
      try { if (at) await fetch(URL_ + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${at}` }, signal: limit(5000) }); } catch {}
      at = ""; store.set(null);
    },
  };
};
