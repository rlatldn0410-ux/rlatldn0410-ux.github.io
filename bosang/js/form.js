/* 청구서 자동작성: (1) 보험사 양식에 입력값 채우기 (2) 양식 미등록 시 표준 청구서 (3) 팩스 표지 */
const FONT = (g, px, w = 400) => g.font = `${w} ${px}px "Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR",sans-serif`;

const has = (c, it) => (c.items || []).includes(it) ? "V" : "";
function fieldValues(c, staff) {
  const [y, m, d] = (c.accDate || "").split("-"), t = new Date();
  const rrn = c.rrn || "", birth = c.birth || "";
  const bSame = c.bSame !== false, rel = (c.bRel || "").trim(), nat = (c.nation ?? "대한민국").trim(), korean = /^(대한민국|한국|내국인|korea)$/i.test(nat);
  const brelEtc = !bSame && rel && !/배우자|남편|아내|처|^(부|모|부모|아버지|어머니|父|母)$|자녀|아들|딸|형제|자매|형|누나|오빠|언니|동생/.test(rel) ? rel : "";
  return {
    name: c.name, rrn, rrn1: rrn.split("-")[0] || "", rrn2: rrn.split("-")[1] || "", birth,
    phone: c.phone, job: c.job, addr: [c.addr, c.addr2].filter(Boolean).join(" "),
    cRrn: c.pSame ? rrn : "", pName: c.pSame ? c.name : c.pName, pRel: c.pSame ? "본인" : c.pRel, pPhone: c.pSame ? c.phone : c.pPhone,
    chk_disease: c.accType === "질병" ? "V" : "", chk_injury: c.accType === "상해" ? "V" : "", chk_traffic: c.accType === "교통사고" ? "V" : "",
    accDate: c.accDate, accY: y || "", accM: m || "", accD: d || "", accDesc: c.accDesc, hosp: c.hosp, diag: c.diag || "",
    todayYY: String(t.getFullYear()).slice(2), accYY: (y || "").slice(2), chk_i_silson: has(c, "실손의료비"), chk_sms: "V", chk_all: "V", chk_i_silson_in: has(c, "실손의료비") && has(c, "입원") ? "V" : "", chk_i_silson_out: has(c, "실손의료비") && (has(c, "통원") || !has(c, "입원")) ? "V" : "", isInjury: /상해|교통사고/.test(c.accType || "") ? "V" : "", chk_manual_acct: c.acctMode === "auto" ? "" : "V", sangdong: "상동",
    chk_notify_insured: "V", chk_planner_yes: c.notify === "planner" ? "V" : "", chk_planner_no: c.notify === "planner" ? "" : "V",
    chk_first: c.claimKind === "추가" ? "" : "V", chk_add: c.claimKind === "추가" ? "V" : "", chk_auto_acct: c.acctMode === "auto" ? "V" : "",
    chk_i_hosp: has(c, "입원"), chk_i_out: has(c, "통원"), chk_i_surg: has(c, "수술"), chk_i_diag: has(c, "진단"),
    chk_i_death: has(c, "사망"), chk_i_disab: has(c, "장해"), chk_i_etc: has(c, "기타"), chk_agree: "V",
    bank: c.bank, acct: c.acct, holder: c.holder || c.name,
    today: ymd(t), todayY: String(t.getFullYear()), todayM: pad(t.getMonth() + 1), todayD: pad(t.getDate()),
    staffName: staff?.name || "", staffPhone: staff?.phone || "",
    // 수익자(보험금 받으실 분): 직원이 입력한 값. '피보험자와 동일'이면 피보험자 정보
    bName: bSame ? c.name : c.bName, bRrn: bSame ? rrn : c.bRrn || "", bPhone: bSame ? c.phone : c.bPhone, bRel: bSame ? "본인" : c.bRel,
    bAddr: bSame ? [c.addr, c.addr2].filter(Boolean).join(" ") : c.bAddr, bJob: bSame ? c.job : "",
    bNameS: bSame ? "상동" : c.bName, bRrnS: bSame ? "상동" : c.bRrn || "", bSameV: bSame ? "V" : "", chk_agree_b: bSame ? "" : "V",
    chk_brel_spouse: !bSame && /배우자|남편|아내|처/.test(rel) ? "V" : "", chk_brel_parent: !bSame && /^(부|모|부모|아버지|어머니|父|母)$/.test(rel) ? "V" : "",
    chk_brel_child: !bSame && /자녀|아들|딸/.test(rel) ? "V" : "", chk_brel_sibling: !bSame && /형제|자매|형|누나|오빠|언니|동생/.test(rel) ? "V" : "",
    chk_brel_etc: brelEtc ? "V" : "", brelEtc,
    nation: nat, chk_korean: korean ? "V" : "", nationForeign: korean ? "" : nat,
    chk_owner_yes: c.owner === "0" ? "" : "V", chk_owner_no: c.owner === "0" ? "V" : "", email: c.email || ""
  };
}

