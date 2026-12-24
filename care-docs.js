/* 간병인 청구 서류 그리기: 재직증명서·간병확인서·간병일지 (care-admin.html과 직원으로 연 care.html) */
const CareDocs = (() => {
  const FIRM = "인트로컴퍼니", CEO = "김용기", ROWS = 10, TASKS = ["식사", "활동", "배변", "위생", "기타"];
  const FONT = '"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  const kDate = s => { if (!s) return ""; const [y, m, d] = s.split("-"); return `${y}년 ${m}월 ${d}일`; };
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

  // 저장된 신청 → 서류에 쓸 값. today는 발급일(날인하는 날)
  function prepare(p, today) {
    const worked = p.days.map(r => ({ d: r.d, h: Number(r.h), t: Object.fromEntries(r.t.map(k => [k, true])) }));
    const fee = Number(p.fee), sum = worked.reduce((s, r) => s + r.h, 0);
    return { ...p, jobNow: !p.jobTo, ds: worked, worked, fee, total: fee * worked.length, sum, same: worked.every(r => r.h === worked[0].h), today };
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

  // 날인 전에는 (인) 자리만, 날인할 때는 인감을 찍습니다
  function stamp(x, seal, cx, cy, w, base = cy) {
    if (!seal) return text(x, "(인)", cx, base, w / 4.6, { color: "#777" });
    const h = w * seal.height / seal.width;
    x.globalCompositeOperation = "multiply"; x.drawImage(seal, cx - w / 2, cy - h / 2, w, h); x.globalCompositeOperation = "source-over";
  }
  // 재직증명서·간병확인서 공통 틀. 원본 양식과 같은 위치·비율입니다.
  function certificate({ title, titleW, rows, statement, date, ceo }, seal) {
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
    text(x, `대표자 성명 :  ${[...ceo].join(" ")}`, 472, 825, 14.5, { align: "right" });
    stamp(x, seal, 516, 806, 75, 825);
    return c;
  }

  // 서류에 들어가는 글. PDF(여기)와 한글파일(care-hwpx.js)이 같이 씁니다
  function sheet(v) {
    const date = kDate(v.today), dot = s => s.replace(/-/g, "."), out = [
      { title: "재직증명서", titleW: 266, statement: "위와 같이 재직을 증명합니다.", date, ceo: CEO, rows: [
        { label: "회사명", a: FIRM, pair: "대표자", b: CEO },
        { label: "소속", a: "간병인", pair: "직위", b: "간병인" },
        { label: "성명", a: v.cgName, pair: "생년월일", b: v.cgBirth },
        { label: "담당업무", a: "간호, 간병, 환자 수발" },
        { label: "재직기간", a: v.jobFrom ? kDate(v.jobFrom) + "부터" : "", b: v.jobNow ? "현재까지" : v.jobTo ? kDate(v.jobTo) + "까지" : "" },
        { label: "용도", a: "보험사 제출용", red: true },
      ] },
      { title: "간병확인서", titleW: 204, statement: "상기 사실을 확인합니다.", date, ceo: CEO, rows: [
        { label: "회사명", a: FIRM, pair: "대표자", b: CEO },
        { label: "병원", a: v.hospital, pair: "환자", b: v.ptName },
        { label: "간병인", a: v.cgName, pair: "생년월일", b: v.cgBirth },
        { label: "간병기간", a: v.ds.length ? `${kDate(v.from)} ~ ${kDate(v.to)}${v.worked.length ? ` (${v.worked.length}일간)` : ""}` : "" },
        { label: "간병료", a: v.total ? `일금 ${hangul(v.total)}원정` : "", b: v.total ? `￦ ${won(v.total)}원` : "" },
        { a: v.worked.length && v.fee ? (v.same ? `( 1일X${v.worked[0].h}시간, 간병료 ${won(v.fee)}원 )` : `( 총 ${v.sum}시간, 1일 간병료 ${won(v.fee)}원 )`) : "" },
      ] }];
    for (let i = 0; i < Math.max(1, v.worked.length); i += ROWS) out.push({
      ptName: v.ptName, sex: v.sex, ptBirth: v.ptBirth, date, ceo: CEO,
      info: [["간병일자", v.ds.length ? `${dot(v.from)} ~ ${dot(v.to)}` : "", "간병기간", v.worked.length ? `${v.worked.length}일간` : ""],
        ["간병인 성명", v.cgName, "환자와의 관계", v.relation], ["간병인 연락처", v.cgTel, "소속업체", FIRM]],
      days: Array.from({ length: ROWS }, (_, k) => v.worked[i + k]).map(w => ({ date: w ? w.d.slice(5).replace("-", "/") : "", h: w ? String(w.h) : "", tasks: TASKS.map(k => [k === "기타" ? k : k + "보조", !!w?.t[k]]) })),
    });
    return out;
  }

  function diary(f, seal) {
    const { c, x } = page(1248), blue = "#a9c3df", l = 90, r = 1160;
    const box = (a, t, b, m, fill) => { if (fill) { x.fillStyle = fill; x.fillRect(a, t, b - a, m - t); x.fillStyle = "#000"; } x.lineWidth = 2; x.strokeRect(a, t, b - a, m - t); };
    const th = (a, t, b, m, s) => { box(a, t, b, m, blue); text(x, s, (a + b) / 2, (t + m) / 2, 22, { weight: 700, w: b - a - 12 }); };
    const td = (a, t, b, m, s) => { box(a, t, b, m); text(x, s, (a + b) / 2, (t + m) / 2, 22, { w: b - a - 16 }); };
    text(x, "(간병인/간병업체 작성용)", l, 178, 26, { align: "left" });
    box(l, 234, r, 304); text(x, "간병 일지", 625, 270, 40, { weight: 700 });
    th(l, 346, 263, 389, "환자명"); td(263, 346, 411, 389, f.ptName); th(411, 346, 482, 389, "성별");
    box(482, 346, 660, 389); [["(", 512], ["남", 541], ["/", 571], ["여", 601], [")", 630]].forEach(([s, cx]) => text(x, s, cx, 368, 22));
    if (f.sex) { x.lineWidth = 2.5; x.beginPath(); x.arc(f.sex === "남" ? 541 : 601, 367, 17, 0, 7); x.stroke(); }
    th(660, 346, 803, 389, "생년월일"); td(803, 346, r, 389, f.ptBirth);
    f.info.forEach((q, i) => {
      const t = 389 + i * 43.5, b = t + 43.5;
      th(l, t, 263, b, q[0]); td(263, t, 554, b, q[1]); th(554, t, 722, b, q[2]); td(722, t, r, b, q[3]);
    });
    const top = 598, head = 78, rh = 87;
    th(l, top, 247, top + head, "간병일자"); th(247, top, 390, top + head, "간병시간"); th(390, top, r, top + head, "간병 업무");
    for (let i = 0; i < ROWS; i++) {
      const t = top + head + i * rh, m = t + rh / 2, w = f.days[i];
      td(l, t, 247, t + rh, w.date); box(247, t, 390, t + rh); box(390, t, r, t + rh);
      line(x, 270, m + 13, 334, m + 13); if (w.h) text(x, w.h, 302, m, 22, { w: 60 }); text(x, "시간", 358, m, 22);
      w.tasks.forEach(([s, on], j) => {
        const cx = [442, 588, 735, 883, 1031][j], bx = cx + (s === "기타" ? 56 : 99);
        text(x, s, cx, m, 21, { align: "left", w: 88 }); x.lineWidth = 2; x.strokeRect(bx, m - 8, 17, 17);
        if (on) { x.lineWidth = 3.5; x.beginPath(); x.moveTo(bx + 2, m); x.lineTo(bx + 8, m + 7); x.lineTo(bx + 19, m - 12); x.stroke(); }
        if (j < 4) text(x, "/", bx + 31, m, 21);
      });
    }
    text(x, "작성일시 :", 667, 1603, 24, { align: "left" }); text(x, f.date.replace(/ /g, "   "), 1132, 1603, 24, { align: "right" });
    text(x, "작 성 자 :", 667, 1650, 24, { align: "left" }); text(x, [...f.ceo].join(" "), 960, 1654, 34);
    stamp(x, seal, 1096, 1660, 78);
    return c;
  }

  // 글꼴이 나눠서 내려오므로, 서류에 쓸 글자를 먼저 불러온 뒤 그립니다 (글꼴 서버가 느리면 기기 글꼴 사용)
  async function render(v, seal) {
    const chars = `재직증명서간병확인서일지회사명대표자소속위성생년월담당업무호환수발기간용도보험제출부터까현와같이을합니다상실원료금정총관계연락처체시남여식활동배변생기타조/~()[]:.,X￦${FIRM}${CEO}${hangul(v.total)}${v.cgName}${v.ptName}${v.hospital}${v.relation}0123456789`;
    if (document.fonts) await Promise.race([Promise.all([400, 700].map(w => document.fonts.load(`${w} 20px "Pretendard Variable"`, chars))).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
    return sheet(v).map(f => f.days ? diary(f, seal) : certificate(f, seal));
  }

  // 큰 서류를 화면 크기로 부드럽게 줄입니다 (그대로 줄이면 가는 선이 끊겨 보임)
  function shrink(c, width) {
    const w = Math.min(W, Math.round(Math.min(420, width) * (window.devicePixelRatio || 1)));
    const o = document.createElement("canvas"); o.width = w; o.height = Math.round(w * H / W);
    const x = o.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, o.width, o.height); return o;
  }
  const fileName = (p, ext = "pdf") => `간병인청구_${p.cgName}_${p.ptName}_${p.from.replace(/-/g, "")}.${ext}`.replace(/[\\/:*?"<>|\s]/g, "");
  // 서류 + 이체확인증(JPEG dataURL)을 한 PDF로. seal이 없으면 (인) 자리만
  async function pdf(v, slips, seal) { return makePdf([...(await render(v, seal)).map(c => c.toDataURL("image/jpeg", .88)), ...slips]); }
  return { prepare, sheet, render, shrink, won, fileName, pdf };
})();
