/* 청구서 전달함 — PC에서 만든 청구서를 같은 계정으로 로그인한 내 휴대폰으로 보내 모바일팩스로 전송
   · 휴대폰마다 따로 만든 암호키로 잠가서 보냄(종단간 암호화): 서버(Supabase)에는 풀 수 없는 암호문만 저장
   · 휴대폰에서 팩스·알림을 보내면 그 기록이 PC 청구내역에 자동 반영
   · 24시간 지난 것은 자동 삭제 */
const HO = { items: [], keys: {}, skip: new Set(), done: new Set(), off: 0, busy: false, cur: null, swept: false };
const HO_CHUNK = 900000; // 한 번에 올리는 크기(글자 수)
const HO_URL = "https://supabase.com/dashboard/project/xcwcblnndpwzidnvlgev/sql/new";
const HO_SQL = `-- 보상관리 청구서 전달함 (PC → 내 휴대폰). 여러 번 실행해도 안전합니다.
create table if not exists public.bosang_inbox (
  uid uuid not null default auth.uid() references auth.users on delete cascade,
  box text not null,
  name text not null,
  part int not null default 0,
  parts int not null default 1,
  v text not null default '',
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (uid, box, name, part)
);
alter table public.bosang_inbox enable row level security;
grant select, insert, update, delete on public.bosang_inbox to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bosang_inbox' and policyname = 'bosang_inbox_own') then
    create policy bosang_inbox_own on public.bosang_inbox for all to authenticated
      using (uid = (select auth.uid())) with check (uid = (select auth.uid()));
  end if;
end $$;
create or replace function public.bosang_inbox_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create or replace trigger bosang_inbox_touch before insert or update on public.bosang_inbox
  for each row execute function public.bosang_inbox_touch();
notify pgrst, 'reload schema';
`;

