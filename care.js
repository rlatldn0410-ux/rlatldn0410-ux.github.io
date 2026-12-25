/* 간병인 청구 (회원용): 회원가입 → 바로 청구 신청. 업무툴 직원은 간병인 정보를 넣어 대신 신청하고 서류도 바로 받습니다
   서류는 관리자 화면(care-admin.html)에서 내용을 확인한 뒤 만들어집니다. */
(() => {
  const AGREE_V = "2026-12-24"; // 동의서 문구를 고치면 날짜를 바꿔 주세요 (어떤 동의서에 동의했는지 함께 저장)
  const MAX_DAYS = 92, FEE = 100000, TASKS = ["식사", "활동", "배변", "위생", "기타"];
  const api = CareApi({ get: () => { try { return JSON.parse(localStorage.getItem("care_sess")); } catch { return null; } },
    set: v => { try { v ? localStorage.setItem("care_sess", JSON.stringify(v)) : localStorage.removeItem("care_sess"); } catch {} } });
  const form = $("#care"), log = {}; // log["2026-01-02"] = { h: "10", t: { 식사: true } }
  let staffMode = false;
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
    const cg = staffMode ? { cgName: val("cgName"), cgBirth: val("cgBirth").replace(/\D/g, ""), cgTel: val("cgTel") } : {}; // 회원은 가입 정보를 서버가 채웁니다
    return { ...cg, relation: val("relation"), jobFrom: val("jobFrom"), jobTo: jobNow ? "" : val("jobTo"), jobNow,
      ptName: val("ptName"), ptBirth: val("ptBirth").replace(/\D/g, ""), sex: form.elements.sex.value, hospital: val("hospital"),
      from: val("from"), to: val("to"), ds, worked, fee, today: ymd() };
  }

  /* ---------- 화면 전환 ---------- */
  function view(name) { ["load", "auth", "wait", "member"].forEach(k => { $("#v-" + k).hidden = k !== name; }); }
  const say = (id, msg, ok) => { const e = $("#" + id); e.textContent = msg; e.hidden = !msg; e.classList.toggle("ok", !!ok); };
  function tab(up) {
    $("#tabIn").setAttribute("aria-selected", !up); $("#tabUp").setAttribute("aria-selected", up);
    $("#fIn").hidden = up; $("#fUp").hidden = !up;
  }
  $("#tabIn").onclick = () => tab(false); $("#tabUp").onclick = () => tab(true);
  $$("[data-out]").forEach(b => { b.onclick = async () => { if (staffMode) { await staffApi.logout(); localStorage.removeItem("bj_me"); } else await api.logout(); location.reload(); }; });

  // 직원·관리자는 업무툴(app.html)과 같은 계정·같은 로그인을 씁니다. 가입 없이 신청합니다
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
    if (!z?.status) throw { msg: "간병인 회원으로 가입된 계정이 아닙니다. 회원가입을 먼저 해 주세요." };
    localStorage.setItem("bj_me", JSON.stringify({ t: Date.now(), uid: s.uid, me: { id: s.uid, email: s.email, name: z.name || "", org: z.org || "", phone: z.phone || "", role: z.role, status: z.status } }));
    if (z.status !== "approved") throw { msg: z.status === "pending" ? "아직 가입 승인 전인 직원 계정입니다. 관리자에게 승인을 요청해 주세요." : "이용할 수 없는 직원 계정입니다." };
    return staffUser();
  }
  async function openStaff() {
    const me = staffUser() || (staffApi.signedIn() ? await staffCheck().catch(() => null) : null);
    if (!me) return false;
    staffMode = true; $("#cgSet").hidden = false; $("#agWho").textContent = "간병인과 환자"; $("#staffHint").textContent = "담당자를 한 명 선택해 주세요."; $("#meName").textContent = me.name || "직원"; $("#meInfo").textContent = me.role === "admin" ? "관리자 로그인" : "직원 로그인";
    $("#toAdmin").hidden = false;
    view("member"); return true;
  }
  // 로그인 칸은 하나: 간병인 회원이 아닌데 업무툴 직원이면 직원으로 엽니다. 직원도 아니면 까닭을 돌려줍니다
  async function asStaff() {
    const s = read(localStorage, "care_sess");
    if (s && !staffApi.signedIn()) {
      box().setItem("bj_sess", JSON.stringify(s));
      try { await staffCheck(); localStorage.removeItem("care_sess"); } catch (e) { box().removeItem("bj_sess"); await api.logout(); return e.msg; }
    } else await api.logout();
    return (await openStaff()) ? "" : "간병인 회원으로 가입된 계정이 아닙니다. 회원가입을 먼저 해 주세요.";
  }
  async function start() {
    if (!api.signedIn()) return (await openStaff()) || view("auth");
    try {
      const me = await api.rpc("care_me");
      if (!me) { const why = await asStaff(); if (!why) return; view("auth"); return say("inMsg", why); }
      if (me.status !== "approved") {
        $("#waitTitle").textContent = "이용할 수 없는 계정입니다";
        $("#waitText").textContent = "자세한 내용은 천안지사로 문의해 주세요.";
        return view("wait");
      }
      $("#meName").textContent = me.name; $("#meInfo").textContent = `${me.birth} · ${me.phone}`;
      view("member"); history();
    } catch (e) {
      if (e.status === 404) { // 서버에 간병인 기능이 아직 없음: 직원인지만 확인
        const why = await asStaff(); if (!why) return;
        view("auth"); return say("inMsg", /직원 계정/.test(why) ? why : e.msg);
      }
      if (await openStaff()) return;
      if (e.login) { view("auth"); return say("inMsg", "다시 로그인해 주세요."); }
      view("auth"); say("inMsg", e.msg);
    }
  }
  const LABEL = { new: "확인 중", done: "서류 완료", rejected: "반려" };
  async function history() {
    const rows = await api.rpc("care_my_requests").catch(() => []);
    $("#hist").hidden = !rows.length;
    $("#histList").innerHTML = rows.map(r => `<li><span><b>${esc(r.ptName)}</b> ${esc(r.from)} ~ ${esc(r.to)}</span><em class="${esc(r.status)}">${LABEL[r.status]}</em>${r.reason ? `<p>${esc(r.reason)}</p>` : ""}</li>`).join("");
  }

  $("#staff").innerHTML = CARE_STAFF.map(n => `<label><input type="radio" name="staff" value="${esc(n)}"><span>${esc(n)} 담당자</span></label>`).join("");

  /* ---------- 이체확인증: 기기 안에서 장마다 JPEG로 바꿔 보냅니다 ---------- */
  const MAX_PAGES = 10, MAX_CHARS = 8e6;
  let files = []; // [{ name, pages: [dataURL] }]
  const pageCount = () => files.reduce((n, f) => n + f.pages.length, 0);
  function drawFiles() {
    $("#fileList").innerHTML = files.map((f, i) => `<li><img src="${f.pages[0]}" alt=""><span>${esc(f.name)}<small>${f.pages.length}장</small></span><button type="button" class="link" data-rm="${i}" aria-label="${esc(f.name)} 삭제">삭제</button></li>`).join("");
  }
  const loadPdfJs = () => window.pdfjsLib ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement("script"); s.src = "bosang/vendor/pdf.min.js"; s.onload = res; s.onerror = rej; document.head.append(s); });
  async function toPages(f) {
    if (f.size > 20 * 1024 * 1024) throw { msg: "20MB보다 큰 파일입니다." };
    const opt = { max: 1600, q: .8 };
    if (!(f.type === "application/pdf" || /\.pdf$/i.test(f.name))) {
      const u = URL.createObjectURL(f); try { return [await toJpeg(u, opt)]; } catch { throw { msg: "JPG 또는 PDF 파일을 올려 주세요." }; } finally { URL.revokeObjectURL(u); }
    }
    await loadPdfJs(); pdfjsLib.GlobalWorkerOptions.workerSrc = "bosang/vendor/pdf.worker.min.js";
    let doc;
    try { doc = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/", cMapPacked: true }).promise; }
    catch (e) { throw { msg: e?.name === "PasswordException" ? "암호가 걸린 PDF입니다. 암호를 풀거나 화면을 캡처해 올려 주세요." : "PDF를 읽지 못했습니다." }; }
    try {
      if (doc.numPages + pageCount() > MAX_PAGES) throw { msg: `모두 합쳐 ${MAX_PAGES}장까지 올릴 수 있습니다.` };
      const out = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 1600 / Math.max(v1.width, v1.height) }), c = document.createElement("canvas");
        c.width = vp.width; c.height = vp.height; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: g, viewport: vp }).promise; out.push(c.toDataURL("image/jpeg", .8));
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
        files.push({ name: f.name, pages });
      } catch (err) { bad.push(`${f.name}: ${err.msg || "파일을 읽지 못했습니다."}`); }
    }
    el.disabled = false; $("#go").disabled = false; drawFiles(); fail("files", bad.join("\n"));
  });
  $("#fileList").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (b) { files.splice(+b.dataset.rm, 1); drawFiles(); fail("files", ""); } });

  async function busy(btn, msgId, fn) {
    if (btn.disabled) return; btn.disabled = true; say(msgId, "");
    try { await fn(); } catch (e) { say(msgId, e.msg || "처리하지 못했습니다. 다시 시도해 주세요."); } finally { btn.disabled = false; }
  }
  $("#fIn").addEventListener("submit", e => { e.preventDefault(); const f = e.target.elements;
    busy($("#inBtn"), "inMsg", async () => {
      if (!f.email.value.trim() || !f.pw.value) throw { msg: "이메일과 비밀번호를 입력해 주세요." };
      await api.login(f.email.value.trim(), f.pw.value); f.pw.value = ""; await start();
    }); });
  $("#fUp").addEventListener("submit", e => { e.preventDefault(); const f = e.target.elements;
    busy($("#upBtn"), "upMsg", async () => {
      const name = f.name.value.trim(), birth = f.birth.value.replace(/\D/g, ""), phone = f.phone.value.trim(), email = f.email.value.trim();
      const stop = (el, msg) => { el.focus(); throw { msg }; };
      if (!name) stop(f.name, "성명을 입력해 주세요.");
      if (!birthOk(birth)) stop(f.birth, "생년월일 8자리를 입력해 주세요. 예: 19800131");
      if (!/^0\d{8,10}$/.test(phone.replace(/\D/g, ""))) stop(f.phone, "연락처를 확인해 주세요.");
      if (!/^\S+@\S+\.\S+$/.test(email)) stop(f.email, "이메일을 확인해 주세요.");
      if (f.pw.value.length < 8) stop(f.pw, "비밀번호는 8자 이상으로 정해 주세요.");
      if (f.pw.value !== f.pw2.value) stop(f.pw2, "비밀번호 확인이 맞지 않습니다.");
      if (!f.upUse.checked) stop(f.upUse, "개인정보 수집·이용에 동의해야 가입할 수 있습니다.");
      if (!f.upGive.checked) stop(f.upGive, "개인정보 제3자 제공에 동의해야 가입할 수 있습니다.");
      const inn = await api.signup(email, f.pw.value, { kind: "care", name, birth, phone, agree: AGREE_V });
      e.target.reset();
      if (inn) return start();
      tab(false); $("#fIn").elements.email.value = email;
      say("inMsg", "가입됐습니다. 확인 메일이 왔다면 메일 속 링크를 누른 뒤 로그인해 주세요.", true);
    }); });
  $("#fUp").elements.phone.addEventListener("input", e => { e.target.value = fmtPhone(e.target.value); });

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
    if (t.name === "cgTel") t.value = fmtPhone(t.value);
    if (t.name === "fee") { const n = t.value.replace(/\D/g, ""); t.value = n ? won(Number(n)) : ""; }
    if (t.name === "jobNow") { form.elements.jobTo.disabled = t.checked; fail("jobTo", ""); }
    if (t.name === "from" || t.name === "to") drawLog();
    $("#result").hidden = true; total();
  });
  function total() { const v = collect(), n = v.worked.length; $("#total").textContent = n && v.fee ? `${won(v.fee * n)}원 (${n}일)` : "–"; }

  /* ---------- 입력 확인 ---------- */
  function fail(id, msg) {
    const e = $(`#${id}-e`); if (!e) return;
    e.textContent = msg; e.hidden = !msg;
    const el = $("#" + id); if (el) { msg ? el.setAttribute("aria-invalid", "true") : el.removeAttribute("aria-invalid"); el.setAttribute("aria-describedby", id + "-e"); }
  }
  function validate(v) {
    const bad = {}, need = (id, ok, msg) => { if (!ok && !bad[id]) bad[id] = msg; };
    if (staffMode) {
      need("cgName", v.cgName, "간병인 성명을 입력해 주세요.");
      need("cgBirth", birthOk(v.cgBirth), "생년월일 8자리를 입력해 주세요. 예: 19800131");
      need("cgTel", /^0\d{8,10}$/.test(v.cgTel.replace(/\D/g, "")), "연락처를 확인해 주세요.");
    }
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
    files = []; drawFiles(); drawLog(); total();
  }
  // 신청자 휴대폰의 문자 앱을 담당자 번호·문구를 채워 엽니다. 전송은 신청자가 누릅니다
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent), MOBILE = IOS || /Android/.test(navigator.userAgent);
  // 번호가 없으면(업무툴 미승인 담당자) 받는 사람을 비워 둡니다
  const smsLink = (to, body) => `sms:${to || ""}${IOS ? "&" : "?"}body=${encodeURIComponent(body)}`;
  const addJs = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej({ msg: "서류 만드는 기능을 불러오지 못했습니다. 다시 눌러 주세요." }); document.head.append(s); });
  // 직원: 서류(날인 전)를 이 기기에서 바로 만들고, 서버에도 신청을 저장합니다. 저장이 안 되더라도 서류는 받을 수 있습니다
  async function staffSubmit(p, who, out) {
    if (!window.careDocsOn) { await addJs("care-docs.js?v=12"); await addJs("care-hwpx.js?v=12"); window.careDocsOn = true; }
    const slips = files.flatMap(f => f.pages), v = CareDocs.prepare(p, ymd()), pdf = await CareDocs.pdf(v, slips), hwp = CareHwpx.build(v);
    let phone = null, bad = null;
    try { phone = await staffApi.rpc("care_submit", { p, p_staff: who, p_files: slips.map(u => u.split(",")[1]) }); } catch (e) { bad = e; }
    if (!bad) reset(); // 저장되지 않았으면 입력한 내용을 그대로 둡니다
    out.className = "result";
    out.innerHTML = `<b>${bad ? "서류를 만들었습니다" : "신청이 접수됐습니다"}</b><p>${bad ? `「간병인 청구자」 목록에는 저장되지 않았습니다. ${bad.status === 404 ? "서버에 간병인 청구 기능이 아직 설치되지 않았습니다." : esc(bad.msg)} 아래에서 서류를 꼭 저장해 주세요.` : "「간병인 청구자」 목록에 저장했습니다."} 날인 전 서류입니다.</p>
      <button type="button" class="cta" data-get="pdf">PDF 저장</button> <button type="button" class="cta" data-get="hwpx">한글파일 저장</button>${phone && MOBILE ? `<a class="cta" href="${esc(smsLink(phone, `간병인 신청 완료했습니다. (${p.cgName})`))}">담당자에게 문자 보내기</a>` : ""}`;
    $$("[data-get]", out).forEach(b => { b.onclick = () => download(b.dataset.get === "pdf" ? pdf : hwp, CareDocs.fileName(p, b.dataset.get)); });
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = collect(), go = $("#go"), out = $("#result"); if (go.disabled || !validate(v)) return;
    go.disabled = true; go.textContent = staffMode ? "서류를 만드는 중…" : "보내는 중…";
    try {
      const { ds, worked, jobNow, today, ...p } = v;
      const who = form.elements.staff.value, data = { ...p, agree: AGREE_V, days: worked.map(r => ({ d: r.d, h: r.h, t: TASKS.filter(k => r.t[k]) })) };
      if (staffMode) return await staffSubmit(data, who, out);
      const phone = await api.rpc("care_submit", { p: data, p_staff: who, p_files: files.flatMap(f => f.pages.map(u => u.split(",")[1])) });
      reset(); history(); const textStaff = smsLink(phone, `간병인 신청 완료했습니다. (${$("#meName").textContent})`);
      out.className = "result";
      const ask = phone ? `<strong>전송</strong>을 눌러 ${esc(who)} 담당자에게 알려 주세요.` : `받는 사람에 ${esc(who)} 담당자의 휴대폰 번호를 넣고 <strong>전송</strong>을 눌러 주세요.`;
      out.innerHTML = `<b>신청이 접수됐습니다</b>` + (MOBILE ? `<p>문자 앱이 열리면 ${ask} 열리지 않으면 아래 버튼을 눌러 주세요.</p><a class="cta" href="${esc(textStaff)}">담당자에게 문자 보내기</a>`
        : `<p>휴대폰으로 ${esc(who)} 담당자${phone ? `(${esc(fmtPhone(phone))})` : ""}에게 「간병인 신청 완료했습니다」라고 문자를 보내 주세요.</p>`);
      if (MOBILE) location.href = textStaff;
    } catch (err) {
      out.className = "result bad"; out.innerHTML = `<b>신청이 전송되지 않았습니다</b><p>${esc(err.msg || "처리하지 못했습니다. 다시 시도해 주세요.")} 입력한 내용은 그대로 있습니다.</p>`;
    } finally {
      go.disabled = false; go.textContent = "신청하기"; out.hidden = false;
      out.focus({ preventScroll: true }); out.scrollIntoView({ block: "center" });
    }
  });

  reset(); start();
})();
