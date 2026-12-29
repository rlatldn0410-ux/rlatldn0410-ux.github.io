/* 보상관리 메인 — 모든 데이터는 이 브라우저(IndexedDB)에 저장 */
const ITEMS = ["입원", "통원", "수술", "진단", "장해", "사망", "실손의료비", "기타"];
const STATUS = ["작성", "전송완료", "심사중", "지급완료", "부지급"];
const S = { cfg: {}, staff: [], insurers: [], forms: new Set(), customers: [], claims: [],
  step: 0, cat: "son", ins: null, claim: null, files: [], pages: [], msg: "customer", custId: null };
let sig;

/* ---------- 로드 / 저장 ---------- */
async function load() {
  S.cfg = (await DB.get("kv", "cfg")) || { id: "cfg", me: "", kakaoKey: "", siteUrl: "", tpl: { ...DEFAULT_MSG } };
  S.cfg.tpl = { ...DEFAULT_MSG, ...S.cfg.tpl };
  for (const k in DEFAULT_MSG) { const t = S.cfg.tpl[k] || "";
    if (OLD_MSG_SIG[k]?.some(s => t.includes(s)) || (FIXED_MSG_SIG[k] && t.includes(FIXED_MSG_SIG[k]) && !t.includes("#{"))) S.cfg.tpl[k] = DEFAULT_MSG[k]; }
  S.staff = (await DB.get("kv", "staff"))?.list || [{ id: uid(), name: "000", phone: "", fax: "", ok: true }];
  const ov = (await DB.get("kv", "insurers"))?.map || {};
  // 직원이 저장한 값이 우선. 단, 비워 둔 칸은 새로 등록된 공식 번호로 채움
  S.insurers = INSURERS.map(i => { const o = { ...i }; for (const [k, v] of Object.entries(ov[i.id] || {})) if (v !== "" && v != null && !(STALE_NUM[i.id] || []).includes(v)) o[k] = v; return o; });
  S.forms = new Set((await DB.all("forms")).filter(f => f.pages?.length && !f.id.startsWith("builtin:")).map(f => f.id));
  try { S.builtin = (await (await fetch("forms/forms.json", { cache: "no-cache" })).json()).forms || {}; } catch { S.builtin = {}; }
  S.customers = await DB.all("customers"); S.claims = await DB.all("claims");
}
// 예전 기본값이 브라우저에 그대로 저장된 경우(직원이 바꾼 값이 아님) 새 공식 번호로 갱신
const STALE_NUM = { "삼성화재": ["0505-161-1166"], "메리츠화재": ["0505-021-3500"], "KB라이프생명": ["02-6220-9912"], "신한EZ손해보험": ["1544-9686"], "하나생명": ["02-3709-8628"] };
const saveCfg = () => DB.put("kv", S.cfg);
const saveStaff = () => DB.put("kv", { id: "staff", list: S.staff });
const saveIns = () => DB.put("kv", { id: "insurers", map: Object.fromEntries(S.insurers.map(i => [i.id, { fax: i.fax, mms: i.mms, call: i.call, callClaim: i.callClaim, group: i.group }])) });
const insById = id => S.insurers.find(i => i.id === id) || { id, name: id };
const hasOfficial = id => S.forms.has(id) || !!S.builtin?.[id];
// 사이트에 기본 등록된 보험사 공식 양식: PDF를 페이지 이미지로 바꿔 이 PC에 보관(다음부터 빠름)
async function builtinTpl(id) {
  const b = S.builtin[id]; if (!b) return null;
  const key = `builtin:${id}:${b.file || b.images.join(",")}`; let cached = await DB.get("forms", key);
  if (!cached) {
    const pages = [];
    if (b.images) for (const u of b.images) pages.push(await fileToDataUrl(await (await fetch(u)).blob())); // 미리 그려둔 양식 이미지
    else {
      const blob = await (await fetch(b.file)).blob();
      const all = await pdfToImages(new File([blob], "form.pdf", { type: "application/pdf" }), 2);
      for (const n of b.usePages || all.map((_, i) => i + 1)) pages.push(await toJpeg(all[n - 1], { max: 2000, q: 0.88 }));
    }
    cached = { id: key, pages }; await DB.put("forms", cached);
  }
  return { pages: cached.pages, fields: b.fields, builtin: true };
}
async function officialTpl(id) { return S.forms.has(id) ? await DB.get("forms", id) : await builtinTpl(id); }
const staffById = id => S.staff.find(s => s.id === id);
const me = () => staffById(S.cfg.me) || S.staff.find(s => s.ok);

/* ---------- 홈페이지 직원 로그인(app.html)과 같은 세션 사용: 승인된 직원만 ---------- */
function staffLogin() {
  const j = t => { try { return JSON.parse(t || "null"); } catch { return null; } };
  let sess = null, cached = null;
  try { sess = j((localStorage.getItem("bj_keep") !== "0" ? localStorage : sessionStorage).getItem("bj_sess")); cached = j(localStorage.getItem("bj_me")); } catch {}
  if (!sess?.rt || !sess?.uid || !cached?.me || cached.uid !== sess.uid) return null;
  return cached.me.status === "approved" ? cached.me : null;
}
function applyLogin(u) {
  S.login = u;
  S.staff = S.staff.filter(s => !(s.name === "000" && !s.phone && !s.fax)); // 처음 넣어둔 예시 직원 제거
  let st = S.staff.find(s => s.id === u.id);
  if (!st) { st = { id: u.id, name: "", phone: "", fax: "", ok: true }; S.staff.unshift(st); }
  st.name = u.name || u.email || "직원"; if (u.phone) st.phone = fmtPhone(u.phone); st.ok = true;
  S.cfg.me = u.id; saveStaff(); saveCfg();
  document.body.classList.toggle("admin", u.role === "admin");
}

