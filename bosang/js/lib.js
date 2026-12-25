/* 공통 유틸: 브라우저 DB(IndexedDB), 이미지 처리, PDF 읽기/만들기 — 모두 무료·서버 불필요 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ymdhms = (d = new Date()) => `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const fmtPhone = v => { const d = String(v).replace(/\D/g, "");
  if (/^(050\d|070|080)/.test(d) || d.length === 12) return d.replace(/^(\d{4})(\d{3,4})(\d{4}).*$/, "$1-$2-$3");
  if (/^02/.test(d)) return d.replace(/^(02)(\d{3,4})(\d{4}).*$/, "$1-$2-$3");
  if (/^1[5-9]\d{2}/.test(d)) return d.replace(/^(\d{4})(\d{4}).*$/, "$1-$2");
  return d.replace(/^(\d{3})(\d{3,4})(\d{4}).*$/, "$1-$2-$3"); };
const maskRrn = r => r ? r.slice(0, 8) + "******" : "";
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2800); };

/* ---------- IndexedDB ---------- */
const DB = (() => {
  let p;
  const open = () => p ||= new Promise((res, rej) => {
    const r = indexedDB.open("bosang", 1);
    r.onupgradeneeded = () => ["customers", "claims", "forms", "kv"].forEach(s => r.result.createObjectStore(s, { keyPath: "id" }));
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const run = async (s, mode, fn) => { const d = await open(); return new Promise((res, rej) => {
    const t = d.transaction(s, mode), q = fn(t.objectStore(s)); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
  return {
    all: s => run(s, "readonly", st => st.getAll()),
    get: (s, id) => run(s, "readonly", st => st.get(id)),
    put: (s, v) => run(s, "readwrite", st => st.put(v)),
    del: (s, id) => run(s, "readwrite", st => st.delete(id)),
    clear: s => run(s, "readwrite", st => st.clear())
  };
})();

/* ---------- 이미지 ---------- */
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
// 긴 변 max px로 줄이고, scan=true면 흑백·대비 강화(팩스용)
async function toJpeg(src, { max = 1700, q = 0.82, scan = false } = {}) {
  const img = await loadImg(src), r = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  if (scan) {
    const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) { let y = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]; y = Math.max(0, Math.min(255, (y - 60) * 1.5)); a[i] = a[i + 1] = a[i + 2] = y; }
    g.putImageData(d, 0, 0);
  }
  return c.toDataURL("image/jpeg", q);
}
const fileToDataUrl = f => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });

/* PDF → 페이지 이미지 (pdf.js). withText=true면 글자 위치(0~1 비율)도 함께 */
async function pdfToImages(file, scale = 2, withText = false) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
  const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise, out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale });
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    const img = c.toDataURL("image/jpeg", 0.9);
    if (!withText) { out.push(img); continue; }
    const tc = await page.getTextContent(), items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const [a, b, cc, d, e, f] = it.transform, [x, y] = vp.convertToViewportPoint(e, f), h = Math.hypot(cc, d) * scale;
      items.push({ str: it.str, x: x / vp.width, y: (y - h * 0.35) / vp.height, w: it.width * scale / vp.width, h: h / vp.height, hw: h / vp.width });
    }
    out.push({ img, text: mergeRuns(items) });
  }
  return out;
}
// 같은 줄에서 가까이 붙은 글자 조각을 하나로 합침 ("성", "명" → "성명")
function mergeRuns(items) {
  items.sort((p, q) => Math.abs(p.y - q.y) > Math.min(p.h, q.h) * 0.4 ? p.y - q.y : p.x - q.x);
  const runs = [];
  for (const it of items) {
    const r = runs[runs.length - 1];
    if (r && Math.abs(r.y - it.y) < Math.min(r.h, it.h) * 0.4 && it.x - (r.x + r.w) < r.hw * 1.2 && it.x >= r.x) {
      r.parts.push({ s: it.str, x: it.x, w: it.w }); r.str += it.str; r.w = Math.max(r.w, it.x + it.w - r.x);
    } else runs.push({ ...it, parts: [{ s: it.str, x: it.x, w: it.w }] });
  }
  return runs.map(r => ({ ...r, key: r.str.replace(/\s|[:：·\.\*\[\]]/g, "") }));
}
// 파일(이미지/PDF) → JPEG dataURL 배열
async function filesToPages(files, opt) {
  const out = [];
  for (const f of files) {
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) for (const p of await pdfToImages(f)) out.push(await toJpeg(p, opt));
    else if (f.type.startsWith("image/")) out.push(await toJpeg(URL.createObjectURL(f), opt));
  }
  return out;
}