/* ---------- 서버 (Supabase, 본인 것만 읽고 쓸 수 있음) ---------- */
async function hoApi(method, q = "", body, prefer) {
  const h = { apikey: ALIMTALK.key, Authorization: `Bearer ${await staffToken()}` };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (prefer) h.Prefer = prefer;
  const r = await fetch(`${ALIMTALK.sb}/rest/v1/bosang_inbox${q}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || `HTTP ${r.status}`); e.status = r.status; e.code = j.code || ""; throw e; }
  return method === "GET" ? r.json() : null;
}
const hoPut = rows => hoApi("POST", "", rows, "resolution=merge-duplicates,return=minimal");
const hoNotSetup = e => e.status === 404 || /^(PGRST20\d|PGRST106|42P01|42501)$/.test(e.code || "");
const hoQ = (k, v) => `${k}=eq.${encodeURIComponent(v)}`;

/* ---------- 암호화 ---------- */
const hoEnc = new TextEncoder(), hoDec = new TextDecoder(), HO_EC = { name: "ECDH", namedCurve: "P-256" };
const hoRnd = n => crypto.getRandomValues(new Uint8Array(n));
const hoB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const hoUnb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
async function hoKek(priv, pubJwk, salt, use) {
  const pub = await crypto.subtle.importKey("jwk", pubJwk, HO_EC, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, priv, 256);
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: hoEnc.encode("bosang-inbox-v1") }, hk, { name: "AES-GCM", length: 256 }, false, [use]);
}
// 청구서(내용+PDF)를 받을 휴대폰들의 공개키로 잠금
async function hoSeal(meta, pdf, devs) {
  const ck = hoRnd(32), iv = hoRnd(12), mb = hoEnc.encode(JSON.stringify(meta)), plain = new Uint8Array(4 + mb.length + pdf.length);
  new DataView(plain.buffer).setUint32(0, mb.length); plain.set(mb, 4); plain.set(pdf, 4 + mb.length);
  const key = await crypto.subtle.importKey("raw", ck, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const eph = await crypto.subtle.generateKey(HO_EC, true, ["deriveBits"]), to = [];
  for (const d of devs) {
    const salt = hoRnd(16), wiv = hoRnd(12), kek = await hoKek(eph.privateKey, d.pub, salt, "encrypt");
    to.push({ dev: d.dev, salt: hoB64(salt), iv: hoB64(wiv), wk: hoB64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: wiv }, kek, ck))) });
  }
  const head = { v: 1, epk: await crypto.subtle.exportKey("jwk", eph.publicKey), iv: hoB64(iv), to };
  return { body: JSON.stringify(head) + "\n" + hoB64(ct), k: hoB64(ck) };
}
async function hoUnseal(s, d) {
  const i = s.indexOf("\n"), h = JSON.parse(s.slice(0, i)), w = h.to.find(t => t.dev === d.dev); if (!w) return null; // 이 휴대폰 앞으로 온 것이 아님
  const kek = await hoKek(d.priv, h.epk, hoUnb64(w.salt), "decrypt");
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: hoUnb64(w.iv) }, kek, hoUnb64(w.wk));
  const ck = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: hoUnb64(h.iv) }, ck, hoUnb64(s.slice(i + 1))));
  const ml = new DataView(plain.buffer).getUint32(0);
  return { meta: JSON.parse(hoDec.decode(plain.subarray(4, 4 + ml))), pdf: plain.slice(4 + ml), ck };
}

/* ---------- 휴대폰: 기기 등록 (보상관리를 열면 자동, 하루 한 번) ---------- */
async function hoDevice() {
  let d = await DB.get("kv", "device");
  if (!d?.priv) {
    const k = await crypto.subtle.generateKey(HO_EC, false, ["deriveBits"]); // 개인키는 이 휴대폰 밖으로 꺼낼 수 없음
    d = { id: "device", dev: uid(), priv: k.privateKey, pub: await crypto.subtle.exportKey("jwk", k.publicKey), reg: "" };
    await DB.put("kv", d);
  }
  return d;
}
async function hoRegister() {
  const d = await hoDevice(), key = `${S.login.id}|${ymd()}`; if (d.reg === key) return d;
  const name = /iPhone|iPad/i.test(navigator.userAgent) ? "아이폰" : "안드로이드 휴대폰";
  await hoPut([{ box: "dev", name: d.dev, body: JSON.stringify({ dev: d.dev, pub: d.pub, name }) }]);
  d.reg = key; await DB.put("kv", d); return d;
}

/* ---------- PC: [📱 휴대폰 모바일팩스로 보내기] ---------- */
async function sendToPhone(to, from) {
  const c = S.claim; HO.cur = c.id; hoShow("busy");
  try {
    const now = Date.now();
    const devs = (await hoApi("GET", "?select=body,updated_at&box=eq.dev")).filter(r => now - Date.parse(r.updated_at) < 60 * 864e5).map(r => JSON.parse(r.body));
    // 등록된 휴대폰이 없거나 휴대폰 암호키가 바뀌어도 QR코드(열쇠 포함)로 열 수 있으므로 그대로 보냄
    const file = await pdfFile(), pages = S.pages.length;
    const { handoff, files, ...rest } = c; // 서명·첨부 원본은 빼고(청구서 PDF에 이미 들어 있음) 알림·기록에 필요한 것만
    const meta = { v: 1, claim: { ...rest, files: [], data: { ...c.data, sign: "" } }, to, from, pages, file: file.name, sentAt: ymdhms() };
    const s = await hoSeal(meta, new Uint8Array(await file.arrayBuffer()), devs), v = uid(), n = Math.ceil(s.body.length / HO_CHUNK);
    await hoApi("DELETE", `?box=eq.in&${hoQ("name", c.id)}`);
    for (let i = 0; i < n; i++) await hoPut([{ box: "in", name: c.id, part: i, parts: n, v, body: s.body.slice(i * HO_CHUNK, (i + 1) * HO_CHUNK) }]);
    const ins = S.insurers.find(i => i.id === c.insId); if (ins && !ins.fax) { ins.fax = to; saveIns(); }
    c.handoff = { at: ymdhms(), to: [...new Set(devs.map(d => d.name))], k: s.k, v: "", sv: v, faxed: "" };
    await logC(c, `내 휴대폰으로 보냄 (${to}, ${pages}장)`);
    hoShow("sent"); HO.off = 0;
  } catch (e) { console.warn(e); hoShow(hoNotSetup(e) ? "setup" : e.message === "login" ? "login" : "err", e); }
}
function hoShow(st, x) {
  const c = S.claims.find(k => k.id === HO.cur) || S.claim || {}, f = c.fax || {};
  const T = {
    busy: ["", "내 휴대폰으로 보내는 중…", ""],
    sent: ["", c.handoff?.to?.length ? `✓ 내 휴대폰(${c.handoff.to.join(", ")})으로 보냈습니다.` : "✓ 청구서를 올렸습니다. 휴대폰 카메라로 아래 QR코드를 찍으세요.",
      "<b>휴대폰 카메라로 아래 QR코드를 찍으면</b> 청구서가 바로 열립니다 → <b>[📠 모바일팩스로 보내기]</b> → [모바일팩스]<br><small>(휴대폰 보상관리 맨 위 「📥 PC에서 보낸 청구서」에도 뜹니다. 팩스를 보내면 이 PC 청구내역에 자동 기록 · 24시간 뒤 자동 삭제)</small>"],
    done: ["", `✓ 휴대폰에서 팩스를 보냈습니다 (${(f.at || "").slice(11, 16)})`, `수신 ${esc(f.to || "")} · ${f.pages || ""}장 — 청구내역에 기록했습니다.`],
    nodev: ["warn", "아직 연결된 휴대폰이 없습니다.",
      `휴대폰에서 <b>${esc(location.host)}</b> → 이 PC와 <b>같은 계정</b>으로 직원 로그인 → <b>보상관리</b>를 한 번 열어주세요. 자동으로 연결됩니다.<br>그다음 여기서 <b>[다시 보내기]</b>`],
    setup: isAdmin() ? ["warn", "처음 한 번만 서버 설정이 필요합니다 (관리자, 1분).",
      "① 아래 <b>[설정 문장 복사 · Supabase 열기]</b><br>② 열린 화면 빈칸에 붙여넣기(Ctrl+V) → 오른쪽 아래 <b>[Run]</b><br>③ 여기서 <b>[다시 보내기]</b> — 이후 직원들은 로그인만 하면 바로 사용합니다"]
      : ["warn", "아직 관리자 서버 설정 전입니다.", "지사장님(관리자)이 설정을 마치면 바로 사용할 수 있습니다. 지금은 <b>휴대폰에서 보상관리</b>로 청구서를 만들어 모바일팩스로 보내세요."],
    login: ["warn", "업무툴 로그인이 만료되었습니다.", "홈페이지에서 다시 로그인한 뒤 <b>[다시 보내기]</b>를 누르세요."],
    err: ["warn", "보내지 못했습니다.", `인터넷 연결을 확인하고 <b>[다시 보내기]</b>를 누르세요. <small>(${esc(String(x?.message || x || ""))})</small>`],
  }[st];
  $("#hoSt").className = "mf-st" + (T[0] ? " " + T[0] : ""); $("#hoSt").textContent = T[1]; $("#hoTxt").innerHTML = T[2]; $("#hoTxt").hidden = !T[2];
  $("#hoSetup").hidden = st !== "setup" || !isAdmin(); $("#hoRetry").hidden = !["nodev", "setup", "login", "err"].includes(st) || (st === "setup" && !isAdmin()); $("#hoGo").hidden = !["sent", "done"].includes(st);
  const qrEl = $("#hoQr"), link = st === "sent" && hoLink(c);
  qrEl.hidden = !link; qrEl.innerHTML = "";
  if (link) { try { const q = qrcode(0, "M"); q.addData(link); q.make(); qrEl.innerHTML = q.createSvgTag({ cellSize: 4, margin: 4, scalable: true }); } catch (e) { console.warn(e); qrEl.hidden = true; } }
  $("#hoClose").disabled = st === "busy";
  if (!$("#hoDlg").open) $("#hoDlg").showModal();
}
$("#hoClose").onclick = () => $("#hoDlg").close();
$("#hoRetry").onclick = () => { $("#hoDlg").close(); $("#mfaxBtn").click(); };
$("#hoGo").onclick = () => { $("#hoDlg").close(); if (S.claim?.id === HO.cur) $("#goClaims").click(); else showView("claims"); };
$("#hoSetup").onclick = async () => { await copy(HO_SQL); open(`${HO_URL}?content=${encodeURIComponent(HO_SQL)}`, "_blank"); };
$("#hoDlg").addEventListener("cancel", e => { if ($("#hoClose").disabled) e.preventDefault(); });

/* ---------- QR로 열기: PC 화면의 QR = 이 청구서 위치 + 암호를 푸는 열쇠 ----------
   열쇠는 주소의 # 뒤에만 있어 서버로 가지 않음. 휴대폰 등록 여부·휴대폰 암호키와 상관없이 열림 */
const hoLink = c => c?.handoff?.k && c.handoff.sv ? `${location.origin}${location.pathname}#ho=${[c.id, c.handoff.sv, c.handoff.k].map(encodeURIComponent).join("~")}` : "";
async function hoOpenLink(tok) {
  try { sessionStorage.removeItem("bj_ho"); } catch {}
  const [name, v, k] = tok.split("~").map(decodeURIComponent); if (!name || !v || !k) return;
  const tag = `${name}|${v}`;
  if (HO.items.some(x => x.tag === tag)) return hoFocus();
  toast("PC에서 보낸 청구서를 여는 중…");
  try {
    const ps = await hoApi("GET", `?select=part,parts,body&box=eq.in&${hoQ("name", name)}&${hoQ("v", v)}&order=part.asc`);
    if (!ps.length || ps.length !== ps[0].parts) return toast("청구서를 찾지 못했습니다 — 24시간이 지났거나 PC와 다른 계정입니다. PC에서 [📱 휴대폰 모바일팩스로 보내기]를 다시 누르세요.");
    const s = ps.map(p => p.body).join(""), i = s.indexOf("\n"), h = JSON.parse(s.slice(0, i));
    const ck = await crypto.subtle.importKey("raw", hoUnb64(k), "AES-GCM", false, ["encrypt", "decrypt"]);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: hoUnb64(h.iv) }, ck, hoUnb64(s.slice(i + 1))));
    const ml = new DataView(plain.buffer).getUint32(0);
    HO.skip.delete(tag); HO.done.delete(tag);
    HO.items.unshift({ tag, name, v, qr: true, tok, meta: JSON.parse(hoDec.decode(plain.subarray(4, 4 + ml))), pdf: plain.slice(4 + ml), ck });
    hoFocus(); toast("📥 PC에서 보낸 청구서를 열었습니다 → [📠 모바일팩스로 보내기]");
  } catch (e) {
    console.warn(e);
    toast(e.message === "login" ? "이 브라우저에서 직원 로그인이 필요합니다. 로그인 후 QR을 다시 찍으세요." : `청구서를 열지 못했습니다(${e.message}). PC에서 다시 보내고 새 QR을 찍으세요.`);
  }
}
function hoFocus() { renderInbox(); if (!$("#v-claim").classList.contains("on")) showView("claim"); scrollTo({ top: 0, behavior: "smooth" }); }