// 등록된 보험사 양식 + 필드 위치 → 채워진 페이지 이미지들
async function renderTemplate(tpl, c, staff) {
  const v = fieldValues(c, staff), out = [];
  for (let p = 0; p < tpl.pages.length; p++) {
    const img = await loadImg(tpl.pages[p]), W = img.width, H = img.height;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d"); g.drawImage(img, 0, 0); g.fillStyle = "#0a1a5c"; g.textBaseline = "middle";
    for (const f of tpl.fields.filter(f => f.page === p)) {
      if (f.if && !v[f.if]) continue; // 조건부 칸(예: 재해일 때만 쓰는 재해발생 항목)
      const px = f.size * W / 1000;
      if (f.key === "sign") {
        if (!c.sign) continue;
        if (f.clr) { g.fillStyle = "#fff"; g.fillRect(f.clr[0] * W, f.clr[1] * H, (f.clr[2] - f.clr[0]) * W, (f.clr[3] - f.clr[1]) * H); g.fillStyle = "#0a1a5c"; } // 회색 '서명' 안내문구 지우기
        g.drawImage(await loadImg(c.sign), f.x * W, f.y * H - px * 1.2, px * 7.5, px * 2.5); continue;
      }
      FONT(g, px, f.key.startsWith("chk_") ? 800 : 500); g.textAlign = f.align || "left";
      const val = v[f.key] || "";
      if (f.clr && val) { g.fillStyle = "#fff"; g.fillRect(f.clr[0] * W, f.clr[1] * H, (f.clr[2] - f.clr[0]) * W, (f.clr[3] - f.clr[1]) * H); g.fillStyle = "#0a1a5c"; } // 양식의 회색 안내문구 위에 쓸 때만 지움
      if (f.cells) { // 한 칸에 한 글자씩 쓰는 양식(주민번호·전화번호·날짜 칸)
        const ch = [...String(val).replace(/[^0-9A-Za-z]/g, "")]; g.textAlign = "center";
        f.cells.forEach((cx, i) => ch[i] && g.fillText(ch[i], cx * W, f.y * H));
      } else if (f.wrap || f.key === "accDesc" || f.key === "addr") {
        const mw = (f.w || 0.5) * W, max = f.lines || 4;
        const count = () => { let n = 1, line = ""; for (const ch of String(val)) { if (ch === "\n" || g.measureText(line + ch).width > mw) { n++; line = ch === "\n" ? "" : ch; } else line += ch; } return n; };
        let s = px; while (s > px * 0.6 && count() > max) FONT(g, s -= px * 0.05, 500); // 칸에 다 안 들어가면 글자를 줄임
        const n = count(), lh = s * 1.3;
        wrapText(g, val, f.x * W, f.y * H - (f.vc ? (Math.min(n, max) - 1) * lh / 2 : 0), mw, lh, max);
      } else {
        if (f.w) { let s = px; while (s > px * 0.6 && g.measureText(val).width > f.w * W) FONT(g, s -= px * 0.05, 500); }
        g.fillText(val, f.x * W, f.y * H);
      }
      g.textAlign = "left";
    }
    out.push(cv.toDataURL("image/jpeg", 0.9));
  }
  return out;
}

