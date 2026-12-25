/* 간병인 청구 서류 → 한글파일(.hwpx). 내용은 PDF와 같은 CareDocs.sheet에서 가져옵니다 (care.html 직원 화면, care-admin.html)
   글꼴·크기·여백·테두리는 처음 받은 한글 양식(재직증명서·간병확인서)의 값을 그대로 옮긴 것입니다.
   인감은 넣지 않고 (인) 자리만 둡니다. 고칠 수 있는 파일이라 날인본은 PDF로만 만듭니다. */
const CareHwpx = (() => {
  const x = s => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>', HC = "http://www.hancom.co.kr/hwpml/2011/";
  // 한컴오피스가 저장하는 것과 같은 이름공간 묶음 (빠지면 못 여는 버전이 있음)
  const NS = Object.entries({ ha: HC + "app", hp: HC + "paragraph", hp10: "http://www.hancom.co.kr/hwpml/2016/paragraph", hs: HC + "section", hc: HC + "core", hh: HC + "head", hhs: HC + "history", hm: HC + "master-page",
    hpf: "http://www.hancom.co.kr/schema/2011/hpf", dc: "http://purl.org/dc/elements/1.1/", opf: "http://www.idpf.org/2007/opf/", ooxmlchart: "http://www.hancom.co.kr/hwpml/2016/ooxmlchart", hwpunitchar: "http://www.hancom.co.kr/hwpml/2016/HwpUnitChar",
    epub: "http://www.idpf.org/2007/ops", config: "urn:oasis:names:tc:opendocument:xmlns:config:1.0" }).map(([k, v]) => `xmlns:${k}="${v}"`).join(" ");
  const LANGS = ["hangul", "latin", "hanja", "japanese", "other", "symbol", "user"], all = v => LANGS.map(l => `${l}="${v}"`).join(" ");

  /* ---------- 모양 목록 (번호로 불러 씁니다) ---------- */
  const NONE = 1, BOX = 3, HEAD = 4, EDGE = 5; // 테두리: 없음 / 실선 / 실선+파랑 / 바깥 굵은 선(EDGE + 왼1 오른2 위4 아래8 + 이중선 위16 아래32)
  const SOLID = ["SOLID", "0.12 mm"], THICK = ["SOLID", "0.4 mm"], DBL = ["DOUBLE_SLIM", "0.5 mm"], NO = ["NONE", "0.1 mm"];
  const border = (id, [l, r, t, b], fill) => `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>`
    + [["left", l], ["right", r], ["top", t], ["bottom", b]].map(([k, [ty, w]]) => `<hh:${k}Border type="${ty}" width="${w}" color="#000000"/>`).join("") + `<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>`
    + (fill ? `<hc:fillBrush><hc:winBrush faceColor="${fill}" hatchColor="#999999" alpha="0"/></hc:fillBrush>` : "") + "</hh:borderFill>";
  const BORDERS = [border(1, [NO, NO, NO, NO]), border(2, [NO, NO, NO, NO]), border(3, [SOLID, SOLID, SOLID, SOLID]), border(4, [SOLID, SOLID, SOLID, SOLID], "#A9C3DF"),
    ...Array.from({ length: 64 }, (_, k) => border(EDGE + k, [k & 1 ? THICK : SOLID, k & 2 ? THICK : SOLID, k & 16 ? DBL : k & 4 ? THICK : SOLID, k & 32 ? DBL : k & 8 ? THICK : SOLID]))];
  const CH = { base: [1000], cert: [1200], certTitle: [2500], red: [1200, "#FF0000", 1], day: [1050], dayB: [1050, "#000000", 1], dayTitle: [1900, "#000000", 1], task: [1000], gap: [1300], tiny: [500] };
  const chId = k => Object.keys(CH).indexOf(k);
  const CHARS = Object.values(CH).map(([h, color = "#000000", bold], i) => `<hh:charPr id="${i}" height="${h}" textColor="${color}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2"><hh:fontRef ${all(0)}/><hh:ratio ${all(100)}/><hh:spacing ${all(0)}/><hh:relSz ${all(100)}/><hh:offset ${all(0)}/>${bold ? "<hh:bold/>" : ""}<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>`);
  const LEFT = 0, CENTER = 1, RIGHT = 2, HEADLINE = 3, SIGN = 4; // 제목(줄 간격 90%), 서명(가운데보다 조금 오른쪽)
  const PARAS = [["LEFT"], ["CENTER"], ["RIGHT", { right: 2400 }], ["CENTER", {}, 90], ["CENTER", { left: 11000 }]].map(([a, mg = {}, gapPct = 160], i) => {
    const m = `<hh:margin>${["intent", "left", "right", "prev", "next"].map(k => `<hc:${k} value="${mg[k] || 0}" unit="HWPUNIT"/>`).join("")}</hh:margin><hh:lineSpacing type="PERCENT" value="${gapPct}" unit="HWPUNIT"/>`;
    return `<hh:paraPr id="${i}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0"><hh:align horizontal="${a}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/>${m}<hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>`;
  });
  const NUM = `<hh:numbering id="1" start="0"><hh:paraHead start="1" level="1" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^1.</hh:paraHead><hh:paraHead start="1" level="2" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">^2.</hh:paraHead><hh:paraHead start="1" level="3" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^3)</hh:paraHead><hh:paraHead start="1" level="4" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">^4)</hh:paraHead><hh:paraHead start="1" level="5" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">(^5)</hh:paraHead><hh:paraHead start="1" level="6" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">(^6)</hh:paraHead><hh:paraHead start="1" level="7" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="CIRCLED_DIGIT" charPrIDRef="4294967295" checkable="1">^7</hh:paraHead><hh:paraHead start="1" level="8" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="CIRCLED_HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="1">^8</hh:paraHead><hh:paraHead start="1" level="9" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_JAMO" charPrIDRef="4294967295" checkable="0"/><hh:paraHead start="1" level="10" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="ROMAN_SMALL" charPrIDRef="4294967295" checkable="1"/></hh:numbering>`;
  const list = (tag, items) => `<hh:${tag} itemCnt="${items.length}">${items.join("")}</hh:${tag}>`;
  const HEADER = `${XML}<hh:head ${NS} version="1.5" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList>`
    + list("fontfaces", LANGS.map(l => `<hh:fontface lang="${l.toUpperCase()}" fontCnt="1"><hh:font id="0" face="나눔고딕" type="TTF" isEmbedded="0"><hh:substFont face="함초롬돋움" type="TTF" isEmbedded="0"/><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font></hh:fontface>`))
    + list("borderFills", BORDERS) + list("charProperties", CHARS) + list("tabProperties", ['<hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/>']) + list("numberings", [NUM]) + list("paraProperties", PARAS)
    + list("styles", ['<hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>'])
    + `</hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption><hh:trackchageConfig flags="56"/></hh:head>`;

  /* ---------- 문단·표 ---------- */
  let pid = 0;
  const para = (inner, { ch = "base", al = LEFT, brk = 0 } = {}) => `<hp:p id="${pid++}" paraPrIDRef="${al}" styleIDRef="0" pageBreak="${brk}" columnBreak="0" merged="0"><hp:run charPrIDRef="${chId(ch)}">${inner}</hp:run></hp:p>`;
  const P = (s, o) => para(`<hp:t>${x(s)}</hp:t>`, o);
  // cols: 칸 경계, rows: [높이, [{ c: 시작칸, n: 칸 수, s: 글 또는 문단들, b: 테두리, ch, al }]]
  function table(cols, rows, o, side = 283) {
    const w = cols.at(-1) - cols[0], h = rows.reduce((s, r) => s + r[0], 0), n = cols.length - 1;
    return para(`<hp:tbl id="${1000 + pid}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="${rows.length}" colCnt="${n}" cellSpacing="0" borderFillIDRef="${BOX}" noAdjust="0"><hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${h}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="${side}" right="${side}" top="141" bottom="141"/>`
      + rows.map(([rh, cells], r) => "<hp:tr>" + cells.map(({ c, n: span = 1, s, b = BOX, ch, al = CENTER, v = "CENTER" }) =>
        `<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${b}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${v}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${typeof s === "function" ? s() : P(s, { ch, al })}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${span}" rowSpan="1"/><hp:cellSz width="${cols[c + span] - cols[c]}" height="${rh}"/><hp:cellMargin left="${side}" right="${side}" top="141" bottom="141"/></hp:tc>`).join("") + "</hp:tr>").join("") + "</hp:tbl><hp:t/>", o);
  }
  const SEC = `<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="WIDELY" width="59528" height="84186" gutterType="LEFT_ONLY"><hp:margin header="1417" footer="1417" gutter="0" left="4252" right="4252" top="4252" bottom="2835"/></hp:pagePr>`
    + [["footNotePr", '<hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/>', "EACH_COLUMN"], ["endNotePr", '<hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/>', "END_OF_DOCUMENT"]].map(([t, mid, pl]) => `<hp:${t}><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>${mid}<hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="${pl}" beneathText="0"/></hp:${t}>`).join("")
    + ["BOTH", "EVEN", "ODD"].map(t => `<hp:pageBorderFill type="${t}" borderFillIDRef="${NONE}" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>`).join("")
    + `</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>`;

  /* ---------- 서류 ---------- */
  const gap = (s, n) => [...s].join(" ".repeat(n));
  const label = s => gap(s, { 1: 0, 2: 5, 3: 2 }[s.length] ?? (s === "담당업무" || s === "재직기간" || s === "간병기간" ? 0 : 1));
  function certificate(f, first) {
    const cols = [0, 8066, 23531, 27696, 31597, 47893], ch = "cert", H = 3993;
    const edge = (c, n, i) => EDGE + (c === 0 ? 1 : 0) + (c + n === 5 ? 2 : 0) + (i ? 0 : 16);
    const rows = f.rows.map((r, i) => {
      const cell = (c, n, t, k = ch) => ({ c, n, s: t, b: edge(c, n, i), ch: k }), a = cell(0, 1, r.label ? label(r.label) : "");
      if (r.pair) return [H, [a, cell(1, 1, r.a), cell(2, 2, label(r.pair)), cell(4, 1, r.b)]];
      if (r.b !== undefined) return [H, [a, cell(1, 2, r.a), cell(3, 2, r.b)]];
      return [H, [a, cell(1, 4, r.a, r.red ? "red" : ch)]];
    });
    const blank = n => Array.from({ length: n }, () => P("", { ch })).join("");
    const body = () => blank(3) + P(f.statement, { ch, al: CENTER }) + blank(2) + P(f.date, { ch, al: CENTER }) + blank(6) + P(`대표자 성명 : ${gap(f.ceo, 1)}   (인)`, { ch, al: SIGN });
    return para((first ? SEC : "") + "<hp:t/>", { ch: "gap", brk: first ? 0 : 1 }) + P("", { ch: "gap" })
      + table(cols, [[7731, [{ c: 0, n: 5, s: gap(f.title, f.title === "재직증명서" ? 2 : 1), b: EDGE + 1 + 2 + 4 + 32, ch: "certTitle", al: HEADLINE }]], ...rows, [33594, [{ c: 0, n: 5, s: body, b: EDGE + 1 + 2 + 8, v: "TOP" }]]], { al: CENTER }, 510);
  }
  function diary(f) {
    const u = v => Math.round(v * 47.6), th = (c, n, s) => ({ c, n, s, b: HEAD, ch: "dayB" }), td = (c, n, s, al) => ({ c, n, s, ch: "day", al });
    const mark = on => on ? "■" : "□";
    return P("(간병인/간병업체 작성용)", { ch: "cert", brk: 1 }) + P("", { ch: "base" })
      + table([90, 1160].map(u), [[u(70), [{ c: 0, s: "간병 일지", ch: "dayTitle" }]]], { al: CENTER }) + P("", { ch: "base" })
      + table([90, 263, 411, 482, 580, 660, 745, 803, 1160].map(u), [
        [u(43.5), [th(0, 1, "환자명"), td(1, 1, f.ptName), th(2, 1, "성별"), td(3, 2, `${mark(f.sex === "남")} 남   ${mark(f.sex === "여")} 여`), th(5, 2, "생년월일"), td(7, 1, f.ptBirth)]],
        ...f.info.map(q => [u(43.5), [th(0, 1, q[0]), td(1, 3, q[1]), th(4, 2, q[2]), td(6, 2, q[3])]])], { al: CENTER }) + P("", { ch: "base" })
      + table([90, 247, 390, 1160].map(u), [[u(70), [th(0, 1, "간병일자"), th(1, 1, "간병시간"), th(2, 1, "간병 업무")]],
        ...f.days.map(d => [u(84), [td(0, 1, d.date), td(1, 1, `${d.h || "____"} 시간`), { c: 2, ch: "task", s: d.tasks.map(([k, on]) => `${k} ${mark(on)}`).join(" / ") }]])], { al: CENTER })
      + P("", { ch: "base" }) + P(`작성일시 :   ${f.date}`, { ch: "cert", al: RIGHT }) + P("", { ch: "tiny" }) + P(`작 성 자 :   ${gap(f.ceo, 1)}     (인)`, { ch: "cert", al: RIGHT });
  }

  function build(v) {
    pid = 0;
    const sheets = CareDocs.sheet(v), body = sheets.map((f, i) => f.days ? diary(f) : certificate(f, i === 0)).join("");
    const at = new Date().toISOString().replace(/\.\d+/, ""), te = new TextEncoder();
    const files = {
      mimetype: "application/hwp+zip", // 반드시 맨 앞, 압축 없이
      "version.xml": `${XML}<hv:HCFVersion xmlns:hv="${HC}version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="Hancom Office Hangul" appVersion="13, 0, 0, 1408 WIN32LEWindows_10"/>`,
      "Contents/header.xml": HEADER,
      "Contents/section0.xml": `${XML}<hs:sec ${NS}>${body}</hs:sec>`,
      "Preview/PrvText.txt": "재직증명서 · 간병확인서 · 간병일지\r\n",
      "settings.xml": `${XML}<ha:HWPApplicationSetting xmlns:ha="${HC}app"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>`,
      "META-INF/container.xml": `${XML}<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/></ocf:rootfiles></ocf:container>`,
      "META-INF/manifest.xml": `${XML}<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>`,
      "Contents/content.hpf": `${XML}<opf:package ${NS} version="" unique-identifier="" id=""><opf:metadata><opf:title>간병인 청구 서류</opf:title><opf:language>ko</opf:language><opf:meta name="CreatedDate" content="text">${at}</opf:meta><opf:meta name="ModifiedDate" content="text">${at}</opf:meta></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`,
    };
    return new Blob([makeZip(Object.entries(files).map(([name, s]) => ({ name, data: te.encode(s) })))], { type: "application/hwp+zip" });
  }
  return { build };
})();
