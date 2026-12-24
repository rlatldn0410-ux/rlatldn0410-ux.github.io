/* 약관 비교 엔진 — 화면과 무관한 계산만 모아 둠 (브라우저·Node 공용)
   1) pageLines : pdf.js 글자 조각 → 읽는 순서의 줄 (회전 페이지·2단 편집 처리)
   2) parse     : 줄 → 약관(보통약관·특별약관·별표)별 조항
   3) compare   : 두 문서의 조항을 짝지어 바뀐 글자를 찾음 */
(function (root) {
  "use strict";

  /* ---------- 글자 정리 ---------- */
  const CIRC = "❶❷❸❹❺❻❼❽❾❿", LOST = "◻"; // ◻ = PDF에 글자 정보가 없어 번호를 알 수 없는 네모 번호
  function clean(s) {
    return s.replace(/[\u{F02B1}-\u{F02BA}]/gu, c => CIRC[c.codePointAt(0) - 0xF02B1]) // 한글(HWP) 전용 네모 번호
      .replace(/\uF000/g, LOST).replace(/[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFF}]/gu, "•")
      .replace(/[\u0000-\u001f\u00a0\u200b\ufeff]/g, " ").replace(/․/g, "·").replace(/[｢]/g, "「").replace(/[｣]/g, "」");
  }
  const tight = s => s.replace(/\s+/g, "");

  /* ---------- 1) 줄 만들기 ----------
     items: [{ s, x, y, w, h, a }] — 화면 기준 좌표(왼쪽 위 0,0), a = 글자 방향(라디안) */
  function pageLines(items, W) {
    const list = [];
    for (const it of items) {
      if (Math.abs(it.a) > 0.1) continue; // 옆면 색인 등 세워 쓴 글자
      const s = clean(it.s); if (!s.trim()) continue;
      list.push({ s, x: it.x, y: it.y, w: it.w, h: it.h || 10 });
    }
    if (!list.length) return [];
    const g = gutter(list, W);
    const cols = g ? [list.filter(i => i.x + i.w / 2 < g), list.filter(i => i.x + i.w / 2 >= g)] : [list];
    return cols.map(c => toLines(noTabs(c))).filter(c => c.length);
  }
  // 가운데를 세로로 비워 둔 띠가 있으면 2단으로 판단
  function gutter(list, W) {
    const n = 120, hit = new Array(n + 1).fill(0);
    for (const i of list) {
      const a = Math.max(0, Math.floor(i.x / W * n)), b = Math.min(n, Math.floor((i.x + i.w) / W * n));
      for (let k = a; k <= b; k++) hit[k]++;
    }
    let best = null;
    const max = Math.floor(list.length * 0.02);
    for (let k = Math.round(n * 0.4); k <= Math.round(n * 0.6); k++) {
      if (hit[k] > max) continue;
      let e = k; while (e < n * 0.62 && hit[e + 1] <= max) e++;
      if (!best || e - k > best.e - best.k) best = { k, e };
      k = e + 1;
    }
    if (!best || best.e - best.k < 1) return 0;
    const x = (best.k + best.e + 1) / 2 / n * W, len = f => list.filter(f).reduce((t, i) => t + i.s.length, 0);
    const L = len(i => i.x + i.w / 2 < x), R = len(i => i.x + i.w / 2 >= x);
    return Math.min(L, R) > 60 && Math.min(L, R) > (L + R) * 0.12 ? x : 0;
  }
  // 본문이 아닌 표시 제거: 여백에 세로로 쌓은 색인 글자("상/해/관/련"), 안내 상자 옆 이름표("용어/풀이").
  // 줄 끝의 짧은 낱말("습니다")을 잘못 지우지 않도록, 옆 글자와 뚝 떨어져 있고 세로로 줄지어 있을 때만 지움
  function noTabs(list) {
    const body = list.filter(i => i.s.trim().length >= 6); if (body.length < 5) return list;
    const q = (f, p) => { const v = body.map(f).sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(v.length * p))]; };
    const R = q(i => i.x + i.w, 0.97), L = q(i => i.x, 0.03);
    const alone = i => !list.some(o => o !== i && Math.abs(o.y - i.y) < i.h * 0.6 && Math.max(o.x - (i.x + i.w), i.x - (o.x + o.w)) < i.h * 0.8);
    const short = list.filter(i => /^\s*[가-힣]{1,2}\s*$/.test(i.s) && alone(i));
    const thead = i => list.some(o => /^\s*정의\s*$/.test(o.s) && Math.abs(o.y - i.y) < i.h * 0.6); // "용어 | 정의" 표 머리글은 본문
    const drop = new Set(short.filter(i => /^\s*(용어|풀이|인용|문구)\s*$/.test(i.s) && i.x < L + i.h * 4 && !thead(i)
      || (i.x > R || i.x + i.w < L) && short.filter(o => Math.abs(o.x + o.w / 2 - i.x - i.w / 2) < 3).length >= 3));
    return list.filter(i => !drop.has(i));
  }
  function toLines(list) {
    const rows = [];
    for (const i of list.slice().sort((p, q) => p.y - q.y || p.x - q.x)) {
      let r = null;
      for (let k = rows.length - 1; k >= 0 && k >= rows.length - 3; k--) if (Math.abs(rows[k].y - i.y) < Math.min(rows[k].h, i.h) * 0.5) { r = rows[k]; break; }
      if (r) r.p.push(i); else rows.push({ y: i.y, h: i.h, p: [i] });
    }
    return rows.sort((a, b) => a.y - b.y).map(r => {
      r.p.sort((a, b) => a.x - b.x);
      let t = "", end = null;
      for (const i of r.p) { if (end !== null && i.x - end > i.h * 0.15) t += " "; t += i.s; end = i.x + i.w; }
      return { t: t.replace(/\s+/g, " ").trim(), y: r.y, h: r.h };
    }).filter(l => l.t);
  }

  // 쪽마다 되풀이되는 머리말·꼬리말과 쪽 번호 제거. cols: [{ page, lines }]
  function dropRunning(cols) {
    const key = t => tight(t).replace(/\d+/g, "#"), edge = c => [0, 1, c.lines.length - 2, c.lines.length - 1].filter((v, i, a) => v >= 0 && v < c.lines.length && a.indexOf(v) === i);
    const cnt = new Map();
    for (const c of cols) for (const k of new Set(edge(c).map(i => key(c.lines[i].t)))) cnt.set(k, (cnt.get(k) || 0) + 1);
    const min = Math.max(4, cols.length * 0.04);
    const out = [];
    for (const c of cols) {
      const drop = new Set(edge(c).filter(i => { const k = key(c.lines[i].t); return /^[-–—|\s#]*$/.test(k) || (cnt.get(k) >= min && k.length < 60 && !HEAD1.test(c.lines[i].t) && !HEAD2.test(c.lines[i].t)); }));
      c.lines.forEach((l, i) => { if (!drop.has(i)) out.push({ t: l.t, page: c.page }); });
    }
    return out;
  }

  /* ---------- 2) 조항 나누기 ---------- */
  const HEAD1 = /^제\s*(\d+)\s*조\s*(?:의\s*(\d+))?\s*(?=[(（【\[])/;   // 제5조(보험금의 지급)
  const HEAD2 = /^(\d{1,3})\s*[.．]\s*()(?=[(（])/;                          // 5. (보험금의 지급)
  const TOC = /[·.…‥∙]{4,}\s*\d*\s*$/;
  const NAME = /^(?!.*[.。]\s*$)(.{0,70}(?:약관|특약|추가조항))\s*(?:[(\[<（【].{1,40}[)\]>）】])?$/;
  const ANNEX = /^[【\[<〔]\s*((?:별표|법규|부표|붙임|별첨)\s*\d*(?:\s*-\s*\d+)?)\s*[】\]>〕]\s*(.{0,60})$/;
  const PARTICLE = /^(에|의|을|를|은|는|이|가|와|과|로|으로|부터|까지|및|또는|내지|중|제\s*\d+\s*[항호]|[,，·~」])/;

  const CITE = /[.다]$|에서\s*정한|에\s*(따|의|해당)|[을를]($|\s)|참조|상의\s/, ANNEX_NAME = "별표·법규";

  // 제목 괄호는 겹치거나(납입최고(독촉)) 다음 줄로 이어질 수 있어 짝이 맞을 때까지 읽음
  function heading(lines, i) {
    const t = lines[i].t;
    if (TOC.test(t)) return null;
    let m = t.match(HEAD1), kind = 1;
    if (!m) { m = t.match(HEAD2); kind = 2; }
    if (!m) return null;
    let s = t.slice(m[0].length), used = 0, end = close(s);
    while (end < 0 && used < 2 && lines[i + used + 1]) { const n = lines[i + ++used].t; if (TOC.test(n)) return null; s += " " + n; end = close(s); }
    if (end < 0 || end > 90 || end < 2) return null;
    const rest = s.slice(end + 1).trim();
    if (/^\d{1,4}$/.test(rest)) return null; // 점선 없는 목차
    return { kind, no: +m[1], sub: +(m[2] || 0), title: s.slice(1, end).trim(), rest, used };
  }
  function close(s) {
    let d = 0;
    for (let i = 0; i < s.length; i++) { if ("(（【[".includes(s[i])) d++; else if (")）】]".includes(s[i]) && !--d) return i; }
    return -1;
  }
  function parse(lines) {
    const secs = []; let sec = null, art = null, prev = null, annex = false, annexSec = null;
    const newSec = name => { sec = { name, arts: [] }; secs.push(sec); };
    const newArt = (label, title, page) => { art = { label, title, page, lines: [], sec: sec.name }; sec.arts.push(art); };
    for (let i = 0; i < lines.length; i++) {
      const { t, page } = lines[i];
      if (TOC.test(t)) continue;
      const ax = t.match(ANNEX);
      if (ax && !PARTICLE.test(ax[2]) && !CITE.test(ax[2])) {
        if (!annexSec) { newSec(ANNEX_NAME); annexSec = sec; } else sec = annexSec; newArt(ax[1].replace(/\s+/g, ""), ax[2], page); annex = true; prev = null; continue;
      }
      const h = heading(lines, i);
      if (h && isHead(h, prev, annex)) {
        const first = h.no === 1 && !h.sub, name = first || !sec ? sectionName(art, lines, i) : "";
        if (annex && !name) { art.lines.push(t); continue; }     // 별표 안에 인용된 법 조문
        if (first && prev && prev.no <= 3 && !name) { art.lines.push(t); continue; }
        if (!sec || first || annex) newSec(name || (h.title === "목적" ? "보통약관" : secs.length ? `이름 없는 약관 (${page}쪽)` : "본문"));
        annex = false; prev = h;
        newArt(h.kind === 1 ? `제${h.no}조${h.sub ? "의" + h.sub : ""}` : `${h.no}.`, h.title, page);
        if (h.rest) art.lines.push(h.rest);
        i += h.used;
        continue;
      }
      if (/^제\s*\d+\s*[관장절]\s*[^\d]{2,40}$/.test(t) && !/[.다]$/.test(t)) continue;           // "제2관 보험금의 지급" 같은 묶음 제목
      if (art) art.lines.push(t);
    }
    for (const s of secs) for (const a of s.arts) a.text = joinLines(a.lines);
    // 목차에서 잘못 잡힌 빈 조항은 버림
    for (const s of secs) if (s.arts.length > 2 && s.arts.filter(a => tight(a.text).length < 5).length > s.arts.length * 0.7) s.arts = [];
    if (annexSec) { annexSec.arts = annexSec.arts.filter(a => tight(a.text).length >= 5); secs.splice(secs.indexOf(annexSec), 1); secs.push(annexSec); } // 별표는 맨 뒤 한 묶음으로
    return secs.filter(s => s.arts.length);
  }
  // 줄 맨 앞에 온 "제5조(보험금의 지급)에서…" 같은 인용을 제목과 구분
  function isHead(h, prev, annex) {
    const cite = PARTICLE.test(h.rest) || /^[①-⑳❶-❿◻]\s*(에|의|을|를|및|부터|내지|또는|[,，~])/.test(h.rest);
    if (h.no === 1 && !h.sub) return !cite;
    if (annex || !prev || prev.kind !== h.kind) return false;
    const next = h.no === prev.no + 1 && !h.sub || h.no === prev.no && h.sub === prev.sub + 1;
    if (next) return !cite || /^이\s/.test(h.rest);
    return !cite && h.no > prev.no && h.no <= prev.no + 2;
  }
  const NO = /^\d{1,3}(?:\s*-\s*\d+)*\s*[.)]?\s+(?=[^\d\s])/;
  function sectionName(art, lines, i) {
    for (let k = i - 1; k >= Math.max(0, i - 14); k--) {
      const t = lines[k].t;
      if (TOC.test(t) || !NAME.test(t) || (i - k > 5 && !NO.test(t) && t.length > 40)) continue;
      let name = t, top = k;
      // "6-1 운전자 …(1회한)" + "(매월5년간지급) 특별약관"처럼 두세 줄로 나뉜 이름
      if (!NO.test(t)) for (let j = k - 1; j >= Math.max(0, k - 2); j--) {
        if (/[.다]$/.test(lines[j].t) || lines[j].t.length > 60) break;
        if (NO.test(lines[j].t) && !/^\d+\s*[.)]/.test(lines[j].t)) { name = lines.slice(j, k + 1).map(l => l.t).join(" "); top = j; break; }
      }
      if (art) { const p = art.lines.lastIndexOf(lines[top].t); if (p >= 0 && p >= art.lines.length - 18) art.lines.length = p; } // 앞 조항 끝에 붙은 제목 떼기
      return name.replace(NO, "").replace(/^[\s■□○●◆▶【\[]+/, "").replace(/[】\]]$/, "").replace(/^(보통약관)\s*\1$/, "$1").trim() || t;
    }
    // "36 외제차와 사고시 자기차량수리비용"처럼 '약관'이 안 붙은 번호 제목
    for (let k = i - 1; k >= Math.max(0, i - 6); k--) if (NO.test(lines[k].t) && lines[k].t.length < 50 && !/[.다,]$|^\d+\s*[.)]/.test(lines[k].t)) return lines[k].t.replace(NO, "").trim();
    return "";
  }
  const ITEM = /^([❶-❿◻①-⑳](?!\s*(?:에|의|을|를|및|부터|내지|또는|[,.]))|[⑴-⒇㉠-㉭]|\d{1,2}\s*[.)]|[가-하]\s*[.)]|\(\d+\)|[-※■□○●▶◆•])/;
  function joinLines(ls) {
    let out = "";
    for (const l of ls) out += !out ? l : ITEM.test(l) ? "\n" + l : " " + l;
    return out;
  }

  /* ---------- 3) 비교 ---------- */
  // 띄어쓰기는 줄바꿈 위치에 따라 달라지므로 비교에서 제외하고 숫자는 통째로 한 덩어리로 봄
  let loose = false; // 한쪽에 ◻가 있으면 네모 번호(❶…)끼리는 비교하지 않음
  const SKIP = /[❶-❿◻]/g, same = (a, b) => loose ? tight(a.replace(SKIP, "")) === tight(b.replace(SKIP, "")) : tight(a) === tight(b);
  function tokens(s) {
    const out = [], re = /\d[\d,]*(?:\.\d+)?|[A-Za-z]+|\S/g; let m;
    while ((m = re.exec(s))) if (!loose || !/[❶-❿◻]/.test(m[0])) out.push({ s: m[0], a: m.index, b: m.index + m[0].length });
    return out;
  }
  function myers(A, B, limit) {
    const n = A.length, m = B.length, max = Math.min(n + m, limit), V = new Int32Array(2 * max + 3), trace = [], o = max + 1;
    for (let d = 0; d <= max; d++) {
      trace.push(V.slice(o - d - 1, o + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && V[o + k - 1] < V[o + k + 1]) ? V[o + k + 1] : V[o + k - 1] + 1, y = x - k;
        while (x < n && y < m && A[x] === B[y]) { x++; y++; }
        V[o + k] = x;
        if (x >= n && y >= m) return back(trace, n, m);
      }
    }
    return null;
  }
  function back(trace, x, y) {
    const same = [];
    for (let d = trace.length - 1; d >= 0; d--) {
      const v = trace[d], c = d + 1, k = x - y;
      const pk = k === -d || (k !== d && v[c + k - 1] < v[c + k + 1]) ? k + 1 : k - 1, px = d ? v[c + pk] : 0, py = d ? px - pk : 0;
      while (x > px && y > py && x > 0 && y > 0) { x--; y--; same.push([x, y]); }
      x = px; y = py;
    }
    return same.reverse();
  }
  // 결과: { a: [[시작,끝]…], b: [[시작,끝]…] } — 각 원문에서 달라진 글자 범위
  function diff(ta, tb) {
    const A = tokens(ta), B = tokens(tb), ka = A.map(t => t.s), kb = B.map(t => t.s);
    let s = 0, ea = ka.length, eb = kb.length;
    while (s < ea && s < eb && ka[s] === kb[s]) s++;
    while (ea > s && eb > s && ka[ea - 1] === kb[eb - 1]) { ea--; eb--; }
    const da = new Uint8Array(A.length), db = new Uint8Array(B.length);
    da.fill(1, s, ea); db.fill(1, s, eb);
    const mid = ea > s && eb > s ? myers(ka.slice(s, ea), kb.slice(s, eb), 3000) : [];
    if (mid) {
      // 우연히 겹친 한두 글자는 같은 것으로 치지 않음
      let run = [];
      const flush = () => { const len = run.reduce((t, [x]) => t + ka[s + x].length, 0); if (len >= 3) for (const [x, y] of run) { da[s + x] = 0; db[s + y] = 0; } run = []; };
      for (const p of mid) { const q = run[run.length - 1]; if (q && (p[0] !== q[0] + 1 || p[1] !== q[1] + 1)) flush(); run.push(p); }
      flush();
    }
    return { a: spans(A, da), b: spans(B, db) };
  }
  function spans(T, f) {
    const out = [];
    for (let i = 0; i < T.length; i++) if (f[i]) { if (i && f[i - 1]) out[out.length - 1][1] = T[i].b; else out.push([T[i].a, T[i].b]); }
    return out;
  }
  function grams(s) { const t = tight(s), g = new Set(); for (let i = 0; i < t.length - 1; i++) g.add(t.substr(i, 2)); return g; }
  function dice(a, b) {
    if (!a.size || !b.size) return a.size === b.size ? 1 : 0;
    let n = 0; const [p, q] = a.size < b.size ? [a, b] : [b, a];
    for (const x of p) if (q.has(x)) n++;
    return 2 * n / (a.size + b.size);
  }
  // 점수가 높은 짝부터 하나씩 확정
  function pair(X, Y, score, min) {
    const c = [];
    X.forEach((x, i) => Y.forEach((y, j) => { const s = score(x, y, i, j); if (s >= min) c.push([s, i, j]); }));
    c.sort((p, q) => q[0] - p[0] || Math.abs(p[1] - p[2]) - Math.abs(q[1] - q[2]));
    const ux = new Map(), uy = new Set();
    for (const [, i, j] of c) if (!ux.has(i) && !uy.has(j)) { ux.set(i, j); uy.add(j); }
    return ux;
  }
  const NUM = /\d[\d,]*(?:\.\d+)?/g;
  const nums = s => (s.replace(/(제\s*)?\d+\s*[.)]\s*(?=[(（])|제\s*\d+\s*조(의\s*\d+)?/g, " ").match(NUM) || []).map(n => n.replace(/,/g, "")).sort().join(" ");

  function compare(SA, SB) {
    loose = [SA, SB].some(S => S.some(s => s.arts.some(a => a.text.includes(LOST))));
    const prep = S => S.map(s => ({ name: s.name, g: grams(s.name.replace(/무배당|특별약관|특약|보통약관(?=.)|\d{4}/g, "") || s.name), t: grams(s.arts.map(a => a.title).join(" ")), base: /보통약관|^본문$/.test(s.name),
      arts: s.arts.map(a => ({ ...a, gt: grams(a.title), gb: grams(a.text) })) }));
    const A = prep(SA), B = prep(SB), only = A.length === 1 && B.length === 1;
    const sp = pair(A, B, (x, y) => only ? 1 : x.name === y.name ? 2 + dice(x.t, y.t) : x.base && y.base ? 1.5 : dice(x.g, y.g) * 0.8 + dice(x.t, y.t) * 0.2, 0.66);
    const rows = [], usedB = new Set(sp.values());
    const row = (x, y, sa, sb) => {
      const r = { a: x, b: y, secA: sa, secB: sb };
      if (!x || !y) r.st = x ? "del" : "add";
      else if (same(x.text, y.text) && same(x.title, y.title)) r.st = "same";
      else { r.st = "chg"; r.num = nums(x.text) !== nums(y.text); }
      return r;
    };
    const doPair = (sa, sb) => {
      const m = pair(sa.arts, sb.arts, (x, y) => dice(x.gt, y.gt) * 0.5 + dice(x.gb, y.gb) * 0.5 + (x.label === y.label ? 0.04 : 0), 0.45), rev = new Map([...m].map(([i, j]) => [j, i]));
      let i = 0;
      const upto = n => { for (; i < n; i++) if (!m.has(i)) rows.push(row(sa.arts[i], null, sa.name, sb.name)); };
      sb.arts.forEach((y, j) => { if (rev.has(j)) { const k = rev.get(j); if (k >= i) { upto(k); i = k + 1; } rows.push(row(sa.arts[k], y, sa.name, sb.name)); } else rows.push(row(null, y, sa.name, sb.name)); });
      const seen = new Set(rows.map(r => r.a)); sa.arts.forEach(x => { if (!seen.has(x)) rows.push(row(x, null, sa.name, sb.name)); });
    };
    // 새 약관 순서로 늘어놓고, 없어진 약관은 원래 위치 근처에
    const bySB = new Map([...sp].map(([i, j]) => [j, i])); let ia = 0;
    const gone = n => { for (; ia < n; ia++) if (!sp.has(ia)) A[ia].arts.forEach(x => rows.push(row(x, null, A[ia].name, ""))); };
    B.forEach((sb, j) => { if (bySB.has(j)) { const k = bySB.get(j); if (k >= ia) { gone(k); ia = k + 1; } doPair(A[k], sb); } else if (!usedB.has(j)) sb.arts.forEach(y => rows.push(row(null, y, "", sb.name))); });
    const shown = new Set(rows.map(r => r.a)); A.forEach((s, k) => { if (!sp.has(k)) s.arts.forEach(x => { if (!shown.has(x)) rows.push(row(x, null, s.name, "")); }); });
    return rows;
  }

  const api = { pageLines, dropRunning, parse, compare, diff, clean, tight };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.YG = api;
})(typeof window !== "undefined" ? window : globalThis);