/* ---------- 헤더 / 탭 ---------- */
function renderMe() {
  if (S.login) { const st = me(); $("#meBox").innerHTML = `<span>담당</span><b>${esc(st?.name || "")}</b>`; return; }
  const ok = S.staff.filter(s => s.ok);
  if (!ok.find(s => s.id === S.cfg.me)) S.cfg.me = ok[0]?.id || "";
  $("#meBox").innerHTML = ok.length ? `<span>담당</span><select id="meSel">${ok.map(s => `<option value="${s.id}" ${s.id === S.cfg.me ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`
    : `<span class="warn">승인 직원 없음</span>`;
  $("#meSel")?.addEventListener("change", e => { S.cfg.me = e.target.value; saveCfg(); });
}
const VIEWS = ["claim", "claims", "customers", "settings"];
function showView(v) {
  if (!VIEWS.includes(v)) v = "claim";
  if (location.hash !== "#" + v) history.replaceState(null, "", "#" + v);
  $$("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.view === v));
  $$(".view").forEach(s => s.classList.toggle("on", s.id === "v-" + v));
  ({ claims: renderClaims, customers: renderCustomers, settings: renderSettings })[v]?.();
  scrollTo({ top: 0 });
}
$$("#tabs button").forEach(b => b.onclick = () => showView(b.dataset.view));

function goStep(n) {
  S.step = n;
  $$("#v-claim .pane").forEach(p => p.classList.toggle("on", +p.dataset.pane === n));
  $$("#flow li").forEach((li, i) => { li.classList.toggle("on", i === n); li.classList.toggle("done", i < n); });
  if (n === 1) $("#fIns").textContent = S.ins.name;
  scrollTo({ top: 0, behavior: "smooth" });
}

/* ================= STEP 1 보험사 ================= */
function renderInsGrid() {
  const q = $("#insQ").value.trim();
  const list = S.insurers.filter(i => q ? i.name.toLowerCase().includes(q.toLowerCase()) : i.cats.includes(S.cat));
  $("#insGrid").innerHTML = list.map(i => `<button class="ins-card ${S.ins?.id === i.id ? "on" : ""}" data-id="${esc(i.id)}">
    ${monogram(i.name)}<span class="nm">${esc(i.name)}</span>
    <span class="bs">${i.fax ? '<span class="b fax">팩스</span>' : ""}${i.group ? '<span class="b grp">단체</span>' : ""}${hasOfficial(i.id) ? '<span class="b tpl">공식양식</span>' : ""}</span></button>`).join("")
    || `<p class="empty">검색 결과가 없습니다</p>`;
  $$(".ins-card").forEach(b => b.onclick = () => { S.ins = insById(b.dataset.id); goStep(1); });
}
$$("#catSeg button").forEach(b => b.onclick = () => { S.cat = b.dataset.cat; $$("#catSeg button").forEach(x => x.classList.toggle("on", x === b)); $("#insQ").value = ""; renderInsGrid(); });
$("#insQ").oninput = renderInsGrid;

/* ================= STEP 2 청구서 작성 ================= */
const F = $("#cf"), fv = n => F.elements[n]?.value.trim() ?? "";
const getTg = n => $(`.tg[data-name="${n}"] .on`)?.dataset.v;
function setTg(n, v) { $$(`.tg[data-name="${n}"] button`).forEach(b => b.classList.toggle("on", b.dataset.v === String(v))); syncTg(); }
function syncTg() {
  $$(".pOnly").forEach(e => e.hidden = getTg("pSame") === "1");
  $$(".bOnly").forEach(e => e.hidden = getTg("bSame") === "1");
  $$(".aOnly").forEach(e => e.hidden = getTg("acctMode") === "auto");
  const need = NEED_DOCS[getTg("accType")] || [];
  $("#needBox").innerHTML = `<b>📋 준비 서류</b> ${need.map(esc).join(" · ")} <small>(청구 금액·담보에 따라 추가될 수 있음)</small>`;
}
$$(".tg").forEach(t => t.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; e.preventDefault(); setTg(t.dataset.name, b.dataset.v); }));
$("#itemChips").innerHTML = ITEMS.map(t => `<button type="button" class="chip" data-v="${t}">${t}</button>`).join("");
$("#itemChips").onclick = e => e.target.closest(".chip")?.classList.toggle("on");
F.elements.bank.innerHTML = `<option value="">선택</option>` + BANKS.map(b => `<option>${b}</option>`).join("");
["phone", "pPhone", "bPhone"].forEach(n => F.elements[n].addEventListener("input", e => e.target.value = fmtPhone(e.target.value)));
["rrn1", "rrn2", "bRrn1", "bRrn2", "acct"].forEach(n => F.elements[n].addEventListener("input", e => e.target.value = e.target.value.replace(/\D/g, "")));
F.elements.rrn1.addEventListener("input", e => { if (e.target.value.length === 6) F.elements.rrn2.focus(); });
F.elements.bRrn1.addEventListener("input", e => { if (e.target.value.length === 6) F.elements.bRrn2.focus(); });
F.elements.accDesc.addEventListener("input", e => $("#descCnt").textContent = `${e.target.value.length}/100`);
$$("[data-eye]").forEach(b => b.onclick = () => { const i = F.elements[b.dataset.eye]; i.type = i.type === "password" ? "text" : "password"; b.textContent = i.type === "password" ? "보기" : "숨김"; });

// 고객 자동검색
F.elements.name.addEventListener("input", e => {
  const q = e.target.value.trim(); S.custId = null;
  const hits = q ? S.customers.filter(c => c.name.includes(q)).slice(0, 8) : [];
  $("#acList").innerHTML = hits.map(c => `<button type="button" data-id="${c.id}"><b>${esc(c.name)}</b> ${esc((c.rrn || "").slice(0, 6))} · ${esc(c.phone || "")}<small>${esc(c.addr || "")}</small></button>`).join("");
  $("#acList").classList.toggle("on", hits.length > 0);
});
$("#acList").onclick = e => { const b = e.target.closest("button"); if (!b) return; fillCustomer(S.customers.find(c => c.id === b.dataset.id)); $("#acList").classList.remove("on"); toast("저장된 고객 정보를 불러왔습니다"); };
document.addEventListener("click", e => { if (!e.target.closest(".ac")) $("#acList").classList.remove("on"); });

function fillCustomer(c) {
  if (!c) return; S.custId = c.id;
  const [r1, r2] = (c.rrn || "").split("-"), [b1, b2] = (c.bRrn || "").split("-");
  Object.entries({ name: c.name, rrn1: r1 || "", rrn2: r2 || "", phone: c.phone, job: c.job, addr: c.addr, addr2: c.addr2,
    pName: c.pName, pRel: c.pRel, pPhone: c.pPhone, bank: c.bank, acct: c.acct, holder: c.holder,
    bName: c.bName, bRrn1: b1 || "", bRrn2: b2 || "", bPhone: c.bPhone, bRel: c.bRel, bAddr: c.bAddr, nation: c.nation || "대한민국", email: c.email }).forEach(([k, v]) => F.elements[k].value = v || "");
  setTg("pSame", c.pSame === false ? 0 : 1); setTg("notify", c.notify || "planner"); setTg("acctMode", c.acctMode || "auto");
  setTg("bSame", c.bSame === false ? 0 : 1); setTg("owner", c.owner === "0" ? 0 : 1);
}

// 주소검색 (다음 우편번호 서비스 — 무료, 키 불필요)
$("#addrBtn").onclick = () => {
  const open = () => new daum.Postcode({ oncomplete: d => { F.elements.addr.value = `(${d.zonecode}) ${d.roadAddress || d.jibunAddress}${d.buildingName ? ` (${d.buildingName})` : ""}`; F.elements.addr2.focus(); } }).open();
  if (window.daum?.Postcode) return open();
  const s = document.createElement("script"); s.src = "https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
  s.onload = open; s.onerror = () => toast("주소검색을 불러오지 못했습니다. 직접 입력해 주세요."); document.head.appendChild(s);
};

// 서명
sig = signPad($("#sign"));
$("#signClr").onclick = () => sig.clear();
$("#signFile").onchange = async e => { const f = e.target.files[0]; if (f) await sig.load(await toJpeg(URL.createObjectURL(f), { max: 900 }), true); e.target.value = ""; };

// 첨부
async function addFiles(list) {
  const files = [...list]; if (!files.length) return;
  toast("서류 변환 중…");
  try { const pages = await filesToPages(files); S.files.push(...pages.slice(0, 50 - S.files.length)); if (S.files.length >= 50) toast("최대 50장까지 첨부됩니다"); }
  catch (err) { console.error(err); toast("파일을 읽지 못했습니다: " + err.message); }
  renderThumbs();
}
function renderThumbs() {
  $("#attCnt").textContent = `${S.files.length} / 50장`;
  $("#thumbs").innerHTML = S.files.map((u, i) => `<div class="th" draggable="true" data-i="${i}"><img src="${u}"><span>${i + 1}</span><button type="button" data-del="${i}">✕</button></div>`).join("");
}
$("#attFile").onchange = e => { addFiles(e.target.files); e.target.value = ""; };
const drop = $("#drop");
["dragover", "dragenter"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, () => drop.classList.remove("over")));
drop.addEventListener("drop", e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
$("#thumbs").onclick = e => {
  const d = e.target.closest("[data-del]"); if (d) { S.files.splice(+d.dataset.del, 1); return renderThumbs(); }
  const t = e.target.closest(".th"); if (t) preview(S.files[+t.dataset.i]);
};
// 첨부 순서 끌어서 바꾸기
let dragI = null;
$("#thumbs").addEventListener("dragstart", e => dragI = +e.target.closest(".th")?.dataset.i);
$("#thumbs").addEventListener("dragover", e => e.preventDefault());
$("#thumbs").addEventListener("drop", e => { e.preventDefault(); e.stopPropagation(); const t = e.target.closest(".th"); if (t == null || dragI == null) return;
  const [m] = S.files.splice(dragI, 1); S.files.splice(+t.dataset.i, 0, m); dragI = null; renderThumbs(); });
$("#attClr").onclick = () => { if (S.files.length && confirm("첨부서류를 모두 삭제할까요?")) { S.files = []; renderThumbs(); } };

// 동의
$("#agAll").onchange = e => $$(".ag").forEach(c => c.checked = e.target.checked);
$$(".ag").forEach(c => c.onchange = () => $("#agAll").checked = $$(".ag").every(x => x.checked));

function collect() {
  const rrn = fv("rrn1") && fv("rrn2") ? `${fv("rrn1")}-${fv("rrn2")}` : "";
  const g = fv("rrn2")[0], cent = "34780".includes(g) && g ? "20" : "19";
  const birth = fv("rrn1").length === 6 ? `${cent}${fv("rrn1").slice(0, 2)}-${fv("rrn1").slice(2, 4)}-${fv("rrn1").slice(4, 6)}` : "";
  return {
    name: fv("name"), rrn, birth, phone: fv("phone"), job: fv("job"), addr: fv("addr"), addr2: fv("addr2"),
    pSame: getTg("pSame") === "1", pName: fv("pName"), pRel: fv("pRel"), pPhone: fv("pPhone"), notify: getTg("notify"),
    bSame: getTg("bSame") === "1", bName: fv("bName"), bRrn: fv("bRrn1") && fv("bRrn2") ? `${fv("bRrn1")}-${fv("bRrn2")}` : "",
    bPhone: fv("bPhone"), bRel: fv("bRel"), bAddr: fv("bAddr"), owner: getTg("owner"), nation: fv("nation"), email: fv("email"),
    accType: getTg("accType"), accDate: fv("accDate"), hosp: fv("hosp"), accDesc: fv("accDesc"), diag: fv("diag"), claimKind: getTg("claimKind"),
    items: $$("#itemChips .on").map(c => c.dataset.v),
    acctMode: getTg("acctMode"), bank: fv("bank"), acct: fv("acct"), holder: fv("holder"), sign: sig.signed ? sig.url() : ""
  };
}
function validate(d) {
  const E = n => F.elements[n], out = [], miss = (msg, el) => out.push({ msg, el });
  if (!me()) miss("설정에서 승인된 직원을 먼저 등록하세요");
  if (!d.name) miss("피보험자 성명을 입력하세요", E("name"));
  if (!/^\d{6}-\d{7}$/.test(d.rrn)) miss("주민등록번호 13자리를 입력하세요", fv("rrn1").length === 6 ? E("rrn2") : E("rrn1"));
  if (!/^01\d-\d{3,4}-\d{4}$/.test(d.phone)) miss("휴대폰 번호를 확인하세요", E("phone"));
  if (!d.pSame && !d.pName) miss("계약자 성명을 입력하세요", E("pName"));
  if (!d.bSame && !d.bName) miss("수익자 성명을 입력하세요", E("bName"));
  if (!d.bSame && (fv("bRrn1") || fv("bRrn2")) && !/^\d{6}-\d{7}$/.test(d.bRrn)) miss("수익자 주민등록번호 13자리를 확인하세요", fv("bRrn1").length === 6 ? E("bRrn2") : E("bRrn1"));
  if (!d.nation) miss("국적을 입력하세요 (예: 대한민국)", E("nation"));
  if (!d.accDate) miss("진료(사고)일자를 입력하세요", E("accDate"));
  if (d.acctMode === "manual" && (!d.bank || !d.acct)) miss("은행과 계좌번호를 입력하세요", !d.bank ? E("bank") : E("acct"));
  if (!d.sign) miss("피보험자 서명이 필요합니다", $("#sign"));
  const ag = $$(".ag").find(c => !c.checked); if (ag) miss("필수 동의 항목에 모두 체크해 주세요", ag);
  return out;
}
// 빠진 칸으로 자동 이동: 빨간 테두리로 표시하고 첫 칸으로 스크롤·커서 이동
function showMissing(list) {
  $$(".miss").forEach(x => x.classList.remove("miss"));
  list.forEach(m => m.el && (m.el.closest(".ck") || m.el).classList.add("miss"));
  const first = list.find(m => m.el);
  toast(list[0].msg + (list.length > 1 ? ` (빠진 곳 ${list.length}군데)` : ""));
  if (!first) return;
  const box = first.el.closest(".ck") || first.el;
  box.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => { try { first.el.focus({ preventScroll: true }); } catch {} }, 350);
}
F.addEventListener("input", e => (e.target.closest(".ck") || e.target).classList.remove("miss"));
F.addEventListener("change", e => { (e.target.closest(".ck") || e.target).classList.remove("miss"); if (e.target.id === "agAll" && e.target.checked) $$(".ck.miss").forEach(x => x.classList.remove("miss")); });
$("#sign").addEventListener("pointerdown", () => $("#sign").classList.remove("miss"));

// 고객 자동 저장 (이름+주민번호 기준으로 갱신)
async function upsertCustomer(d) {
  let c = S.customers.find(x => x.id === S.custId) || S.customers.find(x => x.name === d.name && x.rrn === d.rrn);
  const { sign, items, accType, accDate, hosp, accDesc, diag, claimKind, ...person } = d;
  c = { ...(c || { id: uid(), created: ymdhms(), memo: "" }), ...person, updated: ymdhms() };
  await DB.put("customers", c);
  const i = S.customers.findIndex(x => x.id === c.id); i >= 0 ? S.customers[i] = c : S.customers.push(c);
  S.custId = c.id; return c;
}

$("#b2prev").onclick = () => goStep(0);
$("#chgIns").onclick = () => goStep(0);
$("#b2next").onclick = () => {
  const d = collect(), errs = validate(d); if (errs.length) return showMissing(errs);
  S.pend = d; fillOk(d); $("#okDlg").showModal();
};
// [보험금 청구 확인] — 피보험자명·주민번호·연락처·사고내용을 한 번 더 보여주고 [청구하기]
function fillOk(d) {
  const st = me() || {};
  $("#okName").textContent = d.name;
  const acc = [d.accType, d.accDate, d.diag || d.hosp].filter(Boolean).join(" · ") + (d.accDesc ? ` (${d.accDesc})` : "");
  const rows = [["보험사", S.ins.name], ["주민등록번호", d.rrn], ["연락처", d.phone], ["사고내용", acc], ["첨부서류", S.files.length ? `${S.files.length}장` : "없음 (청구서만)"]];
  $("#okDl").innerHTML = rows.map(([k, v]) => `<div><dt>- ${k}</dt><dd>${esc(v)}</dd></div>`).join("");
  $("#okNote").innerHTML = st.fax ? `※ 발신팩스(내 모바일팩스) <b>${esc(st.fax)}</b> 로 보냅니다. 번호는 <b>[설정]</b>에서 바꿀 수 있습니다.`
    : `※ <b>[설정]</b>에서 <b>개인 발신팩스번호(내 모바일팩스)</b>를 등록하실 수 있습니다. 다음 화면에서 바로 입력해도 됩니다.`;
}
$("#okEdit").onclick = () => $("#okDlg").close();
// 처리 중 진행바
function busy(pct, txt) {
  if (pct === false) { $("#busy").hidden = true; $("#busyBar").style.width = "0"; return; }
  $("#busy").hidden = false; $("#busyBar").style.width = pct + "%"; if (txt) $("#busyTxt").textContent = txt;
}
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
$("#okGo").onclick = async () => {
  const d = S.pend; if (!d) return; S.pend = null; $("#okDlg").close();
  busy(12, "청구서 접수 중..."); await tick();
  try {
    const cust = await upsertCustomer(d);
    const c = S.claim || { id: uid(), created: ymdhms(), status: "작성", log: [], notified: {} };
    Object.assign(c, { insId: S.ins.id, insName: S.ins.name, customerId: cust.id, staffId: c.staffId || me().id, data: d, files: [...S.files],
      scan: getTg("scan") === "1", cover: F.elements.cover.checked, updated: ymdhms() });
    if (!c.log.length) c.log.push(`${ymdhms()} 청구서 작성`);
    const isNew = !S.claims.some(x => x.id === c.id);
    S.claim = c; await saveClaim(c); S.lastId = c.id;
    await openSend(c);
    if (isNew) toast("청구내역에 자동 저장되었습니다");
  } catch (e) { console.error(e); toast("청구서 생성 오류: " + e.message); }
  busy(false);
};
async function saveClaim(c) { if (c.remote) return hoAck(c); // PC에서 넘어온 청구: 결과만 PC로 돌려보냄
  await DB.put("claims", c); const i = S.claims.findIndex(x => x.id === c.id); i >= 0 ? S.claims[i] = c : S.claims.push(c); }

/* ================= STEP 3 확인·전송 ================= */
async function buildPages(c) {
  const ins = insById(c.insId), st = staffById(c.staffId) || me();
  const tpl = await officialTpl(ins.id);
  const form = tpl ? await renderTemplate(tpl, c.data, st) : await renderStandard(c.data, ins, st);
  const att = c.scan ? await Promise.all(c.files.map(f => toJpeg(f, { scan: true }))) : c.files;
  const body = [...form, ...att];
  return c.cover ? [renderCover(c.data, ins, { ...st, fax: c.fax?.from || st?.fax }, body.length + 1), ...body] : body;
}
const localDT = (s = ymdhms()) => s.replace(" ", "T");
async function openSend(c) {
  S.claim = c; S.ins = insById(c.insId);
  busy(40, "청구서 작성 중..."); await tick();
  S.pages = await buildPages(c); S.pdfP = null; S.coverKey = null;
  busy(80, "청구서 제출 준비 중...");
  const st = staffById(c.staffId) || me();
  $("#sIns").textContent = c.insName; $("#sSub").textContent = `· ${c.data.name} · ${c.data.accType} ${c.data.accDate}`;
  $("#pgCnt").textContent = `총 ${S.pages.length}장`;
  const official = hasOfficial(c.insId); $("#noForm").hidden = official;
  if (!official) $("#noForm").innerHTML = `⚠ <b>${esc(c.insName)}</b> 공식 청구서 양식이 아직 등록되지 않아 <b>임시 청구서(공식 양식 아님)</b>로 만들었습니다. 보험사 공식 양식이 아니면 <b>접수되지 않을 수 있습니다.</b> [설정 &gt; 보험사 · 청구서 양식]에서 ${esc(c.insName)} 공식 양식을 등록한 뒤 다시 만드세요.`;
  renderPages(); $("#myFax").value = st?.fax || ""; $("#myFax").classList.remove("miss");
  const f = c.fax || {};
  $("#faxTo").value = (f.via === "팩스" && f.to) || S.ins.fax || ""; $("#faxTo").classList.remove("miss");
  setMsg("customer"); showSaved(c); renderInsNote();
  refreshCover(); await pdfFile().catch(() => {}); // [모바일팩스로 보내기]가 바로 되도록 PDF 미리 만들기
  busy(100, "완료"); await tick(); busy(false);
  goStep(2);
}
// 보험사 팩스 접수 유의사항 (예: DB손해보험 20시~08시 팩스접수 중단)
const insOff = id => { const n = INS_NOTE[id], h = new Date().getHours(); return !!n?.off && (h >= n.off[0] || h < n.off[1]); };
function renderInsNote() {
  const id = S.claim.insId, n = INS_NOTE[id], el = $("#insNote"); el.hidden = !n; if (!n) return;
  const off = insOff(id); el.classList.toggle("warn", off);
  el.innerHTML = off ? `⚠ <b>지금은 팩스 접수 중단 시간입니다.</b> ${esc(n.text)} ${pad(n.off[1])}시 이후에 보내세요.` : `※ ${esc(n.text)}`;
}
// 팩스표지의 수신팩스·발신팩스를 화면에 입력된 번호로 다시 그림 (표지 1장만, 바로 끝남)
function refreshCover() {
  const c = S.claim; if (!c?.cover || !S.pages.length) return;
  const ins = insById(c.insId), st = staffById(c.staffId) || me() || {};
  const to = $("#faxTo").value.trim() || ins.fax || "", from = $("#myFax").value.trim() || st.fax || "";
  const key = to + "|" + from; if (key === S.coverKey) return; S.coverKey = key;
  S.pages[0] = renderCover(c.data, { ...ins, fax: to }, { ...st, fax: from }, S.pages.length);
  S.pdfP = null; renderPages();
}
$("#faxTo").addEventListener("change", () => { refreshCover(); pdfFile().catch(() => {}); });
const renderPages = () => $("#pages").innerHTML = S.pages.map((u, i) => `<figure data-i="${i}"><img src="${u}"><figcaption>${i + 1}</figcaption></figure>`).join("");
// 내 모바일팩스 번호(발신팩스): 직원별로 한 번 저장 → 팩스표지·전송기록에 자동으로 들어감
$("#myFax").addEventListener("change", () => S.myFaxP = saveMyFax());
async function saveMyFax() {
  const v = $("#myFax").value.trim(), c = S.claim, st = staffById(c?.staffId) || me();
  if (!c || !st || !v || st.fax === v) return;
  st.fax = v; saveStaff();
  if (c.fax?.from && c.fax.via === "팩스") c.fax.from = v;
  toast("내 모바일팩스 번호를 저장했습니다");
  refreshCover(); pdfFile().catch(() => {});
}
$("#pages").onclick = e => { const f = e.target.closest("figure"); if (f) preview(S.pages[+f.dataset.i]); };
function preview(u) { $("#prevImg").src = u; $("#prevDlg").showModal(); }

const pdfName = c => `보험금청구_${c.data.name}_${c.insName}_${ymd()}.pdf`;
const pdfFile = () => S.pdfP ||= makePdf(S.pages).then(b => new File([b], pdfName(S.claim), { type: "application/pdf" }), e => { S.pdfP = null; throw e; });
$$("[data-copy]").forEach(b => b.onclick = e => { e.preventDefault(); copy($("#" + b.dataset.copy).value); });
["faxTo", "msgTo", "myFax"].forEach(id => $("#" + id).addEventListener("input", e => { e.target.value = fmtPhone(e.target.value); e.target.classList.remove("miss"); }));

// 모바일팩스(SK브로드밴드) 연동: [모바일팩스로 보내기] → 보험사 팩스번호 복사 + 청구서 PDF를 휴대폰 공유 목록으로 넘김
// → [모바일팩스] 선택 → 앱에 청구서가 첨부된 채로 열림 → 앱에서 [보내기] → 돌아와 [전송 완료]
// 받는 번호·내 모바일팩스 번호 확인 (빠졌으면 그 칸으로 이동)
// 가상팩스 발급이 필요한 보험사는 전송 전에 한 번 더 확인
function confirmVirtualFax(to) {
  const v = VFAX[S.ins.id]; if (!v) return Promise.resolve(true);
  $("#vfIns").textContent = S.ins.name; $("#vfTel").textContent = v.call; $("#vfCall").href = "tel:" + v.call.replace(/\D/g, "");
  $("#vfHow").textContent = v.how + (v.ars ? ` (ARS: ${v.ars})` : "");
  $("#vfTo").textContent = to;
  $("#vfExtra").textContent = [v.limit && `팩스 접수 한도: ${v.limit}`, v.valid && `번호 유효: ${v.valid}`, "※ 가상팩스번호는 보통 발급받은 당일·1회만 유효하니, 서류를 보내기 직전에 발급받으세요."].filter(Boolean).join(" · ");
  const chk = $("#vfOkChk"), go = $("#vfGo"), dlg = $("#vfDlg"); chk.checked = false; go.disabled = true;
  chk.onchange = () => go.disabled = !chk.checked;
  return new Promise(res => {
    const done = ok => { dlg.close(); res(ok); };
    go.onclick = () => done(true); $("#vfCancel").onclick = () => done(false); dlg.oncancel = () => res(false);
    dlg.showModal();
  });
}
async function faxReady() {
  const to = $("#faxTo").value.trim(), from = $("#myFax").value.trim();
  const need = (el, msg) => { el.classList.add("miss"); el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.focus(), 350); toast(msg); };
  if (!from) return need($("#myFax"), "내 모바일팩스 번호(발신팩스)를 먼저 입력하세요 — 한 번만 입력하면 기억합니다");
  if (!to) return need($("#faxTo"), VFAX[S.ins.id] ? `${S.ins.name}은(는) 가상팩스번호를 발급받아(☎ ${VFAX[S.ins.id].call}) 받는 팩스에 입력하세요` : `${S.ins.name} 수신팩스번호를 먼저 입력하세요`);
  await (S.myFaxP || saveMyFax()); S.myFaxP = null; refreshCover();
  if (!(await confirmVirtualFax(to))) return;
  return { to, from };
}
// 휴대폰: 모바일팩스로 공유 / PC: 내 휴대폰으로 보내기(청구서 전달함, handoff.js)
$("#mfaxBtn").onclick = async () => {
  const r = await faxReady(); if (!r) return;
  if (!isMobile) return sendToPhone(r.to, r.from);
  shareFax(await pdfFile(), r.to, r.from, S.pages.length);
};
// 지금 브라우저: 카카오톡·네이버 앱 등 '앱 안 브라우저'는 파일을 다른 앱(모바일팩스)으로 넘기지 못함
const UA = navigator.userAgent, KAKAO = /KAKAOTALK/i.test(UA), INAPP = KAKAO || /NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(UA);
const browserName = () => KAKAO ? "카카오톡 앱 안 화면" : /NAVER\(inapp/i.test(UA) ? "네이버 앱 안 화면" : /DaumApps/i.test(UA) ? "다음 앱 안 화면" : INAPP ? "앱 안 화면"
  : /SamsungBrowser\/(\d+)/.test(UA) ? "삼성 인터넷 " + RegExp.$1 : /Whale\/(\d+)/.test(UA) ? "웨일 " + RegExp.$1 : /Chrome\/(\d+)/.test(UA) ? "Chrome " + RegExp.$1
  : /Firefox\/(\d+)/.test(UA) ? "Firefox " + RegExp.$1 : /Safari/.test(UA) ? "Safari" : "브라우저";
// 인터넷 브라우저로 다시 열기 (QR로 연 청구서는 열쇠까지 함께 넘김 — 열쇠는 # 뒤라 서버로 가지 않음)
function extOpenUrl(tok) {
  const u = location.origin + location.pathname + (tok ? "#ho=" + tok : "");
  if (KAKAO) return "kakaotalk://web/openExternal?url=" + encodeURIComponent(u);
  if (/Android/i.test(UA)) return `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
  return "";
}
// 청구서 PDF를 휴대폰 공유 목록으로 → [모바일팩스] 선택 → 앱에 첨부된 채로 열림
// st: shared(넘김) · tap(휴대폰이 막음 → 한 번 더 누르면 바로 열림) · inapp(앱 안 화면이라 못 넘김) · saved(공유 기능 없는 브라우저 → PDF 저장)
async function shareFax(file, to, from, pages, opt = {}) {
  const num = to.replace(/\D/g, ""); // 앱 번호칸에 그대로 들어가도록 숫자만
  try { await navigator.clipboard.writeText(num); } catch {}
  S.resend = () => shareFax(file, to, from, pages, opt);
  let can = false; try { can = !!navigator.canShare?.({ files: [file] }); } catch {}
  let st = can ? "" : INAPP ? "inapp" : "saved", why = can ? "" : "파일 공유 기능 없음";
  if (can && navigator.userActivation && !navigator.userActivation.isActive) { st = "tap"; why = "준비하는 동안 누른 효력이 끝남"; } // 청구서 준비가 길어 휴대폰이 공유를 막는 경우
  if (!st) {
    toast(`받는 번호 ${to} 복사됨 → 공유 목록에서 [모바일팩스] 선택`);
    try { await navigator.share({ files: [file], title: file.name, text: num }); st = "shared"; } // 받는 번호를 공유 내용으로도 함께 넘김
    catch (e) {
      if (e.name === "AbortError") { toast("취소했습니다"); return false; }
      st = e.name === "NotAllowedError" ? "tap" : "saved"; why = `공유 거부(${e.name})`;
    }
  }
  if (st === "saved") download(file, file.name);
  const sent = st === "shared" || st === "saved";
  if (sent) { await recordFax(to, from, pages); opt.onSent?.(); }
  const mb = (file.size / 1048576).toFixed(1), el = $("#mfSt"), ext = extOpenUrl(opt.tok);
  el.className = "mf-st" + (sent ? "" : " warn");
  el.innerHTML = {
    shared: "✓ 청구서를 모바일팩스로 넘겼습니다. 앱에서 [보내기]를 누른 뒤 이 화면으로 돌아와 [전송 완료]를 누르세요.",
    tap: `📠 청구서(${pages}장) 준비가 끝났습니다. 아래 <b>[모바일팩스 앱 열기]</b>를 한 번 더 누르고 공유 목록에서 [모바일팩스]를 고르세요.`,
    inapp: `⚠ 지금은 <b>${esc(browserName())}</b>이라 청구서를 모바일팩스 앱으로 넘길 수 없습니다. ${ext ? "아래 <b>[인터넷 브라우저로 열기]</b>를 누르고" : "화면 메뉴(⋯)에서 <b>[다른 브라우저로 열기]</b>를 누르고"}, 열린 화면에서 [📠 모바일팩스로 보내기]를 다시 누르세요.${opt.tok ? "" : "<br><small>열린 화면에 청구서가 없으면 휴대폰 기본 카메라로 PC 화면의 QR코드를 찍으세요.</small>"}`,
    saved: "✓ 청구서 PDF를 휴대폰에 저장했습니다(다운로드 폴더). 모바일팩스 앱 → 파일 첨부에서 이 파일을 골라 보낸 뒤 [전송 완료]를 누르세요.<br><small>삼성 인터넷이나 Chrome에서 열면 저장 없이 앱으로 바로 넘어갑니다.</small>"
  }[st];
  $("#mfTo").textContent = to; $("#mfFrom").textContent = from; $("#mfPg").textContent = pages;
  $("#mfDiag").textContent = st === "shared" ? "" : `확인: ${browserName()} · ${why} · ${mb}MB`; // 안 될 때 화면을 찍어 보내면 원인을 바로 알 수 있게
  $("#mfOk").hidden = !sent; $("#mfClose").hidden = sent;
  const again = $("#mfAgain"); again.hidden = st === "inapp";
  again.textContent = st === "tap" ? "📠 모바일팩스 앱 열기" : "다시 보내기"; again.className = "btn " + (st === "tap" ? "primary" : "ghost");
  const a = $("#mfExt"); a.hidden = st !== "inapp" || !ext; a.href = ext || "#";
  if (!$("#mfDlg").open) $("#mfDlg").showModal();
  return sent;
}
$("#mfClose").onclick = () => $("#mfDlg").close();
$("#mfCopy").onclick = () => copy($("#mfTo").textContent.replace(/\D/g, ""));
$("#mfAgain").onclick = () => S.resend?.();
$("#mfOk").onclick = async () => {
  $("#mfDlg").close();
  const c = S.claim; if (c.fax) c.fax.at = ymdhms(); // 전송완료시간 = 앱에서 보내고 돌아와 누른 시간
  await log("모바일팩스 전송 완료"); openDone();
};
function openDone() {
  const c = S.claim, f = c.fax || {};
  $("#doneTxt").innerHTML = `<b>${esc(c.insName)}</b> · ${esc(c.data.name)} 고객님 · 수신 ${esc(f.to || "")} · ${f.pages || S.pages.length}장 전송<br>`
    + (ALIMTALK.on ? "[알림톡 발송]을 누르면 고객에게 <b>청구 접수 안내</b>, 담당자(나)에게 <b>전송완료 알림</b>이 지사 카카오톡 채널로 갑니다."
      : "[알림톡 발송]을 누르면 고객 안내 문구가 복사되고 카카오톡이 열립니다. 고객 대화방에 붙여넣으세요.");
  if (!$("#v-claim").classList.contains("on")) showView("claim");
  $("#goClaims2").hidden = !!c.remote; // PC에서 넘어온 청구는 PC 청구내역에 기록됨
  $("#againBtn").textContent = c.remote ? "✓ 확인" : "⟲ 계속 청구";
  setMsg("customer"); renderDoneSt(); goStep(3);
}
function renderDoneSt() {
  const c = S.claim; if (!c) return; const n = c.notified || {};
  const t = [n.customer && `고객 ✔ ${n.customer.slice(11, 16)} ${n.customer.slice(20)}`, n.staff && `담당자 ✔ ${n.staff.slice(11, 16)} ${n.staff.slice(20)}`].filter(Boolean);
  $("#doneSt").hidden = !t.length; $("#doneSt").textContent = t.join("  ·  ");
  $("#atBtn").textContent = n.customer ? "💬 알림톡 다시 발송" : "💬 알림톡 발송";
}
$("#atBtn").onclick = () => notifyClaim(S.claim);
$("#goClaims2").onclick = () => $("#goClaims").click();
$("#atClose").onclick = () => $("#atDlg").close();
// 알림톡 발송: 지사 채널 알림톡(연결 후) → 안 되면 고객 안내 문구 복사 + 카카오톡 열기(무료)
// 고객 안내문의 담당자 = 청구서를 만든 로그인 직원. 휴대폰 번호가 없으면 처음 한 번만 물어서 저장
function staffPhone(c) {
  const st = staffById(c.staffId) || me(); if (!st || st.phone) return;
  const v = prompt(`${st.name || "담당자"}님 휴대폰 번호를 입력하세요.\n고객 안내문구의 [☎ 담당자 연락처]에 들어갑니다. (한 번만 입력)`);
  if (v?.replace(/\D/g, "").length >= 9) { st.phone = fmtPhone(v); saveStaff(); if (c === S.claim) setMsg(S.msg); }
}
async function notifyClaim(c) {
  staffPhone(c);
  if (ALIMTALK.on) {
    const r = await sendAlimtalk(c);
    if (r.state !== "none") { showAtResult(c, r); return refreshNoti(c); }
  }
  const body = fillMsg(S.cfg.tpl.customer, c);
  await copy(body); toast("고객 안내 문구를 복사했습니다. 카카오톡 고객 대화방에 붙여넣으세요.");
  c.notified = { ...c.notified, customer: `${ymdhms()} 카카오톡(붙여넣기)` }; await logC(c, "고객 알림 (카카오톡 붙여넣기)");
  refreshNoti(c);
  if (isMobile) location.href = "kakaotalk://launch";
}
function refreshNoti(c) {
  if (c === S.claim) { renderDoneSt(); setMsg(S.msg); }
  if ($("#psDlg").open && S.ps === c) openPs(c.id);
  if ($("#v-claims").classList.contains("on")) renderClaims();
}
function showAtResult(c, r) {
  const st = staffById(c.staffId) || me() || {};
  const row = (k, who, to, what) => { const ok = r.sent.includes(k); return `<li class="${ok ? "ok" : "no"}"><b>${ok ? "✓" : "✕"} ${esc(who)}</b> ${esc(to || "")}<small>${what}${ok ? "" : " — 보내지 못했습니다"}</small></li>`; };
  $("#atList").innerHTML = row("customer", `고객 ${c.data.name}`, c.data.phone, "보험금청구 접수 안내") + (st.phone ? row("staff", `담당자 ${st.name}`, st.phone, "팩스 전송완료 알림") : "");
  $("#atH").textContent = r.state === "all" ? "알림톡이 발송되었습니다." : "알림톡 일부만 발송되었습니다.";
  $("#atTip").textContent = r.state === "all" ? "" : "보내지 못한 분은 아래 [알림 문구 직접 보내기]에서 카카오톡·문자로 보내세요.";
  $("#atDlg").showModal();
}

/* ---------- 카카오 알림톡 자동 발송 ---------- */
// 업무툴 로그인 세션(bj_sess)으로 접근 토큰을 받음. 회전된 refresh token은 업무툴과 같은 자리에 되돌려 저장
async function staffToken() {
  const store = localStorage.getItem("bj_keep") !== "0" ? localStorage : sessionStorage;
  try { const c = JSON.parse(sessionStorage.getItem("bj_bosang_at") || "null"); if (c?.at && c.uid === S.login?.id && Date.now() < c.exp - 120000) return c.at; } catch {}
  const sess = JSON.parse(store.getItem("bj_sess") || "null"); if (!sess?.rt) throw new Error("login");
  const r = await fetch(`${ALIMTALK.sb}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: ALIMTALK.key, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: sess.rt }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Error("login");
  store.setItem("bj_sess", JSON.stringify({ rt: j.refresh_token, uid: j.user?.id || sess.uid, email: j.user?.email || sess.email }));
  sessionStorage.setItem("bj_bosang_at", JSON.stringify({ at: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: sess.uid }));
  return j.access_token;
}
async function sendAlimtalk(c) {
  const v = msgVars(c), st = staffById(c.staffId) || me() || {};
  toast("카카오 알림톡 보내는 중…");
  try {
    const at = await staffToken();
    const r = await fetch(`${ALIMTALK.sb}/functions/v1/${ALIMTALK.fn}`, { method: "POST", headers: { apikey: ALIMTALK.key, Authorization: `Bearer ${at}`, "Content-Type": "application/json" },
      body: JSON.stringify({ customer: { to: c.data.phone, vars: v }, ...(st.phone ? { staff: { to: st.phone, vars: v } } : {}) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.status);
    const now = ymdhms(), sent = [], names = { customer: "고객", staff: "담당자" };
    for (const k of ["customer", "staff"]) if (j.result?.[k] === "sent") { c.notified = { ...c.notified, [k]: `${now} 카카오 알림톡(자동)` }; sent.push(k); }
    await logC(c, `카카오 알림톡 자동 발송: ${sent.map(k => names[k]).join("·") || "없음"}${j.failed?.length ? ` (실패 ${j.failed.length}건)` : ""}`);
    if (!sent.length) throw new Error(j.failed?.[0]?.msg || "실패");
    const left = !sent.includes("customer") ? "customer" : st.phone && !sent.includes("staff") ? "staff" : "";
    if (c === S.claim) { setMsg(left || "customer"); if (left) $("#notiBox").open = true; }
    toast(`${sent.map(k => names[k]).join("·")}에게 카카오 알림톡을 보냈습니다`);
    return { state: left ? "partial" : "all", sent };
  } catch (e) {
    const m = String(e.message || e);
    toast(m === "login" ? "업무툴 로그인이 만료되어 알림톡을 못 보냈습니다. 문구를 복사해 카카오톡으로 보냅니다." : `알림톡 자동 발송 실패(${m}) — 문구를 복사해 카카오톡으로 보냅니다.`);
    return { state: "none", sent: [] };
  }
}

// 전송 기록: [모바일팩스로 보내기]를 누르면 자동 저장 (보험사 팩스번호·내 모바일팩스 번호도 기억)
async function recordFax(to, from, pages = S.pages.length) {
  const c = S.claim;
  c.fax = { via: "팩스", to, from, at: ymdhms(), pages };
  if (c.status === "작성") c.status = "전송완료";
  const ins = S.insurers.find(i => i.id === c.insId); if (ins && !ins.fax) { ins.fax = to; saveIns(); }
  const st = staffById(c.staffId); if (st && from && st.fax !== from) { st.fax = from; saveStaff(); }
  await log(`모바일팩스 전송 (${to}, ${c.fax.pages}장)`);
  setMsg(S.msg); showSaved(c);
}

// 알림 문구
function msgVars(c) {
  const ins = insById(c.insId), st = staffById(c.staffId) || me() || {}, f = c.fax || {};
  const at = f.at || ymdhms(), [y, m, d] = at.slice(0, 10).split("-");
  const call = ins.call ? (ins.callClaim ? `${ins.call} (보험금 전용 ${ins.callClaim})` : ins.call) : "(번호는 담당자에게 문의)";
  return { "고객명": c.data.name, "보험사": c.insName, "담당자": st.name || "", "담당자연락처": st.phone || "",
    "발신팩스": f.from || "-", "수신팩스": f.to || ins.fax || "-", "발신번호": f.from || "-", "수신번호": f.to || "-", "전송방식": f.via || "팩스", "전송일시": at, "전송일자": `${y}년 ${m}월 ${d}일`,
    "접수일시": at.slice(0, 16), "페이지수": String(f.pages || S.pages.length), "콜센터": call };
}
function fillMsg(t, c) { const map = msgVars(c); return t.replace(/#\{(.+?)\}/g, (_, k) => map[k] ?? _); }
function setMsg(m) {
  S.msg = m; $$("#msgSeg button").forEach(b => b.classList.toggle("on", b.dataset.m === m));
  const c = S.claim; if (!c) return;
  $("#msgTxt").value = fillMsg(S.cfg.tpl[m], c);
  $("#msgTo").value = m === "customer" ? c.data.phone : (staffById(c.staffId) || me())?.phone || "";
  const sent = c.notified?.[m];
  $("#msgTip").textContent = sent ? `✔ ${sent} 보냄` : "";
}
$$("#msgSeg button").forEach(b => b.onclick = () => setMsg(b.dataset.m));
async function copy(t) { try { await navigator.clipboard.writeText(t); toast("복사했습니다"); return true; } catch { toast("복사 실패 — 직접 선택해 복사하세요"); } }
async function markSent(how) {
  const c = S.claim, m = S.msg; c.notified = { ...c.notified, [m]: `${ymdhms()} ${how}` }; await log(`${m === "customer" ? "고객" : "담당자"} 알림 (${how})`);
  setMsg(m); renderDoneSt();
}
const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 0 && matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600); // 휴대폰에서 '데스크톱 버전'으로 봐도 휴대폰으로
// 내 휴대폰 문자: 휴대폰이면 문자앱 바로 열기, PC면 QR → 본인 휴대폰 카메라로 찍어 문자앱 열기 (무료)
$("#smsBtn").onclick = () => {
  const to = $("#msgTo").value.replace(/\D/g, ""), body = $("#msgTxt").value; if (!to) return toast("받는 번호를 입력하세요");
  if (isMobile) { location.href = `sms:${to}${/iPhone|iPad/i.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(body)}`; return markSent("휴대폰 문자"); }
  const qr = qrcode(0, "L"); qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
  try { qr.addData(`SMSTO:${to}:${body}`, "Byte"); qr.make(); }
  catch { return toast("문구가 너무 길어 QR을 만들 수 없습니다. 문구를 줄여주세요."); }
  $("#qrBox").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  $("#qrTo").textContent = fmtPhone(to); $("#qrDlg").showModal();
};
$("#qrCopy").onclick = () => copy($("#msgTxt").value);
$("#qrClose").onclick = () => $("#qrDlg").close();
$("#qrSent").onclick = () => { $("#qrDlg").close(); markSent("휴대폰 문자(QR)"); toast("발송 기록했습니다"); };

$("#copyBtn").onclick = () => copy($("#msgTxt").value);
$("#kakaoBtn").onclick = async () => {
  const body = $("#msgTxt").value, key = S.cfg.kakaoKey;
  if (!key) { await copy(body); toast("문구를 복사했습니다. 카카오톡 대화방에 붙여넣으세요."); if (isMobile) location.href = "kakaotalk://launch"; return markSent("카카오톡(붙여넣기)"); }
  try {
    if (!window.Kakao) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    if (!Kakao.isInitialized()) Kakao.init(key);
    const url = S.cfg.siteUrl || location.origin;
    if (body.length > 200) await copy(body);
    Kakao.Share.sendDefault({ objectType: "text", text: body.length > 200 ? body.slice(0, 196) + " …" : body, link: { webUrl: url, mobileWebUrl: url }, buttonTitle: "프라임에셋 약관본부 천안지사" });
    if (body.length > 200) toast("카카오 공유는 200자까지라 전체 문구도 복사해 두었습니다");
    markSent("카카오톡");
  } catch (e) { console.error(e); toast("카카오톡 공유 실패 — 키·도메인 설정을 확인하세요"); }
};
async function logC(c, t) { c.log.push(`${ymdhms()} ${t}`); c.updated = ymdhms(); await saveClaim(c); }
async function log(t) { if (S.claim) await logC(S.claim, t); }

function resetForm(keepCustomer) {
  if (!keepCustomer) { F.reset(); S.custId = null; sig.clear(); S.files = []; $$("#itemChips .on").forEach(c => c.classList.remove("on"));
    $$(".ag").forEach(c => c.checked = false); $("#agAll").checked = false; ["pSame", "bSame", "owner", "notify", "acctMode", "accType", "scan", "claimKind"].forEach(n => setTg(n, { pSame: 1, bSame: 1, owner: 1, notify: "planner", acctMode: "auto", accType: "질병", scan: 0, claimKind: "최초" }[n])); }
  F.elements.cover.checked = true; S.claim = null; S.ins = null; renderThumbs(); renderInsGrid(); $("#descCnt").textContent = `${F.elements.accDesc.value.length}/100`;
}
function showSaved(c) { $("#savedSt").textContent = `· ${c.created.slice(0, 16)} · 상태: ${c.status}`; }
$("#goClaims").onclick = () => { const id = S.claim?.id; resetForm(false); goStep(0); S.lastId = id; showView("claims"); };
$("#againBtn").onclick = () => { if (S.claim?.remote) { resetForm(false); return goStep(0); }
  resetForm(true); goStep(0); toast("계속 청구: 고객 정보·서명·첨부는 그대로입니다. 보험사를 선택하세요."); };

/* 기존 청구 다시 열기 */
async function reopen(id) {
  const c = S.claims.find(x => x.id === id); if (!c) return;
  showView("claim"); resetForm(false); S.ins = insById(c.insId); fillCustomer({ ...c.data, id: c.customerId });
  Object.entries({ accDate: c.data.accDate, hosp: c.data.hosp, accDesc: c.data.accDesc, diag: c.data.diag }).forEach(([k, v]) => F.elements[k].value = v || "");
  setTg("accType", c.data.accType); setTg("claimKind", c.data.claimKind || "최초"); (c.data.items || []).forEach(v => $(`#itemChips [data-v="${v}"]`)?.classList.add("on"));
  await sig.load(c.data.sign); S.files = [...c.files]; renderThumbs(); setTg("scan", c.scan ? 1 : 0); F.elements.cover.checked = c.cover;
  $$(".ag").forEach(x => x.checked = true); $("#agAll").checked = true; $("#fIns").textContent = S.ins.name;
  await openSend(c);
}

/* ================= 청구내역 ================= */
$("#clSt").innerHTML += STATUS.map(s => `<option>${s}</option>`).join("");
function renderClaims() {
  $("#clStaff").innerHTML = `<option value="">전체 담당</option>` + S.staff.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  $("#clStaff").value = renderClaims.staff || "";
  const q = $("#clQ").value.trim(), st = $("#clSt").value, sf = $("#clStaff").value;
  const rows = S.claims.filter(c => (!q || c.data.name.includes(q) || c.insName.includes(q)) && (!st || c.status === st) && (!sf || c.staffId === sf))
    .sort((a, b) => b.created.localeCompare(a.created));
  $("#clCnt").textContent = `${rows.length}건`;
  $("#clStats").innerHTML = STATUS.map(s => `<div><b>${S.claims.filter(c => c.status === s).length}</b>${s}</div>`).join("");
  $("#clBody").innerHTML = rows.map(c => `<tr${c.id === S.lastId ? ' class="hl"' : ""}>
    <td>${c.created.slice(0, 10)}</td><td><b>${esc(c.data.name)}</b><br><small>${esc(c.data.phone)}</small></td><td>${esc(c.insName)}</td>
    <td>${esc(c.data.accType)}<br><small>${esc(c.data.accDate)}</small></td><td>${c.fax?.pages || "-"}</td><td>${esc(staffById(c.staffId)?.name || "-")}</td>
    <td><span class="dot ${c.notified?.customer ? "on" : ""}">고객</span><span class="dot ${c.notified?.staff ? "on" : ""}">담당</span></td>
    <td><select data-st="${c.id}">${STATUS.map(s => `<option ${s === c.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
    <td class="nowrap"><button class="btn sm" data-ps="${c.id}">진행상황</button> <button class="btn sm ghost" data-open="${c.id}">열기</button> <button class="btn sm ghost danger" data-del="${c.id}">삭제</button></td></tr>`).join("")
    || `<tr><td colspan="9" class="empty">청구내역이 없습니다</td></tr>`;
}
$("#clQ").oninput = renderClaims; $("#clSt").onchange = renderClaims; $("#clStaff").onchange = e => { renderClaims.staff = e.target.value; renderClaims(); };
$("#clBody").onchange = async e => { const id = e.target.dataset.st; if (!id) return; const c = S.claims.find(x => x.id === id); c.status = e.target.value; c.log.push(`${ymdhms()} 상태 → ${c.status}`); await saveClaim(c); renderClaims(); };
$("#clBody").onclick = async e => {
  const o = e.target.dataset.open, d = e.target.dataset.del, ps = e.target.dataset.ps;
  if (ps) openPs(ps);
  if (o) reopen(o);
  if (d && confirm("이 청구내역을 삭제할까요?")) { await DB.del("claims", d); S.claims = S.claims.filter(c => c.id !== d); renderClaims(); }
};

// 보험금청구 진행상황 확인 (보케어 방식)
function openPs(id) {
  const c = S.claims.find(x => x.id === id); if (!c) return; S.ps = c;
  const f = c.fax, n = c.notified || {}, v = msgVars(c);
  $("#psSt").className = "ps-st" + (f ? "" : " draft"); $("#psSt").textContent = f ? "● 전송완료" : "✎ 작성 (아직 안 보냄)";
  const rows = [["고객", `${c.data.name} ${c.data.phone || ""}`], ["보험사", c.insName], ["전송완료시간", f?.at || "-"], ["받는 팩스(보험사)", f?.to || "-"],
    ["발신팩스(내 모바일팩스)", f?.from || "-"], ["매수", f ? `${f.pages}장` : "-"], ["보험사 콜센터", v["콜센터"]],
    ["고객 알림톡", n.customer ? `✔ ${n.customer.slice(0, 16)}` : "안 보냄"], ["담당자 알림톡", n.staff ? `✔ ${n.staff.slice(0, 16)}` : "안 보냄"]];
  $("#psDl").innerHTML = rows.map(([k, x]) => `<div><dt>- ${k}</dt><dd>${esc(x)}</dd></div>`).join("");
  const note = INS_NOTE[c.insId];
  $("#psNote").innerHTML = note ? `<p class="ins-note">※ ${esc(note.text)}</p>` : "";
  $("#psAt").hidden = !f; $("#psAt").textContent = n.customer ? "💬 알림톡 다시 발송" : "💬 알림톡 발송";
  if (!$("#psDlg").open) { $("#psDlg").showModal(); $("#psDlg").scrollTop = 0; }
}
$("#psClose").onclick = () => $("#psDlg").close();
$("#psOpen").onclick = () => { $("#psDlg").close(); reopen(S.ps.id); };
$("#psAt").onclick = () => notifyClaim(S.ps);

/* ================= 고객관리 ================= */
function renderCustomers() {
  const q = $("#cuQ").value.trim();
  const rows = S.customers.filter(c => !q || c.name.includes(q) || (c.phone || "").replace(/\D/g, "").includes(q.replace(/\D/g, "") || "§")).sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
  $("#cuCnt").textContent = `${rows.length}명`;
  $("#cuBody").innerHTML = rows.map(c => `<tr data-id="${c.id}"><td><b>${esc(c.name)}</b></td><td>${esc(maskRrn(c.rrn))}</td><td>${esc(c.phone || "")}</td>
    <td class="ell">${esc([c.addr, c.addr2].filter(Boolean).join(" "))}</td><td>${c.acct ? esc(`${c.bank} ${c.acct}`) : c.acctMode === "auto" ? "자동이체" : "-"}</td>
    <td>${S.claims.filter(x => x.customerId === c.id).length}</td><td>${esc((c.updated || "").slice(0, 10))}</td>
    <td class="nowrap"><button class="btn sm ghost" data-edit="${c.id}">상세</button> <button class="btn sm" data-claim="${c.id}">청구</button></td></tr>`).join("")
    || `<tr><td colspan="8" class="empty">저장된 고객이 없습니다</td></tr>`;
}
$("#cuQ").oninput = renderCustomers;
const CF = $("#cuForm"); CF.elements.bank.innerHTML = `<option value="">선택</option>` + BANKS.map(b => `<option>${b}</option>`).join("");
let editing = null;
function editCustomer(c) {
  editing = c || { id: uid(), created: ymdhms(), pSame: true, bSame: true, owner: "1", nation: "대한민국", acctMode: "manual", notify: "planner" };
  ["name", "rrn", "phone", "job", "addr", "addr2", "bank", "acct", "holder", "pName", "memo", "nation", "email", "bName", "bRel", "bRrn", "bPhone", "bAddr"].forEach(k => CF.elements[k].value = editing[k] || "");
  $("#cuDel").hidden = !c; $("#cuDlg").showModal();
}
$("#cuNew").onclick = () => editCustomer(null);
$("#cuBody").onclick = e => { const id = e.target.dataset.edit || e.target.dataset.claim; if (!id) return; const c = S.customers.find(x => x.id === id);
  if (e.target.dataset.edit) editCustomer(c); else startClaimFor(c); };
["phone", "bPhone"].forEach(n => CF.elements[n].addEventListener("input", e => e.target.value = fmtPhone(e.target.value)));
$("#cuDlg").addEventListener("close", async () => {
  const v = $("#cuDlg").returnValue; if (v === "cancel" || !v) return;
  if (v === "del") { if (!confirm(`${editing.name} 고객을 삭제할까요? (청구내역은 유지)`)) return; await DB.del("customers", editing.id); S.customers = S.customers.filter(c => c.id !== editing.id); return renderCustomers(); }
  const c = { ...editing }; ["name", "rrn", "phone", "job", "addr", "addr2", "bank", "acct", "holder", "pName", "memo", "nation", "email", "bName", "bRel", "bRrn", "bPhone", "bAddr"].forEach(k => c[k] = CF.elements[k].value.trim());
  if (!c.name) return toast("성명을 입력하세요");
  if (c.pName && c.pName !== c.name) c.pSame = false;
  c.bSame = !c.bName || c.bName === c.name;
  if (c.acct) c.acctMode = "manual";
  c.updated = ymdhms(); await DB.put("customers", c);
  const i = S.customers.findIndex(x => x.id === c.id); i >= 0 ? S.customers[i] = c : S.customers.push(c);
  renderCustomers(); if (v === "claim") startClaimFor(c); else toast("저장했습니다");
});
function startClaimFor(c) { showView("claim"); resetForm(false); fillCustomer(c); goStep(0); toast(`${c.name} 고객 — 보험사를 선택하세요`); }

/* ================= 설정 ================= */
// 직원은 로그인만 하면 됨: [설정]에는 내 정보·백업만. 알림·문구·보험사 양식 같은 관리 항목은 관리자(role=admin)에게만 보임
const isAdmin = () => S.login?.role === "admin";
function renderSettings() {
  const st = me() || {}; $("#myName").value = st.name || ""; $("#myPhone").value = st.phone || ""; $("#myFaxSet").value = st.fax || "";
  if (!isAdmin()) return;
  $("#kakaoKey").value = S.cfg.kakaoKey || ""; $("#siteUrl").value = S.cfg.siteUrl || "";
  $("#tplCustomer").value = S.cfg.tpl.customer; $("#tplStaff").value = S.cfg.tpl.staff;
  renderInsTable();
}
[["myPhone", "phone"], ["myFaxSet", "fax"]].forEach(([id, k]) => $("#" + id).addEventListener("change", e => {
  const st = me(); if (!st) return; st[k] = e.target.value.trim() ? fmtPhone(e.target.value) : ""; e.target.value = st[k]; saveStaff(); toast("저장됨"); }));
$("#cfgSave").onclick = () => { S.cfg.kakaoKey = $("#kakaoKey").value.trim(); S.cfg.siteUrl = $("#siteUrl").value.trim(); saveCfg(); toast("저장됨"); };
$("#tplSave").onclick = () => { S.cfg.tpl = { customer: $("#tplCustomer").value, staff: $("#tplStaff").value }; saveCfg(); toast("문구 저장됨"); };
$("#tplReset").onclick = () => { if (confirm("기본 문구로 되돌릴까요?")) { S.cfg.tpl = { ...DEFAULT_MSG }; saveCfg(); renderSettings(); } };

function renderInsTable() {
  const q = $("#isQ").value.trim();
  $("#isBody").innerHTML = S.insurers.filter(i => !q || i.name.includes(q)).map(i => `<tr><td>${monogram(i.name)} ${esc(i.name)}<br><small>${i.cats.map(c => CAT[c]).join(" · ")}</small></td>
    <td><input data-if="fax" data-id="${esc(i.id)}" value="${esc(i.fax)}" placeholder="미등록"></td>
    <td><input data-if="call" data-id="${esc(i.id)}" value="${esc(i.call)}" placeholder="미등록"></td>
    <td><input data-if="callClaim" data-id="${esc(i.id)}" value="${esc(i.callClaim)}" placeholder="-"></td>
    <td><input type="checkbox" data-if="group" data-id="${esc(i.id)}" ${i.group ? "checked" : ""}></td>
    <td><button class="btn sm ${hasOfficial(i.id) ? "" : "ghost"}" data-tpl="${esc(i.id)}">${S.forms.has(i.id) ? "양식 수정" : S.builtin?.[i.id] ? "공식양식(기본) 보기" : "양식 등록"}</button>${S.builtin?.[i.id] && !S.forms.has(i.id) ? `<br><small>${esc(S.builtin[i.id].title || "")}</small>` : ""}</td></tr>`).join("");
}
$("#isQ").oninput = renderInsTable;
$("#isBody").onchange = e => { const t = e.target, i = S.insurers.find(x => x.id === t.dataset.id); if (!i) return;
  i[t.dataset.if] = t.type === "checkbox" ? t.checked : fmtPhone(t.value); if (t.type !== "checkbox") t.value = i[t.dataset.if]; saveIns(); renderInsGrid(); toast("저장됨"); };
$("#isBody").onclick = e => { const id = e.target.dataset.tpl; if (id) openTplEditor(insById(id)); };

// 백업
$("#bkOut").onclick = async () => {
  const data = { app: "bosang", ver: 1, at: ymdhms(), customers: await DB.all("customers"), claims: await DB.all("claims"), forms: await DB.all("forms"), kv: (await DB.all("kv")).filter(k => k.id !== "device") }; // 기기 암호키는 백업하지 않음
  download(new Blob([JSON.stringify(data)], { type: "application/json" }), `보상관리_백업_${ymd()}.json`);
};
$("#bkIn").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (d.app !== "bosang") throw new Error("보상관리 백업 파일이 아닙니다");
    if (!confirm(`고객 ${d.customers.length}명, 청구 ${d.claims.length}건을 불러옵니다. 같은 항목은 덮어씁니다.`)) return;
    for (const s of ["customers", "claims", "forms", "kv"]) for (const v of d[s] || []) if (v.id !== "device") await DB.put(s, v);
    await load(); boot(); toast("복원 완료");
  } catch (err) { toast("복원 실패: " + err.message); }
};
$("#bkWipe").onclick = async () => {
  if (!confirm("고객·청구·양식·설정을 모두 삭제합니다. 먼저 백업하셨나요?") || prompt("삭제하려면 '삭제'를 입력하세요") !== "삭제") return;
  for (const s of ["customers", "claims", "forms", "kv"]) await DB.clear(s); await load(); boot(); toast("전체 삭제됨");
};

/* ================= 청구서 양식 편집기 ================= */
const T = { ins: null, pages: [], text: [], fields: [], page: 0, arm: null, sel: -1 };
const FL = Object.fromEntries(FIELDS);
async function openTplEditor(ins) {
  const f = S.forms.has(ins.id) ? await DB.get("forms", ins.id) : await builtinTpl(ins.id);
  Object.assign(T, { ins, pages: f?.pages || [], text: f?.text || [], fields: (f?.fields || []).map(x => ({ ...x })), page: 0, arm: null, sel: -1 });
  $("#tplIns").textContent = ins.name + (f?.builtin ? " (사이트 기본 공식양식 — 수정하면 이 PC에 따로 저장)" : ""); renderTpl(); $("#tplDlg").showModal();
}
function renderTpl() {
  $("#tplPg").innerHTML = T.pages.map((_, i) => `<button data-p="${i}" class="${i === T.page ? "on" : ""}">${i + 1}쪽</button>`).join("");
  $("#tplList").innerHTML = FIELDS.map(([k, l]) => { const n = T.fields.filter(f => f.key === k).length;
    return `<button class="fbtn ${T.arm === k ? "arm" : ""} ${n ? "set" : ""}" data-k="${k}">${esc(l)}${n ? ` <i>${n}</i>` : ""}</button>`; }).join("");
  const cv = $("#tplCanvas");
  if (!T.pages.length) { cv.innerHTML = `<div class="empty">보험사 홈페이지에서 받은 보험금 청구서(PDF 또는 사진)를 올려주세요</div>`; }
  else {
    cv.innerHTML = `<div class="tpl-page ${T.arm ? "arming" : ""}"><img src="${T.pages[T.page]}" draggable="false">${T.fields.map((f, i) => f.page !== T.page ? "" :
      `<div class="mk ${i === T.sel ? "sel" : ""} ${f.key === "sign" ? "sg" : ""}" data-i="${i}" style="left:${f.x * 100}%;top:${f.y * 100}%;--s:${f.size};${f.w ? `--w:${f.w * 100}%` : ""}">${esc(FL[f.key])}</div>`).join("")}</div>`;
    sizeMarkers();
  }
  const s = T.fields[T.sel]; $("#tplSel").hidden = !s;
  if (s) { $("#selName").textContent = FL[s.key]; $("#selSize").value = s.size; $("#selW").value = s.w || 0.5; $(".wOnly").hidden = !["accDesc", "addr"].includes(s.key); }
}
function sizeMarkers() { const pg = $(".tpl-page"); if (pg) pg.style.setProperty("--pw", pg.clientWidth / 1000); }
addEventListener("resize", sizeMarkers);
$("#tplPg").onclick = e => { const p = e.target.dataset.p; if (p != null) { T.page = +p; T.sel = -1; renderTpl(); } };
$("#tplList").onclick = e => { const b = e.target.closest(".fbtn"); if (!b) return; T.arm = T.arm === b.dataset.k ? null : b.dataset.k; renderTpl(); if (T.arm) toast(`양식에서 '${FL[T.arm]}' 칸을 클릭하세요`); };
$("#tplFile").onchange = async e => {
  const files = [...e.target.files]; e.target.value = ""; if (!files.length) return;
  if (T.pages.length && !confirm("기존 양식 이미지를 바꿀까요? (찍어둔 위치는 유지됩니다)")) return;
  toast("양식 변환 중…"); T.pages = []; T.text = [];
  for (const f of files) {
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) for (const p of await pdfToImages(f, 2, true)) { T.pages.push(await toJpeg(p.img, { max: 2000, q: 0.9 })); T.text.push(p.text); }
    else { T.pages.push(await toJpeg(URL.createObjectURL(f), { max: 2000, q: 0.9 })); T.text.push([]); }
  }
  T.page = 0;
  const n = T.fields.length ? 0 : await autoPlace();
  renderTpl(); toast(n ? `자동 배치: ${n}개 항목을 찍었습니다. 위치를 확인하세요.` : T.text.some(t => t.length) ? "양식을 불러왔습니다" : "사진·스캔 양식은 글자를 읽을 수 없어 직접 찍어야 합니다");
};
// 양식 속 글자("성명", "주민등록번호" 등)를 찾아 그 오른쪽에 입력칸을 자동으로 배치
const AUTO_RULES = [
  ["name", /^(피보험자|보험대상자)?(성명|이름|성명\(한글\))$/], ["rrn", /^(피보험자)?주민(등록)?번호$/], ["phone", /^(휴대폰|휴대전화|핸드폰|휴대폰번호|연락처|휴대전화번호)$/],
  ["job", /^(직업|직업\(직종\)|직종)$/], ["addr", /^(주소|자택주소|주소지)$/],
  ["accDate", /^(사고|진료|발병|사고발생|최초진료)(일자|일시|일|년월일)$/], ["hosp", /^(병원|의료기관|진료병원|병원명)(명)?$/],
  ["accDesc", /^(사고|발병|청구)(경위|내용|원인)$|^(질병명|진단명|병명)$/],
  ["bank", /^(은행|은행명|금융기관|금융기관명)$/], ["acct", /^계좌번호$/], ["holder", /^예금주(명)?$/],
  ["chk_disease", /^질병$/], ["chk_injury", /^상해$/], ["chk_traffic", /^교통사고$/],
  ["today", /^(작성|청구|신청)(일|일자)$/], ["name", /^청구인(성명)?$/], ["sign", /^(청구인|피보험자)?(서명|\(서명\)|\(인\)|서명또는인)$/]
];
// 글자 위치 추정: 묶인 글자 조각에서 i번째 글자의 x
const charX = (r, i) => {
  for (const p of r.parts || []) { if (i < p.s.length) return p.x + p.w * i / Math.max(1, p.s.length); i -= p.s.length; }
  return r.x + r.w; };
// 라벨 오른쪽의 표 세로선(칸 경계)을 이미지에서 찾아 그 안쪽 x를 돌려줌
function cellStart(px, r) {
  const { d, W, H } = px, y = Math.round(r.y * H), dy = Math.max(3, Math.round(r.h * H * 0.45));
  const dark = (x, yy) => { const i = (yy * W + x) * 4; return d[i] + d[i + 1] + d[i + 2] < 330; };
  for (let x = Math.round((r.x + r.w) * W) + 2, end = Math.min(W - 1, x + W * 0.2); x < end; x++)
    if (dark(x, y) && dark(x, Math.max(0, y - dy)) && dark(x, Math.min(H - 1, y + dy))) return (x / W) + 0.008;
  return r.x + r.w + 0.012;
}
async function pagePixels(u) {
  const img = await loadImg(u), c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d"); g.drawImage(img, 0, 0); return { d: g.getImageData(0, 0, c.width, c.height).data, W: c.width, H: c.height };
}
async function autoPlace() {
  let n = 0, ri = -1; const add = f => { T.fields.push({ ...f, auto: true, rule: ri }); n++; };
  for (let p = 0; p < T.text.length; p++) {
    const runs = T.text[p] || []; if (!runs.length) continue;
    const px = await pagePixels(T.pages[p]), done = new Set(T.fields.filter(f => f.page === p).map(f => f.key));
    const sz = r => Math.max(9, Math.min(16, r.hw * 1000));
    for (const [i, [key, re]] of AUTO_RULES.entries()) { // 규칙별 문서 전체에서 처음 찾은 1곳 (성명은 피보험자·청구인 2곳)
      ri = i; if (key.startsWith("chk_") || T.fields.some(f => f.rule === i || (f.key === key && !f.auto))) continue;
      const r = runs.find(t => re.test(t.key)); if (!r) continue;
      if (key === "today") { // "년 월 일" 칸이 있으면 연·월·일로 나눠 넣기
        const ymdRun = runs.find(t => Math.abs(t.y - r.y) < r.h * 0.5 && t.x >= r.x && /년/.test(t.str) && /월/.test(t.str + runs.map(z => z.str).join("")));
        const line = runs.filter(t => Math.abs(t.y - r.y) < r.h * 0.5 && t.x >= r.x);
        const spots = [["todayY", "년", 2.6], ["todayM", "월", 1.4], ["todayD", "일", 1.4]].map(([k, ch, wd]) => {
          for (const t of line) { const i = t.str.indexOf(ch, t === r ? r.str.length : 0); if (i >= 0) return { k, x: charX(t, i) - sz(t) * wd / 1000, y: t.y, size: sz(t) }; } });
        if (ymdRun && spots.every(Boolean)) { spots.forEach(o => add({ key: o.k, page: p, x: o.x, y: o.y, size: o.size })); done.add(key); continue; }
      }
      if (key === "sign") { const size = 14, sw = size * 7.5 / 1000; add({ key, page: p, x: Math.min(1 - sw, r.x + r.w / 2 - sw * 0.3), y: r.y, size }); done.add(key); continue; }
      add({ key, page: p, x: Math.min(0.95, cellStart(px, r)), y: r.y, size: sz(r), w: ["accDesc", "addr"].includes(key) ? 0.45 : undefined });
      done.add(key);
    }
    // 체크박스: "□질병 □상해 □교통사고"처럼 한 줄에 있어도 글자 위치로 찾기
    for (const [key, word] of [["chk_disease", "질병"], ["chk_injury", "상해"], ["chk_traffic", "교통사고"]]) {
      ri = -1;
      if (done.has(key) || T.fields.some(f => f.key === key)) continue;
      const r = runs.find(t => { const i = t.str.indexOf(word); return i >= 0 && (/[□☐■◻\[]/.test(t.str) || t.key === word) && !(word === "상해" && /상해(보험|사망|후유)/.test(t.str)); });
      if (!r) continue;
      const i = r.str.indexOf(word), bi = Math.max(r.str.lastIndexOf("□", i), r.str.lastIndexOf("☐", i));
      const size = sz(r), x = bi >= 0 && i - bi <= 2 ? charX(r, bi) + 0.001 : charX(r, i) - size * 1.4 / 1000;
      add({ key, page: p, x, y: r.y, size }); done.add(key);
    }
  }
  return n;
}
$("#tplAuto").onclick = async () => {
  if (!T.text.some(t => t?.length)) return toast("글자를 읽을 수 있는 PDF 양식에서만 자동 배치가 됩니다");
  if (T.fields.length && !confirm("자동 배치한 표시를 지우고 다시 배치할까요? (직접 찍은 표시는 유지)")) return;
  T.fields = T.fields.filter(f => !f.auto); T.sel = -1; const n = await autoPlace(); renderTpl(); toast(`${n}개 항목 자동 배치`);
};
let drag = null;
$("#tplCanvas").addEventListener("pointerdown", e => {
  const pg = e.target.closest(".tpl-page"); if (!pg) return;
  const r = pg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const mk = e.target.closest(".mk");
  if (mk) { T.sel = +mk.dataset.i; const f = T.fields[T.sel]; drag = { f, dx: x - f.x, dy: y - f.y, r }; renderTpl(); e.preventDefault(); return; }
  if (T.arm) { T.fields.push({ key: T.arm, page: T.page, x, y, size: T.arm === "sign" ? 16 : 13, w: ["accDesc", "addr"].includes(T.arm) ? 0.5 : undefined }); T.sel = T.fields.length - 1; T.arm = null; renderTpl(); }
  else { T.sel = -1; renderTpl(); }
});
addEventListener("pointermove", e => { if (!drag) return; const { f, dx, dy, r } = drag;
  f.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width - dx)); f.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height - dy));
  const el = $(`.mk[data-i="${T.sel}"]`); if (el) { el.style.left = f.x * 100 + "%"; el.style.top = f.y * 100 + "%"; } });
addEventListener("pointerup", () => drag = null);
$("#selSize").oninput = e => { T.fields[T.sel].size = +e.target.value; renderTpl(); };
$("#selW").oninput = e => { T.fields[T.sel].w = +e.target.value; renderTpl(); };
$("#selDel").onclick = () => { T.fields.splice(T.sel, 1); T.sel = -1; renderTpl(); };
const SAMPLE = { name: "홍길동", rrn: "850302-1234567", birth: "1985-03-02", phone: "010-1234-5678", job: "회사원", addr: "(31122) 충남 천안시 서북구 예시로 123", addr2: "101동 1001호",
  pSame: true, bSame: true, owner: "1", nation: "대한민국", accType: "질병", accDate: ymd(), hosp: "천안○○내과", accDesc: "감기 증상으로 통원 치료", bank: "KB국민", acct: "123456789012", holder: "홍길동", acctMode: "manual" };
$("#tplPrev").onclick = async () => {
  if (!T.pages.length) return toast("양식 파일을 먼저 올리세요");
  const c = document.createElement("canvas"); c.width = 300; c.height = 100; const g = c.getContext("2d"); FONT(g, 46, 700); g.fillStyle = "#123"; g.fillText("홍길동", 60, 66);
  const out = await renderTemplate({ pages: [T.pages[T.page]], fields: T.fields.filter(f => f.page === T.page).map(f => ({ ...f, page: 0 })) }, { ...SAMPLE, sign: c.toDataURL() }, me());
  preview(out[0]);
};
$("#tplOk").onclick = async () => {
  if (!T.pages.length) return toast("양식 파일을 먼저 올리세요");
  await DB.put("forms", { id: T.ins.id, pages: T.pages, text: T.text, fields: T.fields, updated: ymdhms() }); S.forms.add(T.ins.id);
  $("#tplDlg").close(); renderInsTable(); renderInsGrid(); toast(`${T.ins.name} 양식 저장 (${T.fields.length}개 항목)`);
};
$("#tplDel").onclick = async () => { if (!confirm("이 보험사 양식을 삭제할까요? 공식 양식이 없으면 임시 청구서로 작성됩니다.")) return;
  await DB.del("forms", T.ins.id); S.forms.delete(T.ins.id); $("#tplDlg").close(); renderInsTable(); renderInsGrid(); };
$("#tplClose").onclick = () => $("#tplDlg").close();

/* ---------- 시작 ---------- */
function boot() { renderMe(); renderInsGrid(); syncTg(); renderThumbs(); setTg("pSame", 1); showView(location.hash.slice(1) || $("#tabs .on").dataset.view); }
addEventListener("hashchange", () => { const v = location.hash.slice(1); if (S.login && VIEWS.includes(v) && !$("#v-" + v).classList.contains("on")) showView(v); });
$("#lockLogin").onclick = () => { try { sessionStorage.setItem("bj_return", "bosang/"); } catch {} };
(async () => {
  let hoTok = ""; // PC 화면 QR(#ho=…)로 들어온 경우: 꺼내 두고 주소에서 지움(로그인 화면을 거쳐도 유지)
  try {
    if (location.hash.startsWith("#ho=")) { sessionStorage.setItem("bj_ho", location.hash.slice(4)); history.replaceState(null, "", location.pathname + location.search); }
    hoTok = sessionStorage.getItem("bj_ho") || "";
  } catch {}
  const u = staffLogin();
  if (!u) { document.body.classList.add("locked"); $("#lock").hidden = false; return; }
  try { await load(); applyLogin(u); boot(); syncHandoff(true); if (hoTok) hoOpenLink(hoTok); }
  catch (e) { console.error(e); toast("저장소를 열 수 없습니다: " + e.message); }
})();