/* ---------- 휴대폰: 받은 청구서 ---------- */
async function hoPull(d) {
  const rows = await hoApi("GET", `?select=name,part,parts,v,updated_at&box=eq.in&updated_at=gt.${new Date(Date.now() - 864e5).toISOString()}&order=updated_at.desc`);
  const g = new Map(); for (const r of rows) { const t = `${r.name}|${r.v}`; g.set(t, [...(g.get(t) || []), r]); }
  const keep = [], added = [];
  for (const [tag, rs] of g) {
    if (rs.length !== rs[0].parts || HO.skip.has(tag) || HO.done.has(tag)) continue; // 아직 올리는 중 · 다른 휴대폰 앞 · 이미 보냄
    let it = HO.items.find(x => x.tag === tag);
    if (!it) {
      const [name, v] = tag.split("|");
      const ps = await hoApi("GET", `?select=part,body&box=eq.in&${hoQ("name", name)}&${hoQ("v", v)}&order=part.asc`);
      if (ps.length !== rs.length) continue;
      const r = await hoUnseal(ps.map(p => p.body).join(""), d).catch(e => (console.warn(e), null));
      if (!r) { HO.skip.add(tag); continue; }
      it = { tag, name, v, ...r }; added.push(it);
    }
    keep.push(it);
  }
  for (const x of HO.items) if (x.qr && !keep.includes(x) && !HO.done.has(x.tag)) keep.push(x); // QR로 연 것은 유지
  HO.locked = [...g.keys()].filter(t => HO.skip.has(t) && !HO.done.has(t) && !keep.some(x => x.tag === t)).length;
  HO.items = keep; renderInbox();
  if (added.length) {
    if (!$("#v-claim").classList.contains("on")) showView("claim");
    if (!S.claim) scrollTo({ top: 0, behavior: "smooth" });
    toast(`📥 PC에서 청구서 ${added.length}건이 왔습니다 → [📠 모바일팩스로 보내기]`);
  }
}
function renderInbox() {
  const el = $("#inbox"), list = HO.items.filter(x => !HO.done.has(x.tag)), lk = HO.locked || 0;
  el.hidden = !list.length && !lk; if (el.hidden) { el.innerHTML = ""; return; }
  const lockMsg = lk ? `<p class="mf-st warn">PC에서 보낸 청구서 ${lk}건을 이 휴대폰에서 바로 열 수 없습니다 → <b>PC 화면에 뜬 QR코드를 휴대폰 카메라로 찍으세요.</b></p>` : "";
  el.innerHTML = `<h3>📥 PC에서 보낸 청구서 <small>${list.length}건</small></h3>` + lockMsg + list.map(x => { const m = x.meta, c = m.claim;
    return `<div class="ib-row"><div class="ib-t"><b>${esc(c.data.name)}</b> · ${esc(c.insName)} · ${m.pages}장<small>받는 팩스 ${esc(m.to)} · ${esc(m.sentAt.slice(5, 16))} 보냄</small></div>
      <button class="btn primary" data-ib="${esc(x.tag)}">📠 모바일팩스로 보내기</button><button type="button" class="link danger" data-ibdel="${esc(x.tag)}">삭제</button></div>`; }).join("");
  $$("#inbox [data-ib]").forEach(b => b.onclick = () => ibSend(HO.items.find(x => x.tag === b.dataset.ib)));
  $$("#inbox [data-ibdel]").forEach(b => b.onclick = () => ibDel(HO.items.find(x => x.tag === b.dataset.ibdel)));
}
const ibGone = it => { HO.done.add(it.tag); renderInbox(); hoApi("DELETE", `?box=eq.in&${hoQ("name", it.name)}&${hoQ("v", it.v)}`).catch(() => {}); };
async function ibSend(it) {
  if (!it) return;
  const m = it.meta, c = { ...m.claim, log: [...(m.claim.log || [])], remote: true };
  HO.keys[c.id] = it.ck; S.claim = c; S.ins = insById(c.insId);
  await shareFax(new File([it.pdf], m.file, { type: "application/pdf" }), m.to, m.from, m.pages, { tok: it.tok, onSent: () => ibGone(it) }); // 넘긴 뒤에만 받은 목록에서 지움
}
function ibDel(it) { if (it && confirm(`${it.meta.claim.data.name} · ${it.meta.claim.insName} 청구서를 받은 목록에서 지울까요?`)) ibGone(it); }

