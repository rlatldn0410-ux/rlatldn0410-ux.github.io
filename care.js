/* 간병인 청구: 간병인은 회원가입한 뒤 신청서를 작성하고, 신청 파일(PDF)을 담당자에게 보냅니다. 신청 내용은 서버에 저장하지 않습니다.
   업무툴 직원은 같은 칸에서 로그인해 그 파일을 열거나 직접 입력하고, 서류(날인 전 PDF·한글파일)를 만듭니다. */
(() => {
  const AGREE_V = "2026-12-26"; // 동의서 문구를 고치면 날짜를 바꿔 주세요 (어떤 동의서에 동의했는지 신청 파일에 남습니다)
  const MAX_DAYS = 92, FEE = 100000, TASKS = ["식사", "활동", "배변", "위생", "기타"];
  const form = $("#care"), log = {}; // log["2026-01-02"] = { h: "10", t: { 식사: true } }
  let staffMode = false, sealer = null; // sealer: 로그인한 사람이 인감을 찍을 수 있으면 { id, ceo }
  const SEALERS = ["김용기", "김시우"]; // 인감 찍기가 보이는 사람 (업무툴 이름). 관리자라도 여기에 없으면 보이지 않습니다
  const val = id => form.elements[id].value.trim();
  const won = n => n.toLocaleString("ko-KR");

  /* ---------- 날짜·금액 ---------- */
  const toDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const birthOk = s => {
    const d = s.replace(/\D/g, ""); if (d.length !== 8) return false;
    const iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
    return ymd(toDate(iso)) === iso && iso >= "1900-01-01" && iso <= ymd();
  };
  const days = () => {
    const a = val("from"), b = val("to"), out = [];
    if (!a || !b || a > b || a < "2000-01-01") return out;
    for (let d = toDate(a); ymd(d) <= b && out.length <= MAX_DAYS; d.setDate(d.getDate() + 1)) out.push(ymd(d));
    return out;
  };
  function collect() {
    const ds = days(), worked = ds.map(d => ({ d, h: Number(log[d]?.h || 0), t: log[d]?.t || {} })).filter(r => r.h > 0);
    const fee = Number(val("fee").replace(/\D/g, "")) || 0, jobNow = form.elements.jobNow.checked;
    return { cgName: val("cgName"), cgBirth: val("cgBirth").replace(/\D/g, ""), cgTel: val("cgTel"), relation: val("relation"), jobFrom: val("jobFrom"), jobTo: jobNow ? "" : val("jobTo"), jobNow,
      ptName: val("ptName"), ptBirth: val("ptBirth").replace(/\D/g, ""), sex: form.elements.sex.value, hospital: val("hospital"),
      from: val("from"), to: val("to"), ds, worked, fee, today: ymd() };
  }

  /* ---------- 화면 전환 ---------- */
  function view(name) { ["load", "auth", "form"].forEach(k => { $("#v-" + k).hidden = k !== name; }); scrollTo({ top: 0, behavior: "instant" }); }
  const say = (id, msg, ok) => { const e = $("#" + id); e.textContent = msg; e.hidden = !msg; e.classList.toggle("ok", !!ok); };
  function tab(up) {
    $("#tabIn").setAttribute("aria-selected", !up); $("#tabUp").setAttribute("aria-selected", up);
    isUp = up; $("#fIn").hidden = up; $("#staffJoin").hidden = !up || !!ticket; drawJoins();
  }
  $("#tabIn").onclick = () => tab(false); $("#tabUp").onclick = () => tab(true);

  /* ---------- 간편가입: 네이버·카카오·구글 (본인 확인은 신청함 care-box/Code.gs가 합니다) ---------- */
  const SOCIAL = {
    naver: { name: "네이버", url: "https://nid.naver.com/oauth2.0/authorize" },
    kakao: { name: "카카오", url: "https://kauth.kakao.com/oauth/authorize" },
    google: { name: "구글", url: "https://accounts.google.com/o/oauth2/v2/auth", more: { scope: "openid" } },
  };
  let isUp = false, byMail = false, ticket = null, social = JSON.parse(localStorage.getItem("care_social") || "{}"); // ticket: 본인 확인을 마치고 가입 정보만 남은 사람 { p, t }
  // 검수 중인 곳은 care.html?naver 처럼 이름을 붙인 주소에서만 켜집니다
  const canUse = p => !!social[p] && (social[p].open || location.search === "?" + p);
  function drawJoins() {
    const any = Object.keys(SOCIAL).some(canUse), f = $("#fUp");
    if ([...f.querySelectorAll("input")].some(e => e.type !== "checkbox" && e.value)) byMail = true; // 적던 내용은 접지 않습니다
    const open = isUp && (byMail || !any || !!ticket);
    $("#joins").hidden = !!ticket || (!isUp && !any); f.hidden = !open;
    document.querySelectorAll("[data-social]").forEach(b => {
      const s = SOCIAL[b.dataset.social], on = canUse(b.dataset.social);
      b.disabled = !on; b.hidden = !isUp && !on; $("span", b).textContent = `${s.name}로 ${isUp ? "가입" : "로그인"}${on ? "" : " (준비 중)"}`;
    });
    $("#byMail").hidden = !isUp; $("#byMail").setAttribute("aria-expanded", open);
    f.querySelectorAll("[data-mail]").forEach(e => { e.hidden = !!ticket; });
    $("#upWho").hidden = !ticket; if (ticket) $("#upWho").innerHTML = `<b>${SOCIAL[ticket.p].name} 확인이 끝났습니다.</b> 아래 내용을 적으면 가입됩니다. 다음부터는 ${SOCIAL[ticket.p].name} 버튼만 누르면 로그인됩니다.`;
  }
  $("#byMail").onclick = () => { byMail = true; drawJoins(); $("#upName").focus(); };
  document.querySelectorAll("[data-social]").forEach(b => { b.onclick = () => {
    const p = b.dataset.social, s = SOCIAL[p]; say("joinMsg", "");
    if (p === "google" && INAPP) { // 구글은 앱 안의 화면에서 로그인을 막습니다
      say("joinMsg", "구글은 카카오톡 같은 앱 안에서 로그인할 수 없습니다. 다른 방법을 고르거나 인터넷 브라우저에서 열어 주세요. ");
      if (KAKAO) $("#joinMsg").insertAdjacentHTML("beforeend", '<a href="kakaotalk://web/openExternal?url=https%3A%2F%2Finsulawcheonan.com%2Fcare">브라우저로 열기</a>');
      return;
    }
    const state = `${p}.${[...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("")}`;
    localStorage.setItem("care_state", JSON.stringify({ state, at: Date.now() }));
    location.href = `${s.url}?${new URLSearchParams({ response_type: "code", client_id: social[p].id, redirect_uri: location.origin + "/care.html", state, ...s.more })}`;
  }; });
  const loadSocial = () => CareBox.info().then(j => { if (!j) return; social = j.social || {}; localStorage.setItem("care_social", JSON.stringify(social)); drawJoins(); });
  // 네이버·카카오·구글에서 돌아왔을 때. 처리했으면 true
  async function socialBack() {
    const q = new URLSearchParams(location.search), state = q.get("state") || "", p = state.split(".")[0];
    if (!Object.keys(SOCIAL).includes(p) || !(q.get("code") || q.get("error"))) return false;
    const kept = read(localStorage, "care_state"); localStorage.removeItem("care_state"); history.replaceState(null, "", location.pathname); tab(true);
    const back = msg => { view("auth"); say("joinMsg", msg); $("#joins").hidden = false; return true; };
    if (q.get("error")) return back(`${SOCIAL[p].name} 확인을 취소했습니다. 다시 하시려면 버튼을 눌러 주세요.`);
    if (kept?.state !== state || Date.now() - kept.at > 18e5) return back("버튼을 누른 곳과 다른 브라우저로 돌아왔습니다. 이 화면에서 버튼을 다시 눌러 주세요.");
    $("#v-load").textContent = `${SOCIAL[p].name} 확인 중입니다. 잠시만 기다려 주세요…`;
    try {
      const j = await CareBox.call("social", "", { p, code: q.get("code"), state });
      if (j.session) { api.enter(j.session); await start(); return true; }
      ticket = { p, t: j.ticket }; tab(true); view("auth");
    } catch (e) { return back(e.msg); }
    return true;
  }

  // 회원 계정은 업무툴과 같은 서버의 가입 기능을 씁니다. 가입 정보에 kind: "care"가 있으면 간병인 회원입니다
  const mine = { get: () => read(localStorage, "care_sess"), set: v => { if (v) localStorage.setItem("care_sess", JSON.stringify(v)); else localStorage.removeItem("care_sess"); } };
  const api = CareApi(mine);
  let member = null, accepted = false; // accepted: 지금 내용이 이미 접수됨 (고치면 풀림)
  // 직원·관리자는 업무툴(app.html)과 같은 계정·같은 로그인을 씁니다. 로그인돼 있으면 자동으로 직원 화면이 됩니다
  const box = () => localStorage.getItem("bj_keep") !== "0" ? localStorage : sessionStorage;
  const read = (b, k) => { try { return JSON.parse(b.getItem(k)); } catch { return null; } };
  const staffApi = CareApi({ get: () => read(box(), "bj_sess"), set: v => { if (v) box().setItem("bj_sess", JSON.stringify(v)); else box().removeItem("bj_sess"); } });
  function staffUser() {
    const s = read(box(), "bj_sess"), c = read(localStorage, "bj_me");
    return s?.rt && c?.me && c.uid === s.uid && c.me.status === "approved" ? c.me : null;
  }
  // 업무툴이 로그인 직후 하는 것과 같은 확인: 직원 명단에서 내 정보를 받아 저장
  async function staffCheck() {
    const j = await staffApi.rpc("touch", { v: "L3.0" }), z = Array.isArray(j) ? j[0] : j, s = read(box(), "bj_sess");
    if (!z?.status) throw { msg: "일반회원이나 직원으로 등록된 계정이 아닙니다. 회원가입을 먼저 해 주세요." };
    localStorage.setItem("bj_me", JSON.stringify({ t: Date.now(), uid: s.uid, me: { id: s.uid, email: s.email, name: z.name || "", org: z.org || "", phone: z.phone || "", role: z.role, status: z.status } }));
    if (z.status !== "approved") throw { msg: z.status === "pending" ? "아직 가입 승인 전인 직원 계정입니다. 관리자에게 승인을 요청해 주세요." : "이용할 수 없는 직원 계정입니다." };
    return staffUser();
  }
  async function start() {
    // 업무툴에서 열었으면(?staff) 이 브라우저에 간병인 로그인이 남아 있어도 직원 화면을 엽니다
    if (api.signedIn() && !(location.search === "?staff" && staffApi.signedIn())) {
      try { member = await api.member(); } catch (e) { view("auth"); return say("inMsg", e.msg); }
      if (member) { $("#meName").textContent = member.name; $("#meInfo").textContent = "일반회원"; fillMember(); loadTels(); return view("form"); }
      await api.logout();
    }
    const me = staffUser() || (staffApi.signedIn() ? await staffCheck().catch(() => null) : null);
    if (!me) return view("auth");
    const nm = (me.name || "").replace(/\s/g, ""); if (SEALERS.includes(nm)) sealer = { id: me.id, ceo: nm === "김용기" };
    staffMode = true; $("#meName").textContent = me.name || "직원"; $("#meInfo").textContent = me.role === "admin" ? "관리자 로그인" : "직원 로그인";
    $("#inbox").hidden = $("#cgSet").hidden = false; $("#tels").hidden = me.role !== "admin"; showReqs(me.role === "admin"); showSeals(me.role === "admin"); if (CARE_BOX) loadBiz(); $("#agWho").textContent = "간병인과 환자"; $("#staffHint").textContent = "담당자를 한 명 선택해 주세요."; $("#go").textContent = GO();
    $("#inApp").hidden = !INAPP; view("form");
  }
  const GO = () => staffMode ? "서류 만들기" : "신청하기";
  // 회원의 인적사항은 가입 정보를 그대로 씁니다 (칸은 보이지 않음)
  function fillMember() { form.elements.cgName.value = member.name; form.elements.cgBirth.value = member.birth; form.elements.cgTel.value = member.phone; }
  $("#out").onclick = async () => { if (TEST) { location.href = "care.html"; return; } if (staffMode) { await staffApi.logout(); localStorage.removeItem("bj_me"); } else await api.logout(); location.reload(); };

  $("#staff").innerHTML = CARE_STAFF.map(n => `<label><input type="radio" name="staff" value="${esc(n)}"><span>${esc(n)} 담당자</span></label>`).join("");

  /* ---------- 이체확인증: 기기 안에서 장마다 JPEG로 바꿔 보냅니다 ---------- */
  const MAX_PAGES = 10, MAX_CHARS = 8e6;
  let files = []; // [{ name, pages: [dataURL] }]
  const pageCount = () => files.reduce((n, f) => n + f.pages.length, 0);
  function drawFiles() {
    $("#fileList").innerHTML = files.map((f, i) => `<li><img src="${f.pages[0]}" alt=""><span>${esc(f.name)}<small>${f.pages.length}장</small></span><button type="button" class="link" data-rm="${i}" aria-label="${esc(f.name)} 삭제">삭제</button></li>`).join("");
  }
  const loadPdfJs = () => window.pdfjsLib ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement("script"); s.src = "bosang/vendor/pdf.min.js"; s.onload = res; s.onerror = rej; document.head.append(s); });
  async function toPages(f, used = pageCount(), opt = { max: 1600, q: .8 }) { // used: 이미 올린 장수
    if (f.size > 20 * 1024 * 1024) throw { msg: "20MB보다 큰 파일입니다." };
    if (!(f.type === "application/pdf" || /\.pdf$/i.test(f.name))) {
      const u = URL.createObjectURL(f); try { return [await toJpeg(u, opt)]; } catch { throw { msg: "JPG 또는 PDF 파일을 올려 주세요." }; } finally { URL.revokeObjectURL(u); }
    }
    await loadPdfJs(); pdfjsLib.GlobalWorkerOptions.workerSrc = "bosang/vendor/pdf.worker.min.js";
    let doc;
    try { doc = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/", cMapPacked: true }).promise; }
    catch (e) { throw { msg: e?.name === "PasswordException" ? "암호가 걸린 PDF입니다. 암호를 풀거나 화면을 캡처해 올려 주세요." : "PDF를 읽지 못했습니다." }; }
    try {
      if (doc.numPages + used > MAX_PAGES) throw { msg: `모두 합쳐 ${MAX_PAGES}장까지 올릴 수 있습니다.` };
      const out = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: opt.max / Math.max(v1.width, v1.height) }), c = document.createElement("canvas");
        c.width = vp.width; c.height = vp.height; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: g, viewport: vp }).promise; out.push(c.toDataURL("image/jpeg", opt.q));
      }
      return out;
    } finally { doc.destroy(); }
  }
  $("#files").addEventListener("change", async e => {
    e.stopPropagation(); const el = e.target, list = [...el.files]; el.value = ""; el.disabled = true; $("#go").disabled = true;
    const bad = [];
    for (const f of list) {
      try {
        const pages = await toPages(f);
        if (pageCount() + pages.length > MAX_PAGES) throw { msg: `모두 합쳐 ${MAX_PAGES}장까지 올릴 수 있습니다.` };
        if ([...files, { pages }].reduce((n, x) => n + x.pages.join("").length, 0) > MAX_CHARS) throw { msg: "첨부 용량이 너무 큽니다." };
        files.push({ name: f.name, pages }); accepted = false;
      } catch (err) { bad.push(`${f.name}: ${err.msg || "파일을 읽지 못했습니다."}`); }
    }
    el.disabled = false; $("#go").disabled = false; drawFiles(); fail("files", bad.join("\n"));
  });
  $("#fileList").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (b) { files.splice(+b.dataset.rm, 1); accepted = false; drawFiles(); fail("files", ""); } });

  async function busy(btn, msgId, fn) {
    if (btn.disabled) return; btn.disabled = true; say(msgId, "");
    try { await fn(); } catch (e) { say(msgId, e.msg || "처리하지 못했습니다. 다시 시도해 주세요."); } finally { btn.disabled = false; }
  }
  $("#fIn").addEventListener("submit", e => { e.preventDefault(); const f = e.target.elements;
    busy($("#inBtn"), "inMsg", async () => {
      if (!f.email.value.trim() || !f.pw.value) throw { msg: "아이디와 비밀번호를 입력해 주세요." };
      await api.login(f.email.value.trim(), f.pw.value); f.pw.value = "";
      const s = mine.get();
      if (!s.meta) { // 간병인 회원이 아니면 업무툴 직원 로그인으로 옮깁니다
        mine.set(null); box().setItem("bj_sess", JSON.stringify(s));
        try { await staffCheck(); } catch (err) { await staffApi.logout(); throw err; }
      }
      await start();
    }); });

  $("#fUp").addEventListener("submit", e => { e.preventDefault(); const f = e.target.elements;
    busy($("#upBtn"), "upMsg", async () => {
      const name = f.name.value.trim(), birth = f.birth.value.replace(/\D/g, ""), phone = f.phone.value.trim(), email = f.email.value.trim();
      const stop = (el, msg) => { el.focus(); throw { msg }; };
      if (!name) stop(f.name, "성명을 입력해 주세요.");
      if (!birthOk(birth)) stop(f.birth, "생년월일 8자리를 입력해 주세요. 예: 19800131");
      if (!/^0\d{8,10}$/.test(phone.replace(/\D/g, ""))) stop(f.phone, "연락처를 확인해 주세요.");
      if (!ticket) { // 네이버·카카오·구글로 확인한 사람은 이메일과 비밀번호를 적지 않습니다
        if (!/^\S+@\S+\.\S+$/.test(email)) stop(f.email, "이메일을 확인해 주세요.");
        if (f.pw.value.length < 8) stop(f.pw, "비밀번호는 8자 이상으로 정해 주세요.");
        if (f.pw.value !== f.pw2.value) stop(f.pw2, "비밀번호 확인이 맞지 않습니다.");
      }
      if (!f.upUse.checked) stop(f.upUse, "개인정보 수집·이용에 동의해야 가입할 수 있습니다.");
      if (!f.upGive.checked) stop(f.upGive, "개인정보 제3자 제공에 동의해야 가입할 수 있습니다.");
      // 직원이 간병인 쪽에 잘못 가입하면 같은 이메일로 직원 가입을 할 수 없으므로 한 번 더 묻습니다
      if (CARE_STAFF.includes(name.replace(/\s/g, "")) && !confirm(`「${name}」은 천안지사 담당자 이름과 같습니다.\n\n직원이면 「취소」를 누르고 업무툴의 「직원 가입」에서 신청해 주세요.\n직원이 아니면 「확인」을 눌러 주세요.`)) throw { msg: "직원은 업무툴의 「직원 가입」에서 신청해 주세요." };
      // org는 업무툴 관리자 화면의 소속 칸에 나옵니다. 직원 가입 신청과 헷갈리지 않게 적어 둡니다
      if (ticket) {
        const j = await CareBox.call("socialJoin", "", { ticket: ticket.t, name, birth, phone, agree: AGREE_V }).catch(e => { if (e.code === "ticket") { ticket = null; tab(true); say("joinMsg", e.msg); } throw e; });
        e.target.reset(); ticket = null; api.enter(j.session); return start();
      }
      const inn = await api.signup(email, f.pw.value, { kind: "care", name, birth, phone, org: "간병인 회원 (직원 아님·승인 금지)", agree: AGREE_V });
      e.target.reset();
      if (inn) return start();
      tab(false); $("#fIn").elements.email.value = email;
      say("inMsg", "가입됐습니다. 확인 메일이 왔다면 메일 속 링크를 누른 뒤 로그인해 주세요.", true);
    }); });
  $("#fUp").elements.phone.addEventListener("input", e => { e.target.value = fmtPhone(e.target.value); });

  /* ---------- 관리자: 업무툴 직원 명단에서 담당자 번호를 불러옵니다. 복사한 목록을 care-api.js의 CARE_TEL에 넣습니다 ---------- */
  let telText = "";
  $("#telGet").onclick = () => busy($("#telGet"), "telMsg", async () => {
    const rows = await staffApi.staffPhones(), bare = v => String(v || "").replace(/\s/g, "");
    const list = CARE_STAFF.map(name => {
      const tels = [...new Set(rows.filter(r => bare(r.name) === name).map(r => String(r.phone || "").replace(/\D/g, "")).filter(t => /^01\d{8,9}$/.test(t)))];
      // 같은 이름에 번호가 둘이면 엉뚱한 사람에게 갈 수 있어 넣지 않습니다
      return { name, tel: tels.length === 1 ? tels[0].replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") : "", why: tels.length > 1 ? "번호가 여러 개" : "없음" };
    }), ok = list.filter(x => x.tel);
    $("#telList").innerHTML = list.map(x => `<li><span>${esc(x.name)}</span><span>${esc(x.tel || x.why)}</span></li>`).join("");
    telText = ok.map(x => `${x.name} ${x.tel}`).join("\n"); $("#telCopy").hidden = !ok.length;
    say("telMsg", `담당자 ${list.length}명 중 ${ok.length}명의 번호를 찾았습니다.`, true);
  });
  $("#telCopy").onclick = async () => {
    try { await navigator.clipboard.writeText(telText); say("telMsg", "복사했습니다.", true); }
    catch { say("telMsg", "복사하지 못했습니다. 아래 목록을 길게 눌러 복사해 주세요."); }
  };

  /* ---------- 시험용 페이지(care.html?test): 가입 없이 예시 내용으로 신청 과정을 눌러 봅니다. 간병인 이름은 늘 「시험 간병인」입니다 ---------- */
  const TEST = new URLSearchParams(location.search).has("test");
  function startTest() {
    member = { name: "시험 간병인", birth: "19700101", phone: "010-0000-0000" };
    $("#meName").textContent = member.name; $("#meInfo").textContent = "시험용"; $("#out").textContent = "시험 끝내기"; $("#testNote").hidden = false;
    const ago = n => ymd(new Date(Date.now() - n * 864e5)), c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = 900; c.height = 500; x.fillStyle = "#fff"; x.fillRect(0, 0, 900, 500); x.fillStyle = "#1c355e"; x.font = "700 52px sans-serif"; x.fillText("시험용 이체확인증", 60, 120); x.font = "32px sans-serif"; x.fillText("실제 이체 내역이 아닙니다.", 60, 190);
    put({ cgName: member.name, cgBirth: member.birth, cgTel: member.phone, relation: "간병인(가족 아님)", jobFrom: ago(10), jobTo: ago(1), ptName: "홍길동", ptBirth: "19500101", sex: "남", hospital: "시험병원", from: ago(3), to: ago(1), fee: FEE, staff: "김시우", agree: AGREE_V,
      days: [[3, 8], [2, 10], [1, 9]].map(([n, h]) => ({ d: ago(n), h, t: ["식사", "활동"] })) }, [c.toDataURL("image/jpeg", .85)]);
    form.elements.okFact.checked = true; view("form");
  }

  // 신청 내용을 신청서 칸에 채웁니다
  function put(p, slips) {
    const el = form.elements;
    reset(); $("#result").hidden = true; $$(".err", form).forEach(x => fail(x.id.slice(0, -2), ""));
    ["cgName", "cgBirth", "cgTel", "relation", "jobFrom", "jobTo", "ptName", "ptBirth", "hospital", "from", "to"].forEach(k => { el[k].value = p[k]; });
    el.fee.value = p.fee ? won(p.fee) : ""; el.jobNow.checked = el.jobTo.disabled = !p.jobTo;
    $$("[name=sex],[name=staff]", form).forEach(r => { r.checked = r.value === p[r.name]; });
    days().forEach(d => { log[d] = { h: "0", t: {} }; });
    p.days.forEach(r => { log[r.d] = { h: String(r.h), t: Object.fromEntries(r.t.map(k => [k, true])) }; });
    ["agUse", "agHealth", "agGive", "agPatient"].forEach(k => { el[k].checked = !!p.agree; }); // 사실 확인(okFact)은 직원이 직접 체크
    files = slips.length ? [{ name: "이체확인증", pages: slips }] : [];
    drawFiles(); $("#log").dataset.key = "-"; drawLog(); total(); staffTel();
  }
  /* ---------- 직원: 간병인이 보낸 신청 ---------- */
  // 신청 PDF를 읽어 신청서에 채웁니다
  async function openReq(file, msgId) {
    const { p, slips } = await CareFile.read(file); put(p, slips);
    say(msgId, `${p.cgName}님의 신청을 불러왔습니다. 내용을 확인하고 맨 아래에서 「서류 만들기」를 눌러 주세요.`, true);
  }
  $("#reqFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    say("reqMsg", "");
    try { await openReq(f, "reqMsg"); } catch (err) { say("reqMsg", err.msg || "파일을 읽지 못했습니다."); }
  });
  // 신청함 목록: 직원은 자기 앞으로 온 신청만, 관리자는 전부 봅니다 (서버가 가려서 보냄)
  async function showReqs(admin) {
    if (!CARE_BOX) { // 관리자에게만 연결 안내를 보여 줍니다
      $("#reqs").hidden = false; $("#inbox").open = true;
      if (admin) $("#reqsHint").innerHTML = `신청함을 한 번 연결하면 일반회원이 신청하는 즉시 여기에 목록으로 나옵니다. <a href="care-box/">신청함 연결하기</a>`;
      return;
    }
    $("#reqs").hidden = false; $("#reqsRe").hidden = false;
    $("#reqsHint").textContent = admin ? "모든 담당자에게 온 신청입니다. 열기를 누르면 작성한 내용이 바로 열리고, 고쳐서 PDF나 한글파일로 받을 수 있습니다." : "나를 담당자로 고른 신청입니다. 열기를 누르면 작성한 내용이 바로 열리고, 고쳐서 PDF나 한글파일로 받을 수 있습니다.";
    await loadReqs();
  }
  const loadReqs = () => busy($("#reqsRe"), "reqsMsg", async () => {
    say("reqsMsg", "불러오는 중…", true);
    const { rows, admin } = await CareBox.call("list", await staffApi.token());
    if (admin) CareBox.sync(await staffApi.token());
    const md = s => `${+s.slice(5, 7)}/${+s.slice(8)}`, at = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    $("#reqList").innerHTML = rows.map(r => `<li><div><b>${esc(r.name)}</b> → 환자 ${esc(r.pt)}${r.seen ? "" : `<span class="new">새 신청</span>`}<small>${esc(r.staff)} 담당자 · 간병 ${md(r.from)}~${md(r.to)} (${Number(r.days)}일) · ${esc(r.phone)}</small><small>${at(r.at)} 신청${r.seen ? ` · ${esc(r.seen)} 확인` : ""}</small></div><button type="button" class="cta" data-id="${esc(r.id)}" aria-label="${esc(r.name)} 신청 열기">열기</button></li>`).join("");
    say("reqsMsg", rows.length ? "" : "아직 들어온 신청이 없습니다. 일반회원이 신청하면 여기에 바로 나옵니다.", true);
  });
  $("#reqsRe").onclick = loadReqs;
  $("#reqList").addEventListener("click", e => {
    const b = e.target.closest("[data-id]"); if (!b) return;
    busy(b, "reqsMsg", async () => {
      say("reqsMsg", "신청을 여는 중…", true);
      const { pdf } = await CareBox.call("get", await staffApi.token(), { id: b.dataset.id });
      await openReq(new File([Uint8Array.from(atob(pdf), c => c.charCodeAt(0))], "신청.pdf", { type: "application/pdf" }), "reqsMsg");
      b.closest("li").querySelector(".new")?.remove(); $("#care").scrollIntoView({ block: "start" });
    });
  });

  /* ---------- 청구 신청 ---------- */
  function drawLog() {
    const ds = days(), el = $("#log"), many = ds.length > MAX_DAYS;
    $("#logHint").textContent = many ? `한 번에 ${MAX_DAYS}일까지 신청할 수 있습니다. 기간을 나누어 신청해 주세요.`
      : ds.length ? "날짜마다 실제 간병한 시간과 업무를 표시해 주세요. 간병하지 않은 날은 0을 적습니다." : "간병기간을 입력하면 날짜별 작성란이 나타납니다.";
    if (el.dataset.key === ds.join()) return;
    el.dataset.key = ds.join();
    el.innerHTML = many ? "" : ds.map(d => {
      const [, m, dd] = d.split("-"), n = `${+m}월 ${+dd}일`, r = log[d] || { t: {} };
      return `<div class="day" role="group" aria-label="${n} 간병" data-d="${d}"><b>${n} (${"일월화수목금토"[toDate(d).getDay()]})</b>
        <label class="hrs"><input type="text" inputmode="decimal" maxlength="4" aria-label="${n} 간병시간" value="${esc(r.h || "")}">시간</label>
        <div class="tasks">${TASKS.map(k => `<label><input type="checkbox" value="${k}" aria-label="${n} ${k === "기타" ? k : k + "보조"}" ${r.t[k] ? "checked" : ""}><span>${k}</span></label>`).join("")}</div></div>`;
    }).join("");
  }
  form.addEventListener("input", e => {
    const t = e.target, day = t.closest(".day");
    if (day) {
      const r = log[day.dataset.d] ||= { h: "", t: {} };
      if (t.type === "checkbox") r.t[t.value] = t.checked; else { t.value = t.value.replace(/[^\d.]/g, ""); r.h = t.value; }
      t.removeAttribute("aria-invalid"); $("#log-e").hidden = true;
    } else if (t.name) fail(t.name, "");
    if (t.name === "staff") staffTel();
    if (t.name === "cgTel" || t.name === "staffTel") t.value = fmtPhone(t.value);
    if (t.name === "fee") { const n = t.value.replace(/\D/g, ""); t.value = n ? won(Number(n)) : ""; }
    if (t.name === "jobNow") { form.elements.jobTo.disabled = t.checked; fail("jobTo", ""); }
    if (t.name === "from" || t.name === "to") drawLog();
    accepted = false; $("#result").hidden = true; total();
  });
  function total() { const v = collect(), n = v.worked.length; $("#total").textContent = n && v.fee ? `${won(v.fee * n)}원 (${n}일)` : "–"; }

  /* ---------- 입력 확인 ---------- */
  function fail(id, msg) {
    const e = $(`#${id}-e`); if (!e) return;
    e.textContent = msg; e.hidden = !msg;
    const el = $("#" + id); if (el) { msg ? el.setAttribute("aria-invalid", "true") : el.removeAttribute("aria-invalid"); el.setAttribute("aria-describedby", id + "-e"); }
  }
  let tels = null; // 신청함이 업무툴 직원 명단에서 가져온 번호
  async function loadTels() {
    const j = await CareBox.call("tels", await api.token()).catch(() => null);
    if (!j?.tels || !Object.keys(j.tels).length) return;
    tels = j.tels; if (form.elements.staff?.value && !(form.elements.staffTel.value && !form.elements.staffTel.readOnly)) staffTel(); // 직접 적은 번호는 지우지 않습니다
  }
  // 고른 담당자의 연락처를 채웁니다. 등록된 번호가 없으면 신청자가 적을 수 있고, 비워 두어도 됩니다
  function staffTel() {
    const name = form.elements.staff?.value, tel = (tels || CARE_TEL)[name] || "", el = form.elements.staffTel;
    $("#telBox").hidden = staffMode || !name; el.value = tel; el.readOnly = !!tel; fail("staffTel", "");
    $("#staffTelHint").textContent = tel ? "신청하기를 누르면 이 번호로 문자가 열립니다." : `등록된 번호가 없습니다. ${name} 담당자의 번호를 알면 적어 주세요.`;
  }
  function validate(v) {
    const bad = {}, need = (id, ok, msg) => { if (!ok && !bad[id]) bad[id] = msg; };
    need("cgName", v.cgName, "간병인 성명을 입력해 주세요.");
    need("cgBirth", birthOk(v.cgBirth), "생년월일 8자리를 입력해 주세요. 예: 19800131");
    need("cgTel", /^0\d{8,10}$/.test(v.cgTel.replace(/\D/g, "")), "연락처를 확인해 주세요.");
    need("relation", v.relation, "환자와의 관계를 선택해 주세요.");
    need("jobFrom", v.jobFrom, "재직 시작일을 입력해 주세요.");
    need("jobFrom", v.jobFrom <= v.today, "재직 시작일은 오늘보다 늦을 수 없습니다.");
    need("jobTo", v.jobNow || v.jobTo, "재직 종료일을 입력하거나 ‘현재 재직 중’을 선택해 주세요.");
    need("jobTo", v.jobNow || v.jobTo >= v.jobFrom, "재직 종료일이 시작일보다 빠릅니다.");
    need("ptName", v.ptName, "환자명을 입력해 주세요.");
    need("ptBirth", birthOk(v.ptBirth), "생년월일 8자리를 입력해 주세요. 예: 19800131");
    need("sex", v.sex, "성별을 선택해 주세요.");
    need("hospital", v.hospital, "병원 이름을 입력해 주세요.");
    need("from", v.from, "간병 시작일을 입력해 주세요.");
    need("from", !v.jobFrom || v.from >= v.jobFrom, "간병 시작일이 재직 시작일보다 빠릅니다.");
    need("to", v.to, "간병 종료일을 입력해 주세요.");
    need("to", v.to >= v.from, "간병 종료일이 시작일보다 빠릅니다.");
    need("to", v.to <= v.today, "아직 지나지 않은 날짜는 신청할 수 없습니다.");
    need("to", v.jobNow || !v.jobTo || v.to <= v.jobTo, "간병 종료일이 재직 종료일보다 늦습니다.");
    need("to", v.ds.length <= MAX_DAYS, `한 번에 ${MAX_DAYS}일까지 신청할 수 있습니다.`);
    need("fee", v.fee > 0, "1일 간병료를 입력해 주세요.");
    $$(".day").forEach(el => {
      const r = log[el.dataset.d] || { h: "", t: {} }, i = $("input[type=text]", el), n = Number(r.h);
      const okH = /^\d+(\.\d+)?$/.test(r.h) && n <= 24, okT = n === 0 || TASKS.some(k => r.t[k]);
      okH ? i.removeAttribute("aria-invalid") : i.setAttribute("aria-invalid", "true");
      const name = $("b", el).textContent;
      need("log", okH, `${name} 간병시간을 0~24 사이로 입력해 주세요.`); need("log", okT, `${name}에 한 간병 업무를 선택해 주세요.`);
    });
    need("log", !v.ds.length || v.worked.length, "간병한 날이 하루 이상 있어야 합니다.");
    need("okFact", form.elements.okFact.checked, "내용을 확인하고 체크해 주세요.");
    need("staff", form.elements.staff?.value, "담당자를 선택해 주세요.");
    need("staffTel", staffMode || !form.elements.staffTel.value || /^01\d{8,9}$/.test(form.elements.staffTel.value.replace(/\D/g, "")), "휴대폰 번호를 확인해 주세요.");
    ["agUse", "agHealth", "agGive"].forEach(k => need(k, form.elements[k].checked, "동의해야 신청할 수 있습니다."));
    need("agPatient", form.elements.agPatient.checked, `${$("#agWho").textContent}의 동의를 받은 뒤 체크해 주세요.`);
    $$(".err", form).forEach(e => fail(e.id.slice(0, -2), bad[e.id.slice(0, -2)] || ""));
    const first = $$(".err", form).find(e => !e.hidden);
    if (first) {
      const id = first.id.slice(0, -2), el = id === "sex" || id === "staff" ? $(`[name=${id}]`) : id === "log" ? $("#log [aria-invalid=true]") || first : $("#" + id);
      el.focus({ preventScroll: true }); (id === "log" ? el : first).scrollIntoView({ block: "center" });
    }
    return !first;
  }

  function reset() {
    form.reset(); Object.keys(log).forEach(k => delete log[k]);
    form.elements.fee.value = won(FEE); form.elements.jobTo.disabled = false;
    ["from", "to", "jobFrom", "jobTo"].forEach(id => { form.elements[id].max = ymd(); });
    files = []; drawFiles(); drawLog(); total(); staffTel();
  }
  // 카카오톡 같은 앱 안의 브라우저: 가입·첨부·신청은 되지만 파일 저장과 공유는 되지 않습니다
  const KAKAO = /KAKAOTALK/i.test(navigator.userAgent), INAPP = KAKAO || /NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(navigator.userAgent);
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent), MOBILE = IOS || /Android/.test(navigator.userAgent);
  // 앱 안의 브라우저는 문자 주소를 막으면 화면이 오류로 바뀔 수 있어, 접수 화면은 두고 보이지 않는 틀에서 엽니다
  const openSms = u => { if (!INAPP) { location.href = u; return; } const f = document.createElement("iframe"); f.hidden = true; f.src = u; document.body.append(f); setTimeout(() => f.remove(), 3000); };
  const addJs = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej({ msg: "서류 만드는 기능을 불러오지 못했습니다. 다시 눌러 주세요." }); document.head.append(s); });

  /* ---------- 인감: SEALERS에 있는 사람이 서류를 확인한 뒤 직접 눌러야 찍힙니다 ----------
     인감 이미지는 찍는 사람의 브라우저에만 둡니다. 저장소(공개)나 서버로 보내지 않습니다 */
  const smsg = (el, m, ok) => { const e = $(".smsg", el); e.textContent = m; e.hidden = !m; e.classList.toggle("ok", !!ok); };
  const sealKey = () => `care_seal_${sealer.id}`;
  /* ---------- 사업자등록증: 신청함(비공개)에 하나만 두고, 직원이 만드는 모든 PDF에 자동으로 묶습니다. 간병인에게는 신청함이 보내지 않습니다 ---------- */
  let bizCan = false, biz = [], bizWhy = "wait", bizReady = Promise.resolve(); // bizWhy: 못 묶는 까닭 (빈칸이면 묶임)
  // 서류 결과 옆에 나오는 안내. 등록할 수 있는 사람에게는 그 자리에 등록 버튼도 나옵니다
  const bizNote = () => bizCan && bizWhy === "none" ? `사업자등록증이 아직 없습니다. 한 번만 등록하면 이 PDF와 모든 직원의 PDF에 자동으로 묶입니다.<br><button type="button" class="cta" data-bizadd>사업자등록증 등록</button><span class="bizstat" role="status"></span>` : ({ "": "사업자등록증이 자동으로 함께 묶입니다.", none: `사업자등록증이 아직 등록되지 않아 PDF에 들어가지 않습니다. ${SEALERS.join(", ")}님이 한 번 등록하면 자동으로 묶입니다.`, old: "사업자등록증은 구글 스크립트를 새 코드로 바꾼 뒤부터 자동으로 묶입니다." })[bizWhy] ?? "사업자등록증을 불러오지 못했습니다. 잠시 뒤 다시 만들어 주세요.";
  // 직원이면 누구에게나 보입니다. 등록할 수 없거나 묶이지 않으면 까닭을 적습니다
  function drawBiz(can, err) {
    bizCan = can;
    const me = staffUser() || {}, nm = (me.name || "").replace(/\s/g, "");
    $("#biz").hidden = false;
    $("#bizHint").innerHTML = bizWhy === "old" ? `구글 스크립트를 새 코드로 한 번 바꾸면 모든 직원의 PDF에 자동으로 묶을 수 있습니다. <a href="care-box/update">코드 바꾸는 방법</a>`
      : bizWhy === "fail" ? `사업자등록증을 불러오지 못했습니다. ${esc(err || "")} 「새로고침」을 눌러 주세요.`
      : biz.length ? "모든 직원이 만드는 PDF에 자동으로 묶입니다. 승인은 필요 없습니다."
      : can ? "아직 등록되지 않았습니다. 한 번만 등록하면 모든 직원이 만드는 PDF에 자동으로 묶입니다."
      : SEALERS.includes(nm) ? `아직 등록되지 않았습니다. 「${esc(me.name)}」 이름으로 먼저 연결된 다른 계정이 있어 이 계정으로는 등록할 수 없습니다. 평소 쓰던 계정으로 로그인해 주세요.`
      : `아직 등록되지 않았습니다. 이 계정의 이름은 「${esc(me.name || "없음")}」입니다. 등록은 업무툴 이름이 ${SEALERS.join(", ")}인 계정만 할 수 있습니다.`;
    $("#bizImg").hidden = !biz.length; if (biz.length) $("#bizImg").src = biz[0];
    $("#bizBtn").textContent = biz.length ? "다른 파일로 바꾸기" : "사업자등록증 등록"; $("#biz label").hidden = !can || bizWhy === "old" || bizWhy === "fail";
    $$(".biznote").forEach(e => { e.innerHTML = bizNote(); });
  }
  async function putBiz(pages) { await CareBox.call("bizSet", await staffApi.token(), { pdf: await toB64(await makePdf(pages)) }); biz = pages; bizWhy = ""; }
  const loadBiz = () => bizReady = (async () => {
    const mine = sealer ? readBiz(sealer.id) : [], key = `care_biz_${sealer?.id}`; let can = !!sealer, err = ""; // mine: 전에 이 기기에만 등록해 둔 것
    try {
      const j = await CareBox.call("bizGet", await staffApi.token()); can = j.can;
      biz = j.pdf ? await CareFile.images(fromB64(j.pdf)) : []; bizWhy = biz.length ? "" : "none";
      if (can && mine.length) {
        if (!biz.length) { await putBiz(mine); say("bizMsg", "이 기기에 등록해 둔 사업자등록증을 모든 직원이 쓰도록 옮겼습니다.", true); }
        localStorage.removeItem(key);
      }
    } catch (e) { biz = mine; bizWhy = e.code === "bad_request" ? "old" : "fail"; err = e.msg; }
    drawBiz(can, err);
  })();
  // 서류를 만들기 직전에: 다 불러올 때까지 기다리고, 실패했으면 한 번 더 불러옵니다
  async function useBiz() { if (bizWhy === "fail") loadBiz(); await Promise.race([bizReady, new Promise(r => setTimeout(r, 30000))]); return biz; }
  $("#bizRe").onclick = () => busy($("#bizRe"), "bizMsg", loadBiz);
  $("#bizImg").onclick = e => e.target.classList.toggle("big");
  document.addEventListener("click", e => { if (e.target.closest("[data-bizadd]")) $("#bizFile").click(); });
  $("#bizFile").onchange = async e => {
    const el = e.target, f = el.files[0]; el.value = ""; if (!f) return;
    const tell = (m, ok) => { say("bizMsg", m, ok); $$(".bizstat").forEach(x => { x.textContent = m; x.classList.toggle("ok", !!ok); }); };
    tell("등록하는 중…", true); el.disabled = true;
    try {
      await bizReady; const pages = await toPages(f, 0, { max: 2000, q: .9 }); if (pages.length > 3) throw { msg: "사업자등록증은 3장까지 등록할 수 있습니다." };
      await putBiz(pages); drawBiz(true); tell("등록했습니다. 이제 모든 직원의 PDF에 자동으로 묶입니다.", true);
    } catch (err) { tell(err.msg || "사업자등록증을 등록하지 못했습니다. 다시 시도해 주세요."); }
    el.disabled = false;
  };
  const readBiz = id => { const a = read(localStorage, `care_biz_${id}`); return Array.isArray(a) ? a.filter(s => /^data:image\/jpeg;base64,/.test(s)) : []; };
  // 사진에서 도장(붉은색이나 진한 색)만 남기고, 배경은 희게 만든 뒤 도장에 맞춰 자릅니다
  async function cutSeal(file) {
    const u = URL.createObjectURL(file); let img;
    try { img = await loadImg(u); } catch { throw { msg: "이미지를 읽지 못했습니다. JPG나 PNG 파일로 다시 골라 주세요." }; } finally { URL.revokeObjectURL(u); }
    const k = Math.min(5, 1200 / Math.max(img.width, img.height)), c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, c.width, c.height);
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data, cols = new Uint32Array(c.width), rows = new Uint32Array(c.height); let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
      if ((d[i] === hi && hi - lo > 40) || hi < 100) { const p = i / 4; cols[p % c.width]++; rows[p / c.width | 0]++; n++; } else d[i] = d[i + 1] = d[i + 2] = 255;
    }
    if (n < 200 || n > c.width * c.height * .8) throw { msg: "도장을 찾지 못했습니다. 흰 종이에 찍은 도장을 가까이에서 찍은 사진으로 골라 주세요." };
    x.putImageData(im, 0, 0);
    const edge = a => [a.findIndex(v => v > 1), a.length - 1 - [...a].reverse().findIndex(v => v > 1)], [l, r] = edge(cols), [t, b] = edge(rows), o = document.createElement("canvas"), z = Math.min(1, 400 / Math.max(r - l + 1, b - t + 1));
    o.width = Math.round((r - l + 1) * z); o.height = Math.round((b - t + 1) * z);
    const g = o.getContext("2d"); g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, l, t, r - l + 1, b - t + 1, 0, 0, o.width, o.height);
    return o.toDataURL("image/png");
  }
  // ask가 있으면 직원의 날인 요청을 처리합니다: { slips, by, done(pdf), back(이유) }
  async function sealBox(v, p, el, ask) {
    const src = localStorage.getItem(sealKey()), slips = ask ? ask.slips : files.flatMap(f => f.pages);
    const tell = (m, ok) => smsg(el, m, ok);
    const show = async seal => $(".pages:not(.slips)", el).replaceChildren(...(await CareDocs.render(v, seal)).map((c, i) => { const s = CareDocs.shrink(c, 420); s.setAttribute("role", "img"); s.setAttribute("aria-label", `서류 ${i + 1}쪽`); c.className = "big"; s.onclick = () => { s.replaceWith(c); c.scrollIntoView({ block: "nearest" }); }; c.onclick = () => c.replaceWith(s); return s; }));
    el.innerHTML = `<b>${ask ? `${esc(ask.by)}님의 날인 요청` : "인감 찍기"}</b><p>아래 서류의 이름, 날짜, 시간, 금액을 확인한 뒤 ${ask ? "승인해" : "찍어"} 주세요. 서류를 누르면 크게 보입니다.</p><div class="pages"></div>${ask ? slips.length ? `<p>첨부된 이체확인증 ${slips.length}장</p><div class="pages slips">${slips.map((s, i) => `<img src="${esc(s)}" alt="이체확인증 ${i + 1}">`).join("")}</div>` : "<p>첨부된 이체확인증이 없습니다.</p>" : ""}
      ${ask ? `<p class="biznote">${bizNote()}</p>` : ""}
      ${src ? `<div class="sealrow"><img alt="등록된 인감" src="${esc(src)}"><button type="button" class="link" data-del>인감 지우기</button></div>
      <label class="ok"><input type="checkbox" data-ok><span>${sealer.ceo ? "" : "김용기 대표의 허락을 받았고, "}서류 내용이 실제 재직·간병 사실과 같음을 확인했습니다.</span></label>
      <button type="button" class="cta wide" data-seal disabled>${ask ? "승인하고 인감 찍기" : "인감 찍고 PDF 저장"}</button>` : `<label class="cta file"><span>인감 이미지 등록</span><input type="file" data-sealfile accept="image/png,image/jpeg"></label>
      <p>한 번만 등록하면 됩니다. 이미지는 이 기기의 브라우저에만 저장되고 홈페이지에는 올라가지 않습니다. 여럿이 함께 쓰는 PC에는 등록하지 마세요.</p>`}
      <p class="msg smsg" role="status" hidden></p>${ask ? `<details class="fold back"><summary>고칠 곳이 있어 돌려보내기</summary><div class="f"><label for="sealWhy">이유 (요청한 직원에게 보입니다)</label><input id="sealWhy" type="text" maxlength="200" autocomplete="off"></div><button type="button" class="cta" data-back>돌려보내기</button></details>` : ""}`;
    await show();
    $$(".slips img", el).forEach(i => { i.onclick = () => i.classList.toggle("big"); });
    if (ask) $("[data-back]", el).onclick = async e => {
      const why = $("#sealWhy").value.trim(), b = e.target; if (!why) return tell("돌려보내는 이유를 적어 주세요.");
      b.disabled = true; try { await ask.back(why); } catch (err) { tell(err.msg || "처리하지 못했습니다. 다시 눌러 주세요."); b.disabled = false; }
    };
    if (!src) {
      $("[data-sealfile]", el).onchange = async e => {
        const f = e.target.files[0]; e.target.value = ""; if (!f) return;
        try { localStorage.setItem(sealKey(), await cutSeal(f)); await sealBox(v, p, el, ask); smsg(el, "인감을 등록했습니다. 모양이 이상하면 지우고 다시 등록해 주세요.", true); }
        catch (err) { tell(err.msg || "인감을 저장하지 못했습니다. 다시 시도해 주세요."); }
      };
      return;
    }
    const ok = $("[data-ok]", el), go = $("[data-seal]", el);
    ok.onchange = () => { go.disabled = !ok.checked; };
    $("[data-del]", el).onclick = () => { localStorage.removeItem(sealKey()); sealBox(v, p, el, ask); };
    go.onclick = async () => {
      if (!ok.checked) return; go.disabled = true;
      try {
        const seal = await loadImg(src), b = await useBiz();
        if (bizWhy === "fail" || bizWhy === "wait") throw { msg: "사업자등록증을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요." }; // 빠진 채로 날인본이 나가지 않게 합니다
        const pdf = await CareDocs.pdf(v, [...b, ...slips], seal);
        if (ask) { tell("승인하는 중…", true); return await ask.done(pdf); }
        await show(seal); download(pdf, CareDocs.fileName(p).replace(/\.pdf$/, "_날인.pdf")); tell(`인감을 찍은 PDF를 저장했습니다.${b.length ? " 사업자등록증도 함께 묶었습니다." : ""}`, true);
      } catch (err) { tell(err.msg || "PDF를 만들지 못했습니다. 다시 눌러 주세요."); }
      go.disabled = !ok.checked;
    };
  }
  /* ---------- 날인 요청 목록: 직원은 자기 요청만, 승인하는 두 사람은 전부 봅니다 (서버가 가려서 보냄) ---------- */
  let sealsReady = Promise.resolve(), sealsOn = false; // sealsOn: 신청함이 날인 요청을 받을 수 있는 새 코드인지
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });
  async function loadDocs() { if (!window.careDocsOn) { await addJs("care-docs.js?v=39"); await addJs("care-hwpx.js?v=39"); window.careDocsOn = true; } }
  async function showSeals(admin) {
    if (!CARE_BOX) return;
    await (sealsReady = loadSeals());
    if (!sealsOn && admin && $("#sealsMsg").dataset.old) { $("#seals").hidden = false; $("#sealsRe").hidden = true; say("sealsMsg", ""); $("#sealsHint").innerHTML = `구글 스크립트를 새 코드로 한 번 바꾸면 직원의 날인 요청을 여기에서 승인할 수 있습니다. <a href="care-box/update">코드 바꾸는 방법</a>`; }
  }
  const loadSeals = () => busy($("#sealsRe"), "sealsMsg", async () => {
    let j;
    try { j = await CareBox.call("sealList", await staffApi.token()); }
    catch (e) { if (e.code === "bad_request") { $("#sealsMsg").dataset.old = "1"; return; } if (!sealsOn) $("#seals").hidden = false; throw e; }
    sealsOn = true; $("#seals").hidden = false; if (!j.can) sealer = null;
    const at = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }, wait = j.rows.filter(r => r.state === "요청").length;
    $("#sealsHint").textContent = j.can ? `직원이 요청한 서류를 확인하고 승인하면 인감이 찍힙니다.${wait ? ` 기다리는 요청이 ${wait}건 있습니다.` : ""}` : `서류를 만든 뒤 「인감 날인 요청」을 누르면 여기에 나옵니다. ${SEALERS.join(", ")}님이 승인하면 날인본을 받을 수 있습니다.`;
    $("#sealList").innerHTML = j.rows.map(r => {
      const st = { 요청: ["승인 기다리는 중", ""], 승인: ["승인", "y"], 반려: ["돌려보냄", "n"] }[r.state] || [r.state, ""], b = r.state === "승인" ? "날인본 받기" : r.state === "요청" && j.can ? "확인" : "";
      return `<li><div><b>${esc(r.name)}</b> → 환자 ${esc(r.pt)}<span class="st ${st[1]}">${esc(st[0])}</span><small>${esc(r.by)} 요청 · ${at(r.at)}</small>${r.doneAt ? `<small>${esc(r.doneBy)} ${r.state === "승인" ? "승인" : "돌려보냄"} · ${at(r.doneAt)}${r.why ? ` · 이유: ${esc(r.why)}` : ""}</small>` : ""}</div>${b ? `<button type="button" class="cta" data-id="${esc(r.id)}" data-st="${esc(r.state)}" data-by="${esc(r.by)}" data-name="${esc(`간병인청구_${r.name}_${r.pt}_${r.from.replace(/-/g, "")}_날인.pdf`.replace(/[\\/:*?"<>|\s]/g, ""))}">${b}</button>` : ""}</li>`;
    }).join("");
    say("sealsMsg", j.rows.length ? "" : "아직 날인 요청이 없습니다.", true);
  });
  $("#sealsRe").onclick = () => { $("#sealView").hidden = true; loadSeals(); };
  $("#sealList").addEventListener("click", e => {
    const b = e.target.closest("[data-id]"); if (!b) return;
    busy(b, "sealsMsg", async () => {
      say("sealsMsg", "여는 중…", true);
      const id = b.dataset.id, { pdf } = await CareBox.call("sealGet", await staffApi.token(), { id }), file = new File([fromB64(pdf)], b.dataset.name, { type: "application/pdf" });
      if (b.dataset.st === "승인") { download(file, b.dataset.name); return say("sealsMsg", "날인본을 저장했습니다.", true); }
      const view = $("#sealView"), { p, slips } = await CareFile.read(file); await loadDocs();
      const finish = async msg => { view.hidden = true; view.replaceChildren(); await loadSeals(); say("sealsMsg", msg, true); $("#seals").scrollIntoView({ block: "start" }); };
      view.innerHTML = `<div class="sealbox"></div>`; view.hidden = false; say("sealsMsg", "");
      await sealBox(CareDocs.prepare(p, ymd()), p, $(".sealbox", view), { slips, by: b.dataset.by,
        done: async out => { await CareBox.call("sealDone", await staffApi.token(), { id, pdf: await toB64(out) }); await finish("승인했습니다. 요청한 직원이 날인본을 받을 수 있습니다."); },
        back: async why => { await CareBox.call("sealBack", await staffApi.token(), { id, why }); await finish("돌려보냈습니다. 요청한 직원에게 이유가 보입니다."); } });
      view.focus({ preventScroll: true }); view.scrollIntoView({ block: "start" });
    });
  });
  // 직원: 만든 서류의 날인을 요청합니다. 승인하는 사람이 같은 내용을 볼 수 있게 신청 파일 형식으로 보냅니다
  function askBox(p, el) {
    el.innerHTML = `<b>인감 날인 요청</b><p>${SEALERS.join(", ")}님이 확인하고 승인하면 인감이 찍힌 PDF를 받을 수 있습니다. 서류 내용을 먼저 확인해 주세요.</p><button type="button" class="cta wide">인감 날인 요청</button><p class="msg smsg" role="status" hidden></p>`;
    const b = $("button", el), slips = files.flatMap(f => f.pages);
    b.onclick = async () => {
      b.disabled = true; smsg(el, "요청하는 중…", true);
      try {
        await CareBox.call("sealAsk", await staffApi.token(), { name: p.cgName, pt: p.ptName, from: p.from, to: p.to, pdf: await toB64(await CareFile.build(p, slips)) });
        smsg(el, "요청했습니다. 승인되면 위쪽 「인감 날인 요청」에서 날인본을 받을 수 있습니다.", true); loadSeals();
      } catch (e) { smsg(el, e.msg || "요청하지 못했습니다. 다시 눌러 주세요."); b.disabled = false; }
    };
  }
  $("#result").addEventListener("input", e => e.stopPropagation()); // 결과 칸의 체크는 신청서 수정이 아닙니다

  // 직원: 서류를 이 기기에서 만듭니다. 인감은 위의 sealBox에서만 찍습니다
  async function makeDocs(p, out) {
    await loadDocs(); await Promise.race([sealsReady, new Promise(r => setTimeout(r, 10000))]); // 날인 요청을 쓸 수 있는지 알고 나서 그립니다
    const v = CareDocs.prepare(p, ymd()), slips = files.flatMap(f => f.pages), hwp = CareHwpx.build(v); let used = await useBiz(), pdf = await CareDocs.pdf(v, [...used, ...slips]);
    out.innerHTML = `<b>서류를 만들었습니다</b><p>아래 두 파일은 인감을 찍기 전 서류입니다. 홈페이지에 저장되지 않으니 꼭 저장해 주세요.${sealer || sealsOn ? "" : ` 인감은 ${SEALERS.join(", ")}님만 찍을 수 있습니다.`}</p>${CARE_BOX ? `<p class="biznote">${bizNote()}</p>` : ""}
      <button type="button" class="cta" data-get="pdf">PDF 저장</button><button type="button" class="cta" data-get="hwpx">한글파일 저장</button>${sealer || sealsOn ? `<div class="sealbox"></div>` : ""}`;
    if (sealer) await sealBox(v, p, $(".sealbox", out)); else if (sealsOn) askBox(p, $(".sealbox", out));
    $$("[data-get]", out).forEach(b => { b.onclick = async () => {
      if (used !== biz) { used = biz; pdf = await CareDocs.pdf(v, [...used, ...slips]); } // 그 사이 사업자등록증이 등록되면 넣어서 다시 만듭니다
      download(b.dataset.get === "pdf" ? pdf : hwp, CareDocs.fileName(p, b.dataset.get));
    }; });
  }
  // 간병인: 신청 파일을 만들고, 휴대폰의 공유 화면으로 담당자에게 보냅니다. 받는 사람은 신청자가 고릅니다
  async function makeRequest(p, out) {
    const name = `간병인신청_${p.cgName}_${p.from.replace(/-/g, "")}.pdf`.replace(/[\\/:*?"<>|\s]/g, "");
    const file = new File([await CareFile.build(p, files.flatMap(f => f.pages))], name, { type: "application/pdf" });
    const share = MOBILE && !!navigator.canShare?.({ files: [file] }), who = `<strong>${esc(p.staff)} 담당자</strong>`, tel = form.elements.staffTel.value;
    // 문자에는 파일을 자동으로 붙일 수 없어 파일은 따로 보냅니다
    const text = "간병인청구서류 확인부탁드릴게요", sms = `sms:${tel.replace(/\D/g, "")}${IOS ? "&" : "?"}body=${encodeURIComponent(text)}`;
    let failed = "";
    if (TEST ? CARE_BOX : await CareBox.ready()) {
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.onerror = rej; r.readAsDataURL(file); });
      const sent = TEST ? { ok: true } : await CareBox.call("submit", await api.token(), { staff: p.staff, pt: p.ptName, from: p.from, to: p.to, days: p.days.length, pdf: b64 }).catch(e => e);
      if (sent.ok) {
        accepted = true;
        out.innerHTML = `<b>신청이 접수되었습니다</b><p>${who}가 신청 내용을 바로 볼 수 있습니다. 파일은 따로 보내지 않아도 됩니다.${TEST ? " (시험용이라 실제로 접수되지는 않았습니다.)" : ""}</p>
          ${MOBILE ? `<p>문자 앱이 열리면 ${tel ? "" : `받는 사람에 ${who}의 번호를 넣고 `}<strong>전송</strong>을 눌러 담당자에게 알려 주세요.</p><a class="cta wide" href="${esc(sms)}">문자 보내기</a>${INAPP && tel ? `<p>문자가 열리지 않으면 ${esc(tel)} 번호로 「${text}」라고 보내 주세요. 신청은 이미 접수되었습니다.</p>` : ""}` : ""}${INAPP ? "" : `<button type="button" class="link" data-save>신청 내용 저장</button>`}`;
        if (!INAPP) $("[data-save]", out).onclick = () => download(file, name);
        if (MOBILE) setTimeout(() => openSms(sms), 300);
        return;
      }
      failed = `${sent.msg || "신청함에 연결하지 못했습니다."} 아래 방법으로 보내 주세요. `;
    }
    if (INAPP) throw { inApp: true, msg: failed.replace("아래 방법으로 보내 주세요. ", "") || "신청함에 연결하지 못했습니다." }; // 파일로 보낼 수 없으니 다시 누르게 합니다
    out.innerHTML = `<b>문자와 신청 파일을 모두 보내 주세요</b><p>${failed}두 가지를 다 보내야 신청이 끝납니다. 환자 정보가 들어 있으니 받는 사람을 꼭 확인해 주세요.</p>
      <ol class="todo"><li>${MOBILE ? `문자 앱이 열리면 ${tel ? "" : `받는 사람에 ${who}의 번호를 넣고 `}<strong>전송</strong>을 누릅니다.<a class="cta wide" href="${esc(sms)}">문자 보내기</a>` : `휴대폰으로 ${who}${tel ? `(${esc(tel)})` : ""}에게 「${text}」라고 문자를 보냅니다.`}</li>
      <li>${share ? `카카오톡이나 문자에서 ${who}를 골라 신청 파일을 보냅니다.<button type="button" class="cta wide" data-share>신청 파일 보내기</button><button type="button" class="link" data-save>파일로 저장</button>` : `신청 파일을 저장한 뒤 카카오톡 등으로 ${who}에게 보냅니다.<button type="button" class="cta wide" data-save>신청 파일 저장</button>`}</li></ol><p class="msg ok" id="sent" role="status" hidden></p>`;
    if (MOBILE) setTimeout(() => { location.href = sms; }, 300); // 안내가 화면에 그려진 뒤 문자 앱을 엽니다
    const save = () => { download(file, name); say("sent", "파일을 저장했습니다. 이 파일을 담당자에게 보내야 신청이 끝납니다.", true); };
    $("[data-save]", out).onclick = save;
    if (share) $("[data-share]", out).onclick = async () => {
      try { await navigator.share({ files: [file] }); say("sent", "파일이 담당자에게 갔는지 확인해 주세요.", true); }
      catch (e) { if (e.name !== "AbortError") save(); }
    };
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = collect(), go = $("#go"), out = $("#result"); if (go.disabled || !validate(v)) return;
    if (accepted) { out.hidden = false; out.focus({ preventScroll: true }); out.scrollIntoView({ block: "center" }); return; } // 같은 신청이 두 번 들어가지 않게 합니다
    go.disabled = true; go.textContent = "만드는 중…";
    try {
      const { ds, worked, jobNow, today, ...p } = v;
      const data = { ...p, staff: form.elements.staff.value, made: today, agree: AGREE_V, days: worked.map(r => ({ d: r.d, h: r.h, t: TASKS.filter(k => r.t[k]) })) };
      out.className = "result"; await (staffMode ? makeDocs : makeRequest)(data, out);
    } catch (err) {
      out.className = "result bad"; out.innerHTML = err.inApp ? `<b>아직 접수되지 않았습니다</b><p>${esc(err.msg)} 입력한 내용은 그대로 있으니 잠시 뒤 「신청하기」를 다시 눌러 주세요. 계속 안 되면 ${KAKAO ? `<a href="kakaotalk://web/openExternal?url=https%3A%2F%2Finsulawcheonan.com%2Fcare">인터넷 브라우저로 열어</a>` : "인터넷 브라우저에서 insulawcheonan.com/care 를 열어"} 신청해 주세요. 이때는 로그인하고 다시 적어야 합니다.</p>` : `<b>파일을 만들지 못했습니다</b><p>${esc(err.msg || "다시 시도해 주세요.")} 입력한 내용은 그대로 있습니다.</p>`;
    } finally {
      go.disabled = false; go.textContent = GO(); out.hidden = false;
      out.focus({ preventScroll: true }); out.scrollIntoView({ block: "center" });
    }
  });

  $("#inApp a").hidden = !KAKAO;
  if (CARE_BOX) $("#keepNote").textContent = "신청서는 천안지사가 쓰는 Google(신청 보관) 시스템에 비공개로 보관되어 담당자와 관리자만 봅니다. 해외 서버가 이용될 수 있습니다.";
  tab(/\/care$/.test(location.pathname) || /^\?(join|naver|kakao|google)$/.test(location.search)); // 고객에게 보내는 짧은 주소(/care)나 업무툴의 「일반회원」으로 오면 회원가입이 먼저 나옵니다
  reset(); loadSocial(); if (TEST) startTest(); else socialBack().then(done => done || start());
})();
