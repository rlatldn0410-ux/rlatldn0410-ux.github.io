/* 약관 비교 시작 화면: 직원 로그인(app.html과 같은 세션)을 확인하고 비공개 저장소에서 프로그램을 받아 엽니다.
   누구나 볼 수 있는 파일입니다. 홈페이지의 공개 키 말고는 아무것도 적지 마세요. */
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  if (!$("#old").hidden) return;
  const SB_URL = "https://xcwcblnndpwzidnvlgev.supabase.co", SB_KEY = "sb_publishable_bEbrgGLqGaLP3pSwN4aARA_dSYEvjqE";
  const STORE = "https://gnpbuoqcpwltbcvfudbr.supabase.co/functions/v1/yakgwan/";
  const BUCKET = "yakgwan";
  const json = t => { try { return JSON.parse(t || "null"); } catch { return null; } };

  /* ---------- 홈페이지 직원 로그인. 실제 권한은 서버 규칙이 확인합니다 ---------- */
  const box = () => localStorage.getItem("bj_keep") !== "0" ? localStorage : sessionStorage;
  const session = () => { const s = json(box().getItem("bj_sess")); return s?.rt && s?.uid ? s : null; };
  function staff() {
    try {
      const s = session(), c = json(localStorage.getItem("bj_me")), me = c?.me;
      if (!s || !me || c.uid !== s.uid || !["staff", "admin"].includes(me.role)) return null;
      if (me.org != null && (typeof me.org !== "string" || me.org.trimStart().startsWith("간병인 회원"))) return null;
      return { ...me, id: s.uid };
    } catch { return null; }
  }
  function post(path, body) {
    const lic = json(localStorage.getItem("bj_lic")) || {};
    const url = new URL(path, lic.sbUrl || SB_URL);
    if (url.origin === new URL(STORE).origin && url.origin !== new URL(SB_URL).origin) throw new Error("off");
    return fetch(url.href, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { apikey: lic.sbKey || SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  /* 서버는 지금 갱신 토큰(쓰면 새 것으로 바뀜)과 바로 앞 토큰(쓰면 지금 것을 다시 줌)만 받고, 더 오래된 것을 쓰면 홈페이지 로그인 전체를 끊습니다.
     app.html은 자기가 받은 토큰만 기억하므로 그사이에 우리가 두 번 바꾸면 안 됩니다. 그래서 바꿀 때 앞 토큰(from)을 적어 두고 다음부터는 그것을 씁니다.
     app.html이 갱신하면 bj_sess를 새로 써서 이 기록이 없어지고, 그때는 app.html도 지금 토큰을 갖고 있으니 다시 바꿔도 됩니다.
     access token은 이 화면의 메모리에만 둡니다. refused: 서버가 거절한 access token */
  let mine = null;
  const token = refused => navigator.locks.request(BUCKET, async () => {
    for (let s = session(), bad; s; s = session()) {
      if (mine?.uid === s.uid && mine.at !== refused && Date.now() < mine.exp - 60000) return mine.at;
      const sent = s.yg?.rt === s.rt && s.yg.from !== bad ? s.yg.from : s.rt;
      const r = await post("/auth/v1/token?grant_type=refresh_token", { refresh_token: sent });
      const j = await r.json().catch(() => null), now = session();
      if (now?.uid !== s.uid) break; // 그사이 로그아웃했거나 다른 직원이 로그인: 되살리지 않음
      if (j?.access_token) {
        if (j.user?.id && j.user.id !== s.uid) throw new Error("login");
        const rt = j.refresh_token;
        if (now.rt === s.rt) box().setItem("bj_sess", JSON.stringify({ ...now, rt, yg: { rt, from: sent } }));
        mine = { at: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: s.uid };
        return mine.at;
      }
      if (r.ok || r.status === 429 || r.status >= 500) throw new Error("off");
      if (now.rt === sent) break;
      bad = sent; // 앞 토큰은 하루 뒤 서버에서 지워집니다. 그때나 다른 화면이 먼저 갱신했을 때는 지금 값으로 다시
    }
    throw new Error("login");
  });

  /* ---------- 비공개 저장소 ---------- */
  async function get(path, refused, body, signal, uid) {
    const at = await token(refused), headers = { Authorization: `Bearer ${at}` };
    if (uid && (mine?.uid !== uid || staff()?.id !== uid)) throw new Error("login");
    const timeout = AbortSignal.timeout(60000);
    const r = await fetch(STORE + path, { headers, cache: "no-store", redirect: "error",
      ...(body !== undefined && { method: "POST", body }), signal: signal ? AbortSignal.any([timeout, signal]) : timeout });
    if (uid && staff()?.id !== uid) throw new Error("login");
    if (r.ok) return r;
    if (r.status === 401 && !refused) return get(path, at, body, signal, uid);
    if (r.status === 403) throw new Error("wait");
    if (uid && r.status !== 401) return r;
    throw new Error("off");
  }
  const current = async () => (await get("current.json")).json();
  // current.json 말고는 바뀌지 않는 파일이라 보관해 두고 씁니다. "로그인 유지"를 끈 PC에는 남기지 않습니다
  async function read(path) {
    const kept = localStorage.getItem("bj_keep") !== "0" ? await caches.open(BUCKET).catch(() => null) : null; // 보관할 수 없는 브라우저에서는 매번 받습니다
    let r = await kept?.match(path).catch(() => null);
    if (!r) {
      r = new Response(await (await get(path)).arrayBuffer());
      await kept?.put(path, r.clone()).catch(() => {}); // 공간이 모자라면 다음에 다시 받습니다
    }
    return path.endsWith(".gz") ? new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : r.arrayBuffer();
  }
  // 지난 버전 치우기. shortcut: 그 밖의 파일은 이 화면이 로그인 없이 열리거나 열린 채 로그아웃할 때만 지워집니다.
  // 다른 화면에서 로그아웃하면 다음에 이 화면을 열 때까지 PC에 남습니다. 용량이 문제가 되면 여기서 함께 지웁니다
  async function tidy(ids) {
    if (localStorage.getItem("bj_keep") === "0") return caches.delete(BUCKET);
    const kept = await caches.open(BUCKET);
    for (const q of await kept.keys()) {
      const [, kind, id] = q.url.match(/\/(app|data)\/([^/]+)\/[^/]+$/) || [];
      if (kind && id !== ids[kind]) await kept.delete(q);
    }
  }
  const forget = async () => caches.delete(BUCKET);

  /* ---------- 열기와 닫기 ---------- */
  const SAY = {
    login: "가입 승인된 직원만 이용할 수 있습니다.<br>직원 로그인 후 자동으로 이 화면으로 돌아옵니다.",
    wait: "아직 승인되지 않았거나 사용이 중지된 계정입니다.<br>지사 관리자에게 승인을 요청해 주세요.",
    off: "자료를 불러오지 못했습니다.<br>인터넷 연결을 확인하고 다시 시도해 주세요.",
  };
  const denied = e => e.message === "login" || e.message === "wait";
  function shut(e) {
    const off = !denied(e);
    if (off) console.warn(e); else forget().catch(() => {});
    $("#say").innerHTML = SAY[off ? "off" : e.message];
    $("#lockLogin").hidden = off; $("#again").hidden = !off;
  }
  // 쓰던 중에 로그인이 끝나면 새로 열어 프로그램을 통째로 치웁니다. 까닭은 새로 열린 화면이 알려 줍니다
  const end = () => forget().catch(() => {}).then(() => location.reload());

  async function start() {
    const me = staff();
    if (!me) throw new Error("login");
    if (me.status !== "approved") throw new Error("wait");
    const { app, data } = await current();
    const [css, js] = await Promise.all([read(`app/${app}/app.css`), read(`app/${app}/app.js`)]);
    const run = window.yakgwan = {
      user: { id: me.id, name: me.name || me.email || "" }, app, data,
      read: path => read(path).catch(e => { if (denied(e)) end(); throw e; }),
      post(path, body = "{}", signal) {
        if (!/^[a-z0-9_]+(?:\/[a-z0-9_]+)*$/.test(path)) throw new Error("off");
        return get("api/" + path, null, body, signal, me.id).catch(e => { if (denied(e)) end(); throw e; });
      },
      home() { location.href = "../app.html"; },
    };
    await import(URL.createObjectURL(new Blob([js], { type: "text/javascript" })));
    for (const id of ["#look", "#top", "#lock"]) $(id).remove(); // 이 화면의 모양이 프로그램에 섞이지 않게
    const style = document.createElement("style");
    style.textContent = new TextDecoder().decode(css); document.head.append(style);

    const same = () => { const now = staff(); return now?.id === me.id && now.status === "approved"; };
    let told = false; // 한 번 달라진 뒤에는 계속 알립니다: 받지 못했거나 처음 것으로 되돌린 경우에도 맞춰지게
    async function check() {
      if (!same()) return end();
      if (document.hidden) return; // 다시 보일 때 확인합니다
      try {
        const c = await current();
        told ||= c.app !== run.app || c.data !== run.data;
        if (told) dispatchEvent(new CustomEvent("yakgwan:update", { detail: { app: c.app, data: c.data } }));
      } catch (e) { if (denied(e)) end(); }
    }
    // Only current.json reveals a newly published result. Keep a single timer even after several uploads.
    let ticks = 0;
    setInterval(() => {
      if (run.waiting || ++ticks === 4) {
        ticks = 0;
        check();
      }
    }, 15000);
    addEventListener("online", check); document.addEventListener("visibilitychange", check);
    addEventListener("storage", () => { if (!same()) end(); });
    tidy({ app, data }).catch(() => {});
  }
  $("#lockLogin").onclick = () => { try { sessionStorage.setItem("bj_return", "yakgwan/"); } catch {} };
  $("#again").onclick = () => location.reload();
  start().catch(shut);
})();
