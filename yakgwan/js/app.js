/* 약관 비교 화면 */
(() => {
  "use strict";
  const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- 홈페이지 직원 로그인(app.html)과 같은 세션: 승인된 직원만 ---------- */
  function staff() {
    const j = t => { try { return JSON.parse(t || "null"); } catch { return null; } };
    let sess = null, cached = null;
    try { sess = j((localStorage.getItem("bj_keep") !== "0" ? localStorage : sessionStorage).getItem("bj_sess")); cached = j(localStorage.getItem("bj_me")); } catch {}
    return sess?.rt && sess?.uid && cached?.me && cached.uid === sess.uid && cached.me.status === "approved" ? cached.me : null;
  }
  const user = staff();
  if (!user) {
    $("#lock").hidden = false; $("main").hidden = true;
    $("#lockLogin").onclick = () => { try { sessionStorage.setItem("bj_return", "yakgwan/"); } catch {} };
    return;
  }
  $("#meBox").innerHTML = `<span>직원</span><b>${esc(user.name || user.email || "")}</b>`;

  /* ---------- PDF 읽기 ---------- */
  pdfjsLib.GlobalWorkerOptions.workerSrc = "../bosang/vendor/pdf.worker.min.js";
  async function readPdf(file, onPage) {
    const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/", cMapPacked: true }).promise;
    const cols = []; let chars = 0;
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n), v = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
        const items = tc.items.filter(i => i.str).map(i => {
          const m = pdfjsLib.Util.transform(v.transform, i.transform);
          return { s: i.str, x: m[4], y: m[5], w: i.width, h: Math.hypot(m[2], m[3]), a: Math.atan2(m[1], m[0]) };
        });
        for (const lines of YG.pageLines(items, v.width)) { cols.push({ page: n, lines }); chars += lines.reduce((t, l) => t + l.t.length, 0); }
        page.cleanup(); onPage(n, doc.numPages);
      }
      if (chars < doc.numPages * 30) throw new Error("scan");
      return { pages: doc.numPages, secs: YG.parse(YG.dropRunning(cols)) };
    } finally { doc.destroy(); }
  }
  const why = e => e?.message === "scan" ? "글자 정보가 없는 스캔(사진) PDF라 비교할 수 없습니다. 보험사 홈페이지의 원본 PDF를 받아 올려주세요."
    : e?.message === "noart" ? "조항을 찾지 못했습니다. 약관 PDF가 맞는지 확인해 주세요."
    : e?.name === "PasswordException" ? "암호가 걸린 PDF입니다. 암호를 풀고 올려주세요."
    : "PDF를 읽지 못했습니다. 파일이 손상되지 않았는지 확인해 주세요.";

  /* ---------- 파일 두 칸 ---------- */
  const LABEL = { a: "기존 약관", b: "새 약관" };
  const S = { a: null, b: null, rows: [], view: [], shown: 0, f: "chg" };
  function drawSlot(side) {
    const el = $(`.yg-slot[data-side=${side}]`), d = S[side];
    const arts = d?.secs ? d.secs.reduce((t, s) => t + s.arts.length, 0) : 0;
    const msg = !d ? "PDF를 끌어다 놓거나 눌러서 선택" : d.err ? `<em class="bad">${esc(d.err)}</em>` : d.secs ? `${d.pages}쪽 · 약관 ${d.secs.length}개 · 조항 ${arts}개` : `<span class="prog">읽는 중…</span>`;
    el.innerHTML = `<h3>${LABEL[side]}</h3><label class="drop"><input type="file" accept="application/pdf,.pdf" aria-label="${LABEL[side]} PDF 선택"><b>${d ? esc(d.name) : "PDF 선택"}</b><span class="st">${msg}</span></label>`;
    const inp = el.querySelector("input"), drop = el.querySelector(".drop");
    inp.onchange = () => inp.files[0] && load(side, inp.files[0]);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) load(side, f); };
    $("#go").disabled = !(S.a?.secs && S.b?.secs);
  }
  async function load(side, file) {
    const d = { name: file.name }; S[side] = d; $("#result").hidden = true; drawSlot(side);
    const where = () => S.a === d ? "a" : S.b === d ? "b" : ""; // 읽는 동안 좌우를 바꾸거나 다른 파일을 올릴 수 있음
    try {
      const r = await readPdf(file, (n, all) => { const p = where() && $(`.yg-slot[data-side=${where()}] .prog`); if (p) p.textContent = `읽는 중… ${n} / ${all}쪽`; });
      if (!r.secs.length) throw new Error("noart");
      Object.assign(d, r);
    } catch (e) { console.warn(e); d.err = why(e); }
    if (where()) drawSlot(where());
  }
  $("#swap").onclick = () => { [S.a, S.b] = [S.b, S.a]; drawSlot("a"); drawSlot("b"); if (!$("#result").hidden) run(); };
  // 칸 밖에 떨어뜨렸을 때 브라우저가 PDF를 열어 화면이 사라지지 않게
  addEventListener("dragover", e => e.preventDefault()); addEventListener("drop", e => e.preventDefault());

  /* ---------- 결과 ---------- */
  const ST = { chg: "변경", add: "추가", del: "삭제", same: "동일" };
  const FILTERS = [["chg", "변경", r => r.st === "chg"], ["num", "숫자가 바뀐 조항", r => r.num], ["add", "새 약관에만 있음", r => r.st === "add"], ["del", "기존 약관에만 있음", r => r.st === "del"], ["same", "동일", r => r.st === "same"], ["all", "전체", () => true]];
  function run() {
    S.rows = YG.compare(S.a.secs, S.b.secs);
    S.f = S.rows.some(r => r.st === "chg") ? "chg" : "all";
    const lost = [S.a, S.b].filter(d => d.secs.some(s => s.arts.some(a => a.text.includes("◻")))).map(d => d.name);
    const paired = S.rows.filter(r => r.a && r.b).length, few = Math.min(...[S.a, S.b].map(d => d.secs.reduce((t, s) => t + s.arts.length, 0)));
    $("#notes").innerHTML = [
      "자동 비교 결과입니다. 고객 안내나 보상 판단에 쓰기 전에 표시된 쪽의 원문을 확인해 주세요. 표와 그림은 글자 순서가 원문과 다를 수 있습니다.",
      lost.length && `${lost.map(esc).join(", ")}: PDF에 네모 번호의 글자 정보가 없어 ◻로 표시했습니다. 네모 번호의 차이는 비교에서 제외했습니다.`,
      paired < few * 0.3 && "서로 짝이 맞는 조항이 적습니다. 다른 상품이거나 약관 구성이 많이 다를 수 있습니다."
    ].filter(Boolean).map(t => `<p class="yg-note">${t}</p>`).join("");
    $("#cols").innerHTML = ["a", "b"].map(k => `<div><b>${LABEL[k]}</b> ${esc(S[k].name)}</div>`).join("");
    const secs = [...new Set(S.rows.map(secOf))];
    $("#secSel").innerHTML = `<option value="">모든 약관 (${secs.length})</option>` + secs.map(s => `<option>${esc(s)}</option>`).join("");
    $("#q").value = ""; $("#result").hidden = false; apply();
  }
  const secOf = r => r.secB || r.secA;
  function apply() {
    const sec = $("#secSel").value, q = YG.tight($("#q").value);
    const base = S.rows.filter(r => (!sec || secOf(r) === sec) && (!q || [r.a, r.b].some(x => x && YG.tight(x.title + x.text).includes(q))));
    $("#filter").innerHTML = FILTERS.map(([k, n, f]) => `<button type="button" class="chip ${S.f === k ? "on" : ""}" data-f="${k}" aria-pressed="${S.f === k}">${n} ${base.filter(f).length}</button>`).join("");
    S.view = base.filter(FILTERS.find(f => f[0] === S.f)[2]); S.shown = 0; $("#rows").innerHTML = "";
    $("#count").textContent = S.view.length ? `조항 ${S.view.length}개` : "해당하는 조항이 없습니다.";
    more(30);
  }
  function more(n) {
    let last = S.shown ? secOf(S.view[S.shown - 1]) : null, h = "";
    for (const r of S.view.slice(S.shown, S.shown + n)) {
      if (secOf(r) !== last) { last = secOf(r); h += `<h3 class="yg-sec">${esc(last)}${r.secA && r.secB && r.secA !== r.secB ? `<small>기존 이름: ${esc(r.secA)}</small>` : ""}</h3>`; }
      h += card(r);
    }
    $("#rows").insertAdjacentHTML("beforeend", h); S.shown = Math.min(S.view.length, S.shown + n);
    $("#more").hidden = S.shown >= S.view.length; $("#more").textContent = `더 보기 (${S.view.length - S.shown}개 남음)`;
  }
  function mark(t, spans, tag) {
    let o = "", p = 0;
    for (const [a, b] of spans) { o += esc(t.slice(p, a)) + `<${tag}>${esc(t.slice(a, b))}</${tag}>`; p = b; }
    return o + esc(t.slice(p));
  }
  function card(r) {
    const d = r.st === "chg" ? YG.diff(r.a.text, r.b.text) : { a: [], b: [] };
    const side = (x, sp, tag, k) => x ? `<div class="yg-txt" data-k="${LABEL[k]}"><h4>${esc(x.label)} ${esc(x.title)} <small>${x.page}쪽</small></h4><p>${mark(x.text, sp, tag)}</p></div>` : `<div class="yg-txt none" data-k="${LABEL[k]}"><p>${LABEL[k]}에 없는 조항</p></div>`;
    return `<article class="yg-row ${r.st}"><div class="yg-tag"><span class="t ${r.st}">${ST[r.st]}</span>${r.num ? '<span class="t num">숫자 변경</span>' : ""}</div>${side(r.a, d.a, "del", "a")}${side(r.b, d.b, "ins", "b")}</article>`;
  }
  $("#go").onclick = () => { const b = $("#go"); b.disabled = true; b.textContent = "비교 중…"; setTimeout(() => { try { run(); $("#resH").focus({ preventScroll: true }); $("#result").scrollIntoView({ behavior: "smooth" }); } finally { b.disabled = false; b.textContent = "비교하기"; } }, 30); };
  $("#filter").onclick = e => { const b = e.target.closest("[data-f]"); if (b) { S.f = b.dataset.f; apply(); $(`#filter [data-f=${S.f}]`).focus(); } };
  $("#secSel").onchange = apply;
  let tm; $("#q").oninput = () => { clearTimeout(tm); tm = setTimeout(apply, 200); };
  $("#more").onclick = () => more(50);
  $("#print").onclick = () => {
    if (S.view.length > 150 && !confirm(`조항 ${S.view.length}개를 모두 인쇄합니다. 그대로 인쇄할까요?`)) return;
    more(S.view.length); print();
  };
  drawSlot("a"); drawSlot("b");
})();