// 휴대폰에서 팩스·알림을 보낼 때마다 기록을 PC로 (같은 암호키로 잠가서)
async function hoAck(c) {
  const k = HO.keys[c.id]; if (!k) return;
  const iv = hoRnd(12), a = { id: c.id, status: c.status, fax: c.fax, notified: c.notified || {}, log: c.log.slice(-20) };
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, hoEnc.encode(JSON.stringify(a))));
  try { await hoPut([{ box: "ack", name: c.id, v: uid(), body: hoB64(iv) + "." + hoB64(ct) }]); }
  catch (e) { console.warn(e); toast("PC에 전송 기록을 알리지 못했습니다 — 인터넷 연결을 확인하세요"); }
}

/* ---------- PC: 휴대폰에서 보낸 결과 받아 청구내역에 반영 ---------- */
const hoPending = () => S.claims.filter(c => c.handoff?.k && Date.now() - Date.parse(c.handoff.at.replace(" ", "T")) < 864e5);
async function hoAcks(pend) {
  const rows = await hoApi("GET", `?select=name,v,body&box=eq.ack&name=in.(${pend.map(c => encodeURIComponent(c.id)).join(",")})`);
  for (const r of rows) {
    const c = pend.find(x => x.id === r.name); if (!c || c.handoff.v === r.v) continue;
    let a;
    try {
      const [iv, ct] = r.body.split("."), k = await crypto.subtle.importKey("raw", hoUnb64(c.handoff.k), "AES-GCM", false, ["decrypt"]);
      a = JSON.parse(hoDec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: hoUnb64(iv) }, k, hoUnb64(ct))));
    } catch (e) { console.warn(e); c.handoff.v = r.v; continue; } // 예전에 보낸 것의 기록
    const first = a.fax && !c.handoff.faxed;
    if (a.fax) { c.fax = a.fax; c.handoff.faxed = a.fax.at; }
    if (c.status === "작성" && a.status && a.status !== "작성") c.status = a.status;
    c.notified = { ...c.notified, ...a.notified };
    c.log.push(...(a.log || []).filter(l => !c.log.includes(l)));
    c.handoff.v = r.v; c.updated = ymdhms(); await saveClaim(c);
    if (first) toast(`📱 휴대폰에서 ${c.data.name} 고객님 ${c.insName} 팩스를 보냈습니다`);
    refreshNoti(c);
    if ($("#hoDlg").open && HO.cur === c.id && a.fax) hoShow("done");
  }
}