// 양식 미등록 보험사용 표준 보험금 청구서 (A4 200dpi)
async function renderStandard(c, ins, staff) {
  const W = 1654, H = 2339, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"), v = fieldValues(c, staff); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#111";
  const L = 110, R = W - 110;
  FONT(g, 30); g.fillText(`${ins.name} 귀중`, L, 130);
  FONT(g, 76, 800); g.textAlign = "center"; g.fillText("보 험 금  청 구 서", W / 2, 250); g.textAlign = "left";
  g.fillRect(L, 290, R - L, 5);
  let y = 330; const KW = 330, RH = 84; g.lineWidth = 2; g.strokeStyle = "#222";
  const sec = t => { FONT(g, 34, 800); g.fillStyle = "#0b3b8c"; g.fillText("■ " + t, L, y + 40); g.fillStyle = "#111"; y += 66; };
  const row = (pairs) => {
    const cw = (R - L) / pairs.length;
    pairs.forEach(([k, val], i) => {
      const x = L + i * cw, kw = Math.min(KW, cw * 0.42);
      g.fillStyle = "#eef2f9"; g.fillRect(x, y, kw, RH); g.fillStyle = "#111";
      g.strokeRect(x, y, kw, RH); g.strokeRect(x + kw, y, cw - kw, RH);
      FONT(g, 30, 700); g.fillText(k, x + 20, y + 54); FONT(g, 32); wrapText(g, val || "", x + kw + 18, y + 54, cw - kw - 30, 36, 1);
    }); y += RH;
  };
  sec("피보험자(보험대상자)");
  row([["성명", v.name], ["주민등록번호", v.rrn]]);
  row([["휴대폰", v.phone], ["직업", v.job]]);
  row([["주소", v.addr]]);
  y += 24; sec("계약자");
  row([["성명", v.pName], ["관계", v.pRel]]);
  row([["연락처", v.pPhone], ["보상안내", c.notify === "planner" ? "보험설계사" : "보험청구인"]]);
  row([["수익자", v.bName], ["관계", v.bRel]]);
  y += 24; sec("진료(사고) 정보");
  row([["사고유형", c.accType], ["진료(사고)일", v.accDate]]);
  row([["병원명", v.hosp], ["청구 담보", (c.items || []).join(", ")]]);
  g.strokeRect(L, y, R - L, 200); FONT(g, 30, 700); g.fillText("질병·사고 내용", L + 20, y + 50); FONT(g, 32);
  wrapText(g, v.accDesc || "", L + 20, y + 105, R - L - 40, 42, 2); y += 224;
  sec("보험금 수령 계좌");
  row([["은행", v.bank], ["예금주", v.holder]]);
  row([["계좌번호", c.acctMode === "auto" ? "보험료 자동이체 계좌" : v.acct]]);
  y += 80; FONT(g, 29);
  y = wrapText(g, "본인은 위 보험금 청구와 관련하여 개인(신용)정보 및 민감정보(건강정보)의 수집·이용, 보험회사 제공에 동의하며, 프라임에셋 약관본부 천안지사 담당자가 본 청구서류를 대리 접수하는 것에 동의합니다.", L, y, R - L, 44);
  y += 50; FONT(g, 34, 700); g.textAlign = "center"; g.fillText(`${v.today.replace(/-/g, ". ")}.`, W / 2, y); g.textAlign = "left";
  y += 70; const bx = R - 460, bw = 460, bh = 170;
  FONT(g, 36, 700); g.fillText(`청구인(피보험자)   ${v.name}`, L + 260, y + bh / 2 + 12);
  g.strokeStyle = "#999"; g.lineWidth = 2; g.strokeRect(bx, y, bw, bh);
  FONT(g, 24); g.fillStyle = "#999"; g.fillText("(서명)", bx + bw - 90, y + bh - 16); g.fillStyle = "#111";
  if (c.sign) g.drawImage(await loadImg(c.sign), bx + 20, y + 10, bw - 40, (bw - 40) * 260 / 700);
  FONT(g, 26); g.fillStyle = "#555";
  g.fillText(`접수 대리: 프라임에셋 약관본부 천안지사  담당 ${v.staffName} ${v.staffPhone}`, L, H - 120);
  return [cv.toDataURL("image/jpeg", 0.9)];
}

// 팩스 표지
function renderCover(c, ins, staff, pages) {
  const W = 1654, H = 2339, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#111";
  FONT(g, 140, 900); g.fillText("FAX", 110, 250);
  FONT(g, 40, 700); g.fillText("보험금 청구서류 송부", 110, 330); g.fillRect(110, 370, W - 220, 6);
  const rows = [["수  신", `${ins.name} 보상(보험금) 담당자`], ["수신팩스", ins.fax || "-"], ["발  신", "프라임에셋 약관본부 천안지사"],
    ["담당자", `${staff?.name || ""}  ${staff?.phone || ""}`], ["발신팩스", staff?.fax || "-"], ["일  시", ymdhms()],
    ["매  수", `${pages}매 (표지 포함)`], ["피보험자", `${c.name}  (${(c.rrn || "").slice(0, 6)})`], ["내  용", `보험금 청구 (${c.accType || ""} / ${c.accDate || ""})`]];
  let y = 480; rows.forEach(([k, v]) => { FONT(g, 42, 700); g.fillText(k, 140, y); FONT(g, 42); g.fillText(v, 480, y); g.fillStyle = "#ddd"; g.fillRect(110, y + 34, W - 220, 2); g.fillStyle = "#111"; y += 110; });
  FONT(g, 32); g.fillStyle = "#444";
  wrapText(g, "본 팩스에는 개인정보(민감정보)가 포함되어 있습니다. 수신처가 잘못된 경우 즉시 폐기하시고 발신자에게 연락 부탁드립니다.", 110, H - 260, W - 220, 46);
  return cv.toDataURL("image/jpeg", 0.88);
}
