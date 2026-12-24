/* 간병인 청구양식: 입력 → 서류 3종(재직증명서·간병확인서·간병일지) → PDF → 메일 발송
   PDF 만들기·저장 등 공통 기능은 bosang/js/lib.js를 함께 씁니다. */

// care-mail/README.md 순서대로 배포한 뒤 나온 웹 앱 주소(https://script.google.com/macros/s/…/exec)를 넣으세요.
const MAIL_ENDPOINT = "https://script.google.com/macros/s/AKfycbz9fTOWm2VIjicrhAqYiGHNmecr4tI83b8-28pyrFEcWmu3dLBz7TDNAKrQSiHleD1j1g/exec";
const MAIL_TO = "insu.law.sw0410@gmail.com";

(() => {
  const FIRM = "인트로컴퍼니", CEO = "김용기", MAX_DAYS = 92, ROWS = 10;
  const TASKS = ["식사", "활동", "배변", "위생", "기타"];
  const form = $("#care"), log = {}; // log["2026-01-02"] = { h: "10", t: { 식사: true } }
  const val = id => form.elements[id].value.trim();
  const FONT = '"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';

  /* ---------- 날짜·금액 ---------- */
  const toDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const kDate = s => { if (!s) return ""; const [y, m, d] = s.split("-"); return `${y}년 ${m}월 ${d}일`; };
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
  const hangul = n => {
    if (!n) return "";
    const D = "영일이삼사오육칠팔구", U = ["", "십", "백", "천"], B = ["", "만", "억", "조"]; let out = "";
    for (let i = 0; n > 0; i++, n = Math.floor(n / 10000)) {
      let p = "", q = n % 10000;
      for (let j = 0; q > 0; j++, q = Math.floor(q / 10)) if (q % 10) p = D[q % 10] + U[j] + p;
      if (p) out = p + B[i] + out;
    }
    return out;
  };
  const won = n => n.toLocaleString("ko-KR");

  function collect() {
    const ds = days(), rows = ds.map(d => ({ d, h: Number(log[d]?.h || 0), t: log[d]?.t || {} }));
    const worked = rows.filter(r => r.h > 0), fee = Number(val("fee").replace(/\D/g, "")) || 0;
    const sum = worked.reduce((s, r) => s + r.h, 0);
    const same = worked.length > 0 && worked.every(r => r.h === worked[0].h);
    return {
      cgName: val("cgName"), cgBirth: val("cgBirth").replace(/\D/g, ""), cgTel: val("cgTel"), relation: val("relation"),
      jobFrom: val("jobFrom"), jobTo: form.elements.jobNow.checked ? "" : val("jobTo"), jobNow: form.elements.jobNow.checked,
      ptName: val("ptName"), ptBirth: val("ptBirth").replace(/\D/g, ""), sex: form.elements.sex.value, hospital: val("hospital"),
      from: val("from"), to: val("to"), ds, worked, fee, total: fee * worked.length, sum, same, today: ymd(),
    };
  }

  /* ---------- 서류 그리기 (A4, 약 200dpi) ---------- */
  const W = 1654, H = 2339;
  function page(unit) {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.scale(W / unit, W / unit);
    x.fillStyle = x.strokeStyle = "#000"; x.textBaseline = "middle"; return { c, x };
  }
  // 칸보다 긴 글은 칸 안에 들어가도록 줄입니다
  function text(x, s, cx, cy, size, { w = 1e4, weight = 400, align = "center", color = "#000" } = {}) {
    x.font = `${weight} ${size}px ${FONT}`;
    const m = x.measureText(s).width; if (m > w) x.font = `${weight} ${size * w / m}px ${FONT}`;
    x.textAlign = align; x.fillStyle = color; x.fillText(s, cx, cy); x.fillStyle = "#000";
  }
  // 회 사 명처럼 칸 너비에 고르게 벌려 쓰기
  function spread(x, s, cx, cy, size, w, weight = 400) {
    const n = s.length, g = (w - size) / (n - 1);
    [...s].forEach((ch, i) => text(x, ch, cx - w / 2 + size / 2 + g * i, cy, size, { weight }));
  }
  const line = (x, a, b, c, d, w = 1) => { x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  const L = 71, R = 653, Y = [123, 217, 266, 314, 363, 412, 460, 509, 917];

  // 재직증명서·간병확인서 공통 틀. 원본 양식과 같은 위치·비율입니다.
  function certificate(title, titleW, rows, statement, date) {
    const { c, x } = page(724);
    x.lineWidth = 1; x.strokeRect(L, Y[0], R - L, Y[8] - Y[0]);
    spread(x, title, 362, 171, 30, titleW);
    line(x, L, 215, R, 215); line(x, L, 218, R, 218);
    for (let i = 2; i < 8; i++) line(x, L, Y[i], R, Y[i]);
    line(x, 169, 218, 169, Y[7]);
    rows.forEach((r, i) => {
      const t = Y[i + 1], b = Y[i + 2], m = (t + b) / 2;
      if (r.label) spread(x, r.label, 120, m, 14.5, 62);
      if (r.pair) {
        line(x, 357, i ? t : 218, 357, b); line(x, 455, i ? t : 218, 455, b);
        text(x, r.a, 263, m, 14.5, { w: 176 }); spread(x, r.pair, 406, m, 14.5, 76); text(x, r.b, 554, m, 14.5, { w: 186 });
      } else if (r.b !== undefined) {
        line(x, 408, t, 408, b); text(x, r.a, 288, m, 14.5, { w: 226 }); text(x, r.b, 530, m, 14.5, { w: 232 });
      } else text(x, r.a, 411, m, 14.5, { w: 468, weight: r.red ? 700 : 400, color: r.red ? "#e00000" : "#000" });
    });
    text(x, statement, 366, 593, 14.5); text(x, date, 366, 663, 14.5);
    text(x, `대표자 성명 :  ${[...CEO].join(" ")}`, 472, 825, 14.5, { align: "right" });
    text(x, "(인)", 516, 825, 14.5, { color: "#777" }); // 대표자 확인 후 날인하는 자리
    return c;
  }

  const employment = v => certificate("재직증명서", 266, [
    { label: "회사명", a: FIRM, pair: "대표자", b: CEO },
    { label: "소속", a: "간병인", pair: "직위", b: "간병인" },
    { label: "성명", a: v.cgName, pair: "생년월일", b: v.cgBirth },
    { label: "담당업무", a: "간호, 간병, 환자 수발" },
    { label: "재직기간", a: v.jobFrom ? kDate(v.jobFrom) + "부터" : "", b: v.jobNow ? "현재까지" : v.jobTo ? kDate(v.jobTo) + "까지" : "" },
    { label: "용도", a: "보험사 제출용", red: true },
  ], "위와 같이 재직을 증명합니다.", kDate(v.today));

  const confirmation = v => certificate("간병확인서", 204, [
    { label: "회사명", a: FIRM, pair: "대표자", b: CEO },
    { label: "병원", a: v.hospital, pair: "환자", b: v.ptName },
    { label: "간병인", a: v.cgName, pair: "생년월일", b: v.cgBirth },
    { label: "간병기간", a: v.ds.length ? `${kDate(v.from)} ~ ${kDate(v.to)}${v.worked.length ? ` (${v.worked.length}일간)` : ""}` : "" },
    { label: "간병료", a: v.total ? `일금 ${hangul(v.total)}원정` : "", b: v.total ? `￦ ${won(v.total)}원` : "" },
    { a: v.worked.length && v.fee ? (v.same ? `( 1일X${v.worked[0].h}시간, 간병료 ${won(v.fee)}원 )` : `( 총 ${v.sum}시간, 1일 간병료 ${won(v.fee)}원 )`) : "" },
  ], "상기 사실을 확인합니다.", kDate(v.today));

  function diary(v, part) {
    const { c, x } = page(1248), blue = "#a9c3df", l = 90, r = 1160;
    const box = (a, t, b, m, fill) => { if (fill) { x.fillStyle = fill; x.fillRect(a, t, b - a, m - t); x.fillStyle = "#000"; } x.lineWidth = 2; x.strokeRect(a, t, b - a, m - t); };
    const th = (a, t, b, m, s) => { box(a, t, b, m, blue); text(x, s, (a + b) / 2, (t + m) / 2, 22, { weight: 700, w: b - a - 12 }); };
    const td = (a, t, b, m, s) => { box(a, t, b, m); text(x, s, (a + b) / 2, (t + m) / 2, 22, { w: b - a - 16 }); };
    text(x, "(간병인/간병업체 작성용)", l, 178, 26, { align: "left" });
    box(l, 234, r, 304); text(x, "간병 일지", 625, 270, 40, { weight: 700 });
    th(l, 346, 263, 389, "환자명"); td(263, 346, 411, 389, v.ptName); th(411, 346, 482, 389, "성별");
    box(482, 346, 660, 389); [["(", 512], ["남", 541], ["/", 571], ["여", 601], [")", 630]].forEach(([s, cx]) => text(x, s, cx, 368, 22));
    if (v.sex) { x.lineWidth = 2.5; x.beginPath(); x.arc(v.sex === "남" ? 541 : 601, 367, 17, 0, 7); x.stroke(); }
    th(660, 346, 803, 389, "생년월일"); td(803, 346, r, 389, v.ptBirth);
    const dot = s => s.replace(/-/g, ".");
    [["간병일자", v.ds.length ? `${dot(v.from)} ~ ${dot(v.to)}` : "", "간병기간", v.worked.length ? `${v.worked.length}일간` : ""],
     ["간병인 성명", v.cgName, "환자와의 관계", v.relation], ["간병인 연락처", v.cgTel, "소속업체", FIRM]].forEach((q, i) => {
      const t = 389 + i * 43.5, b = t + 43.5;
      th(l, t, 263, b, q[0]); td(263, t, 554, b, q[1]); th(554, t, 722, b, q[2]); td(722, t, r, b, q[3]);
    });
    const top = 598, head = 78, rh = 87;
    th(l, top, 247, top + head, "간병일자"); th(247, top, 390, top + head, "간병시간"); th(390, top, r, top + head, "간병 업무");
    for (let i = 0; i < ROWS; i++) {
      const t = top + head + i * rh, m = t + rh / 2, w = part[i];
      td(l, t, 247, t + rh, w ? w.d.slice(5).replace("-", "/") : ""); box(247, t, 390, t + rh); box(390, t, r, t + rh);
      line(x, 270, m + 13, 334, m + 13); if (w) text(x, String(w.h), 302, m, 22, { w: 60 }); text(x, "시간", 358, m, 22);
      TASKS.forEach((k, j) => {
        const cx = [442, 588, 735, 883, 1031][j], s = k === "기타" ? k : k + "보조", bx = cx + (k === "기타" ? 56 : 99);
        text(x, s, cx, m, 21, { align: "left", w: 88 }); x.lineWidth = 2; x.strokeRect(bx, m - 8, 17, 17);
        if (w?.t[k]) { x.lineWidth = 3.5; x.beginPath(); x.moveTo(bx + 2, m); x.lineTo(bx + 8, m + 7); x.lineTo(bx + 19, m - 12); x.stroke(); }
        if (j < 4) text(x, "/", bx + 31, m, 21);
      });
    }
    const [yy, mm, dd] = v.today.split("-");
    text(x, "작성일시 :", 667, 1603, 24, { align: "left" }); text(x, `${yy}년   ${mm}월   ${dd}일`, 1132, 1603, 24, { align: "right" });
    text(x, "작 성 자 :", 667, 1650, 24, { align: "left" }); text(x, [...CEO].join(" "), 960, 1654, 34);
    text(x, "(인)", 1096, 1654, 24, { color: "#777" });
    return c;
  }

  // 글꼴이 나눠서 내려오므로, 서류에 쓸 글자를 먼저 불러온 뒤 그립니다 (글꼴 서버가 느리면 기기 글꼴 사용)
  async function render(v) {
    const chars = `재직증명서간병확인서일지회사명대표자소속위성생년월담당업무호환수발기간용도보험제출부터까현와같이을합니다상실원료금정총관계연락처체시남여식활동배변생기타조/~()[]:.,X￦${FIRM}${CEO}${hangul(v.total)}${v.cgName}${v.ptName}${v.hospital}${v.relation}0123456789`;
    if (document.fonts) await Promise.race([Promise.all([400, 700].map(w => document.fonts.load(`${w} 20px "Pretendard Variable"`, chars))).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
    const out = [employment(v), confirmation(v)];
    for (let i = 0; i < Math.max(1, v.worked.length); i += ROWS) out.push(diary(v, v.worked.slice(i, i + ROWS)));
    return out;
  }

  /* ---------- 화면 ---------- */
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
  // 큰 서류를 화면 크기로 부드럽게 줄입니다 (그대로 줄이면 가는 선이 끊겨 보임)
  function shrink(c) {
    const w = Math.min(W, Math.round(Math.min(420, $("#preview").clientWidth) * (window.devicePixelRatio || 1)));
    const o = document.createElement("canvas"); o.width = w; o.height = Math.round(w * H / W);
    const x = o.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, o.width, o.height); return o;
  }
  let timer, turn = 0;
  function refresh() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const my = ++turn, v = collect();
      $("#total").textContent = v.total ? `${won(v.total)}원 (${v.worked.length}일)` : "–";
      const pages = await render(v); if (my !== turn) return;
      const cs = pages.map(shrink);
      const names = ["재직증명서", "간병확인서"];
      cs.forEach((c, i) => { c.setAttribute("role", "img"); c.setAttribute("aria-label", (names[i] || "간병일지") + " 미리보기"); });
      $("#preview").replaceChildren(...cs);
    }, 350);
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
    $("#result").hidden = true;
    refresh();
  });

  /* ---------- 입력 확인 ---------- */
  function fail(id, msg) {
    const e = $(`#${id}-e`); if (!e) return;
    e.textContent = msg; e.hidden = !msg;
    const el = $("#" + id); if (el) { msg ? el.setAttribute("aria-invalid", "true") : el.removeAttribute("aria-invalid"); el.setAttribute("aria-describedby", id + "-e"); }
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
    need("okInfo", form.elements.okInfo.checked, "동의해야 신청할 수 있습니다.");
    $$(".err").forEach(e => fail(e.id.slice(0, -2), bad[e.id.slice(0, -2)] || ""));
    const first = $$(".err").find(e => !e.hidden);
    if (first) {
      const id = first.id.slice(0, -2), el = id === "sex" ? $("[name=sex]") : id === "log" ? $("#log [aria-invalid=true]") || first : $("#" + id);
      el.focus({ preventScroll: true }); (id === "log" ? el : first).scrollIntoView({ block: "center" });
    }
    return !first;
  }

  /* ---------- 신청 ---------- */
  const b64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.split(",")[1]); f.onerror = rej; f.readAsDataURL(blob); });
  function show(ok, title, body, pdf, name) {
    const el = $("#result"); el.className = "result" + (ok ? "" : " bad"); el.hidden = false;
    el.innerHTML = `<b>${esc(title)}</b><p>${esc(body)}</p><button type="button" class="cta">${ok ? "사본 저장" : "PDF 저장"}</button>`;
    $("button", el).onclick = () => download(pdf, name);
    el.focus({ preventScroll: true }); el.scrollIntoView({ block: "center" });
  }
  let sent = "";
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = collect(), go = $("#go"); if (go.disabled || !validate(v)) return;
    const key = JSON.stringify(v); if (key === sent) return; // 같은 내용이 두 번 가지 않게
    go.disabled = true; go.textContent = "보내는 중…";
    let pdf, name;
    try {
      pdf = await makePdf((await render(v)).map(c => c.toDataURL("image/jpeg", .9)));
      name = `간병인청구_${v.cgName}_${v.ptName}_${v.from.replace(/-/g, "")}.pdf`.replace(/[\\/:*?"<>|\s]/g, "");
      if (!MAIL_ENDPOINT) throw new Error("no-endpoint");
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000);
      // text/plain으로 보내야 Apps Script가 사전요청(CORS) 없이 받습니다
      const r = await fetch(MAIL_ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, signal: stop.signal,
        body: JSON.stringify({ name, pdf: await b64(pdf), website: form.elements.website.value,
          info: { 간병인: v.cgName, 연락처: v.cgTel, 환자: v.ptName, 관계: v.relation, 병원: v.hospital, 간병기간: `${v.from} ~ ${v.to} (${v.worked.length}일)`, 간병료: `${won(v.total)}원` } }) }).finally(() => clearTimeout(t));
      if (!(await r.json()).ok) throw new Error("mail");
      sent = key;
      show(true, "신청이 접수됐습니다", "서류가 담당자에게 메일로 전달됐습니다. 대표자가 내용을 확인한 뒤 도장을 찍어 발급합니다.", pdf, name);
    } catch (err) {
      console.error(err);
      if (pdf) show(false, "메일이 전송되지 않았습니다", `입력한 내용은 그대로 있습니다. 다시 신청하거나, PDF를 저장해 ${MAIL_TO}로 보내 주세요.`, pdf, name);
      else { const el = $("#result"); el.className = "result bad"; el.hidden = false; el.textContent = "PDF를 만들지 못했습니다. 다시 시도해 주세요."; }
    } finally { go.disabled = false; go.textContent = "신청하기"; }
  });

  ["from", "to", "jobFrom", "jobTo"].forEach(id => { form.elements[id].max = ymd(); });
  form.elements.jobTo.disabled = form.elements.jobNow.checked;
  drawLog(); refresh();
})();