/* 파일 여러 개 → ZIP (압축 없이 묶기, 외부 라이브러리 없음) */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) { // files: [{ name, data: Uint8Array }]
  const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4], [18, f.data.length, 4], [22, f.data.length, 4], [26, nm.length, 2], [28, 0, 2]]
      .forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    const c = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4], [20, f.data.length, 4], [24, f.data.length, 4], [28, nm.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]]
      .forEach(([o, v, s]) => s === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true));
    parts.push(new Uint8Array(h.buffer), nm, f.data); cd.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + f.data.length;
  }
  const cdSize = cd.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, cdSize, 4], [16, off, 4]].forEach(([o, v, s]) => s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true));
  return new Blob([...parts, ...cd, new Uint8Array(e.buffer)], { type: "application/zip" });
}
const dataUrlBytes = u => Uint8Array.from(atob(u.split(",")[1]), c => c.charCodeAt(0));

/* JPEG 이미지들 → A4 PDF (외부 라이브러리 없이 직접 작성) */
async function makePdf(jpegs, data) { // data: 화면에는 안 보이게 함께 넣을 글 (영문·숫자만)
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0; const push = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const W = 595.28, H = 841.89, n = jpegs.length;
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const obj = (id, body) => { offs[id] = len; push(`${id} 0 obj\n`); body(); push("\nendobj\n"); };
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`));
  for (let i = 0; i < n; i++) {
    const img = await loadImg(jpegs[i]), bin = Uint8Array.from(atob(jpegs[i].split(",")[1]), c => c.charCodeAt(0));
    const s = Math.min(W / img.width, H / img.height), w = img.width * s, h = img.height * s, x = (W - w) / 2, y = (H - h) / 2;
    const pid = 3 + i * 3, cs = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
    obj(pid, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${pid + 2} 0 R >> >> /Contents ${pid + 1} 0 R >>`));
    obj(pid + 1, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(pid + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>\nstream\n`); push(bin); push("\nendstream"); });
  }
  const total = 3 + n * 3 + (data ? 1 : 0);
  if (data) obj(total - 1, () => push(`<< /Length ${data.length} >>\nstream\n${data}\nendstream`));
  const xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(String(offs[i]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}

function download(blobOrUrl, name) {
  const a = document.createElement("a"); a.href = typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}

/* 서명 패드 */
function signPad(canvas) {
  const g = canvas.getContext("2d"); let on = false, dirty = false;
  const clear = () => { g.clearRect(0, 0, canvas.width, canvas.height); dirty = false; }; // 투명 배경 → 양식 글자를 가리지 않음
  clear(); g.lineWidth = 5; g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#111";
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
  canvas.addEventListener("pointerdown", e => { on = true; canvas.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pos(e)); });
  canvas.addEventListener("pointermove", e => { if (on) { g.lineTo(...pos(e)); g.stroke(); dirty = true; } });
  ["pointerup", "pointercancel"].forEach(t => canvas.addEventListener(t, () => on = false));
  return { clear, get signed() { return dirty; }, url: () => canvas.toDataURL("image/png"),
    async load(u, knockout = false) { clear(); if (!u) return; g.drawImage(await loadImg(u), 0, 0, canvas.width, canvas.height); dirty = true;
      if (knockout) { const d = g.getImageData(0, 0, canvas.width, canvas.height), a = d.data; // 사진 속 흰 종이 배경 제거
        for (let i = 0; i < a.length; i += 4) { const y = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]; if (y > 170) a[i + 3] = 0; else { a[i] = a[i + 1] = a[i + 2] = Math.max(0, y - 60); } }
        g.putImageData(d, 0, 0); } } };
}

/* 텍스트 줄바꿈 */
function wrapText(g, text, x, y, maxW, lh, maxLines = 99) {
  let line = "", n = 0;
  for (const ch of String(text).replace(/\r/g, "")) {
    if (ch === "\n" || g.measureText(line + ch).width > maxW) { g.fillText(line, x, y); y += lh; line = ch === "\n" ? "" : ch; if (++n >= maxLines) return y; }
    else line += ch;
  }
  g.fillText(line, x, y); return y + lh;
}

/* 보험사 배지: 공식 로고가 있으면 로고, 없으면 글자 배지 */
function monogram(name) {
  const short = name.replace(/(손해보험|화재|생명|라이프|해상|공제|보험)$/, "").replace(/^(BNP파리바)/, "") || name;
  const label = /^[A-Za-z]/.test(short) ? short.slice(0, 3) : short.slice(0, 2);
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  const logo = typeof LOGO !== "undefined" && LOGO[name];
  if (logo) return `<span class="mono logo" style="--h:${h}" data-l="${esc(label)}"><img src="logos/${esc(logo)}" alt="${esc(name)}" loading="lazy" onerror="const m=this.parentNode;m.classList.remove('logo');m.textContent=m.dataset.l"></span>`;
  return `<span class="mono" style="--h:${h}">${esc(label)}</span>`;
}