/* ---------- 자동 동기화: 화면을 보고 있는 동안 15초마다, 화면으로 돌아오면 바로 ---------- */
async function syncHandoff(force) {
  if (HO.busy || !S.login || document.hidden || (!force && Date.now() < HO.off)) return;
  const pend = hoPending(); if (!isMobile && !pend.length) return; // PC는 휴대폰으로 보낸 것이 있을 때만
  HO.busy = true;
  try {
    if (isMobile) await hoPull(await hoRegister());
    if (pend.length) await hoAcks(pend);
    if (!HO.swept) { HO.swept = true; hoApi("DELETE", `?box=in.(in,ack)&updated_at=lt.${new Date(Date.now() - 864e5).toISOString()}`).catch(() => {}); }
    HO.off = 0;
  } catch (e) {
    const ns = hoNotSetup(e); HO.off = Date.now() + (ns ? 5 * 60e3 : e.message === "login" ? 10 * 60e3 : 30e3);
    if (!ns && e.message !== "login") console.warn(e);
  } finally { HO.busy = false; }
}
setInterval(() => syncHandoff(), 15000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncHandoff(true); });

// PC 화면: 팩스는 각자 휴대폰 모바일팩스(MMS)로 → PC는 내 휴대폰으로 보내기
if (!isMobile) {
  $("#mfaxBtn").textContent = "📱 휴대폰 모바일팩스로 보내기";
  $("#mfTip").innerHTML = "누르면 청구서가 <b>내 휴대폰</b>으로 갑니다(같은 계정 로그인) → 휴대폰에서 보상관리를 열고 <b>[📠 모바일팩스로 보내기]</b>. 전송 기록은 이 PC 청구내역에 자동 저장됩니다.";
}
