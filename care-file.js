/* 간병인 청구 신청 파일(PDF): 간병인이 담당자에게 보내고, 담당자가 care.html에서 열면 신청서가 채워집니다.
   앞쪽은 사람이 읽는 신청 내용, 뒤쪽은 이체확인증, 안쪽에 같은 내용이 데이터로 한 번 더 들어 있습니다. 서버에 올라가지 않습니다. */
const CareFile = (() => {
  const W = 1240, H = 1754, L = 96, R = W - 96, MARK = "CARE1:", FONT = '"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  const TASKS = ["식사", "활동", "배변", "위생", "기타"];

  async function pages(p) {
    const dot = s => s.replace(/-/g, "."), won = n => n.toLocaleString("ko-KR") + "원", n = p.days.length;
    const rows = [["담당자", p.staff], ["신청일", dot(p.made)], null,
      ["간병인", `${p.cgName} (${p.cgBirth})`], ["연락처", p.cgTel], ["환자와의 관계", p.relation], ["재직기간", `${dot(p.jobFrom)} ~ ${p.jobTo ? dot(p.jobTo) : "현재"}`], null,
      ["환자", `${p.ptName} (${p.ptBirth}, ${p.sex})`], ["병원", p.hospital], null,
      ["간병기간", `${dot(p.from)} ~ ${dot(p.to)} (간병 ${n}일)`], ["간병료", `${won(p.fee)} × ${n}일 = ${won(p.fee * n)}`], null,
      ...p.days.map(r => [dot(r.d), `${r.h}시간 · ${r.t.join(", ")}`]), null,
      ["동의", `개인정보 수집·이용, 민감정보 처리, 제3자 제공 (${p.agree} 동의서)`]];
    if (document.fonts) await Promise.race([Promise.all([500, 700].map(w => document.fonts.load(`${w} 26px "Pretendard Variable"`, "간병인 청구 신청서" + JSON.stringify(rows)))).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
    const out = []; let x, y = H;
    const put = (s, px, weight, size, color, w) => { x.font = `${weight} ${size}px ${FONT}`; const m = x.measureText(s).width; if (m > w) x.font = `${weight} ${size * w / m}px ${FONT}`; x.fillStyle = color; x.fillText(s, px, y); };
    for (const r of rows) {
      if (y > H - 130) {
        const c = document.createElement("canvas"); c.width = W; c.height = H; x = c.getContext("2d");
        x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.textBaseline = "middle"; out.push(c);
        y = 130; put(out.length > 1 ? "간병인 청구 신청서 (이어서)" : "간병인 청구 신청서", L, 700, 44, "#1f3a63", R - L);
        y = 178; x.fillStyle = "#1f3a63"; x.fillRect(L, y, R - L, 3); y += 44;
      }
      if (!r) { x.fillStyle = "#cfc8ba"; x.fillRect(L, y, R - L, 1); y += 34; continue; }
      put(r[0], L, 700, 26, "#5b6474", 220); put(r[1], L + 240, 500, 26, "#1b2430", R - L - 240); y += 46;
    }
    return out.map(c => c.toDataURL("image/jpeg", .85));
  }

  const toB64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });
  async function build(p, slips) {
    const sheets = await pages(p), json = JSON.stringify({ ...p, sheets: sheets.length });
    return makePdf([...sheets, ...slips], MARK + (await toB64(new Blob([json]))).split(",")[1]);
  }

  const bad = () => ({ msg: "간병인 청구 신청 파일이 아닙니다. 일반회원이 보낸 PDF 원본을 골라 주세요." });
  // 남이 보낸 파일이므로 아는 항목만, 정해진 형식일 때만 꺼냅니다
  async function read(file) {
    if (file.size > 30 * 1024 * 1024) throw bad();
    const bytes = new Uint8Array(await file.arrayBuffer()), s = new TextDecoder("latin1").decode(bytes); // 한 바이트가 한 글자라 위치가 같습니다
    const a = s.lastIndexOf("stream\n" + MARK), b = s.indexOf("\nendstream", a);
    if (a < 0 || b < 0) throw bad();
    let j;
    try { j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.slice(a + 7 + MARK.length, b)), c => c.charCodeAt(0)))); } catch { throw bad(); }
    if (!j || !Array.isArray(j.days)) throw bad();
    const str = (k, n) => String(j[k] ?? "").slice(0, n), day = k => /^\d{4}-\d\d-\d\d$/.test(j[k]) ? j[k] : "";
    const p = { cgName: str("cgName", 20), cgBirth: str("cgBirth", 8), cgTel: str("cgTel", 13), relation: str("relation", 20), jobFrom: day("jobFrom"), jobTo: day("jobTo"), ptName: str("ptName", 20), ptBirth: str("ptBirth", 8),
      sex: str("sex", 1), hospital: str("hospital", 40), from: day("from"), to: day("to"), fee: Math.min(1e8, Math.max(0, Math.floor(Number(j.fee)) || 0)), staff: str("staff", 20), made: day("made"), agree: day("agree"),
      days: j.days.slice(0, 92).filter(r => /^\d{4}-\d\d-\d\d$/.test(r?.d)).map(r => ({ d: r.d, h: Number(r.h) || 0, t: TASKS.filter(k => Array.isArray(r.t) && r.t.includes(k)) })) };
    return { p, slips: await images(bytes, Number(j.sheets) || 0) };
  }
  // makePdf로 만든 PDF에서 skip쪽 뒤의 그림을 화질 손실 없이 꺼냅니다
  async function images(bytes, skip = 0) {
    const s = new TextDecoder("latin1").decode(bytes), out = [], re = /\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g;
    for (let m, i = 0; (m = re.exec(s)); i++) {
      const end = re.lastIndex + Number(m[1]);
      if (i >= skip && out.length < 10) out.push(await toB64(new Blob([bytes.subarray(re.lastIndex, end)], { type: "image/jpeg" })));
      re.lastIndex = end;
    }
    return out;
  }
  return { build, read, images };
})();
