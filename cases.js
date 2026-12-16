"use strict";

const cases = [
  {
    "type": "판례",
    "title": "보험기간 중 교통사고였다면, 만기 뒤에 사망해도 사망보험금 지급",
    "reference": "대법원 2025다211789 · 2026. 5. 보도 (파기환송)",
    "tags": "사망보험금 교통재해 보험기간 만기 만료 사고 후 사망 약관 해석 작성자 불이익",
    "summary": "보험기간이 끝나기 석 달 전 교통사고를 당해 치료받다가 만기 두 달 뒤 사망한 사건입니다. 대법원은 '보험기간 중 교통재해로 사망하였을 때'라는 약관은 사고만 보험기간 안에 일어나면 된다고도 읽힐 수 있어 뜻이 명백하지 않으므로, 고객에게 유리하게 해석해 사망보험금을 지급해야 한다고 판단했습니다.",
    "source": "https://www.hankyung.com/article/2026050329241",
    "sourceLabel": "한국경제 보도"
  },
  {
    "type": "판례",
    "title": "주계약 보험금만 소송해도 특약 보험금 소멸시효가 함께 멈출 수 있음",
    "reference": "대법원 2026다200535 · 2026. 8. 12. 선고 (파기환송)",
    "tags": "소멸시효 3년 특약 주계약 운전자보험 자동차사고부상 시효중단 소송",
    "summary": "운전자보험 가입자가 주계약(중증자동차사고부상) 보험금만 먼저 소송으로 청구하고, 3년이 지난 뒤 특약(자동차사고부상) 보험금을 추가로 청구했습니다. 대법원은 같은 사고로 두 담보가 모두 충족되고 성격도 같다면, 주계약 소송으로 특약 보험금의 소멸시효도 중단된다고 보았습니다.",
    "source": "https://www.scourt.go.kr/sjudge/1786692665654_163105.pdf",
    "pdf": "https://www.scourt.go.kr/sjudge/1786692665654_163105.pdf"
  },
  {
    "type": "조정례",
    "title": "의학적 근거가 없는 비급여 치료는 실손보험금을 못 받을 수 있음",
    "reference": "금융감독원 분쟁조정사례 · 2026. 1. 16. 공개",
    "tags": "실손 비급여 요양병원 고주파 치료 수술 치료 목적 의학적 증거 거절",
    "summary": "요양병원에서 한 달간 고주파치료 등을 받은 경우와 비염으로 비밸브재건술을 받은 경우 모두 실손보험금 지급이 거절됐습니다. 금감원은 치료가 필요했다는 사실이 의사 소견만이 아니라 검사결과·수술기록 같은 객관적 의학 자료로 뒷받침되어야 한다고 보았습니다. 비급여 치료 전에 검사 결과와 기록을 꼭 챙기세요.",
    "source": "https://www.fss.or.kr/fss/job/fncCnflCase/view.do?caseSlno=128&menuNo=201195&pageIndex=1"
  },
  {
    "type": "조정례",
    "title": "교통사고 피해자가 상해 1~3급이면, 기소되지 않아도 형사합의금 지급",
    "reference": "금융분쟁조정위원회 제2026-3·4·5호 · 2026. 5. 13. 결정",
    "tags": "운전자보험 교통사고처리지원금 형사합의금 중상해 상해급수 1급 2급 3급 기소 불송치 합의",
    "summary": "운전자보험의 형사합의금(교통사고처리지원금)은 '중상해로 기소되거나, 피해자가 자동차손배법상 상해 1~3급인 경우' 지급됩니다. 합의 뒤 불송치되어 기소가 없었다는 이유로 거절된 3건에 대해, 분조위는 상해 1~3급이면 기소 여부와 관계없이 지급 대상이라며 모두 지급하도록 결정했습니다.",
    "source": "https://www.fss.or.kr/fss/bbs/B0000390/view.do?nttId=218695&menuNo=201193&pageIndex=1"
  },
  {
    type: "판례",
    title: "재해사망특약의 면책 예외 조항 해석",
    reference: "대법원 2015다243347 · 2016. 5. 12. 선고",
    tags: "사망보험금 재해사망 상해사망 자살 면책 약관 2년",
    summary: "이 사건 재해사망특약의 문구에 따라 책임개시일로부터 2년이 지나 발생한 자살에 대해 재해사망보험금 지급의무를 인정할 수 있다고 보아 원심을 파기환송했습니다.",
    source: "https://www.scourt.go.kr/portal/news/NewsViewAction.work?gubun=4&seqnum=5186",
    pdf: "case-pdfs/2015da243347.pdf"
  },
  {
    type: "판례",
    title: "재해사망보험금 청구권의 소멸시효",
    reference: "대법원 2016다218713·2016다218720 · 2016. 9. 30. 선고",
    tags: "사망보험금 재해사망 상해사망 자살 소멸시효 권리남용",
    summary: "보험회사의 소멸시효 항변을 권리남용으로 제한하려면 특별한 사정이 있어야 한다고 판단했습니다. 이 사건에서 대법원은 원심의 판단을 유지했습니다.",
    source: "https://scourt.go.kr/supreme/news/NewsViewAction2.work?gubun=4&seqnum=5366",
    pdf: "case-pdfs/2016da218713.pdf"
  },
  {
    type: "조정례",
    title: "사실혼 배우자의 사망에 따른 보험금 지급 요구",
    reference: "한국소비자원 소비자분쟁조정 사례",
    tags: "사망보험금 재해사망 상해사망 교통사고 사실혼 배우자 이혼 종피보험자",
    summary: "이혼 후에도 사실혼을 유지한 배우자가 이 계약에서 종피보험자 자격을 유지했다고 보아, 지정된 수익자에게 교통재해사망보험금을 지급할 책임을 인정한 사례입니다.",
    source: "https://www.kca.go.kr/odr/bj/br/osBjDecisionExamDetW.do?brdId=00000007&dataStts=Y&seq=1001872448",
    attachment: "https://www.kca.go.kr/home/board/downloadlink.do?bid=00000007&did=1001872448"
  },
  {
    type: "판례",
    title: "병원이 깎아 준 '지인 할인' 금액은 실손보험 보상 대상이 아님",
    reference: "대법원 2023다240916 · 2024. 10. 31. 선고",
    tags: "실손 실비 의료비 할인 감면 지인할인 실제부담 병원비 한방병원",
    summary: "병원이 지인 할인으로 진료비 일부를 감면해 주었는데 감면 전 금액으로 실손보험금을 청구한 사건입니다. 대법원은 감면받은 금액은 피보험자가 실제로 부담한 의료비가 아니므로 실손의료비 보상 대상이 아니라고 보아 원심을 파기환송했습니다. 실손보험은 실제로 낸 금액을 기준으로 보상합니다.",
    source: "https://www.scourt.go.kr/sjudge/1730890383997_195303.pdf",
    pdf: "https://www.scourt.go.kr/sjudge/1730890383997_195303.pdf"
  },
  {
    type: "판례",
    title: "백내장 다초점렌즈 진료비 조정, 그것만으로 불법행위는 아님",
    reference: "대법원 2023다205487 · 2024. 12. 24. 선고",
    tags: "실손 실비 백내장 다초점렌즈 인공수정체 비급여 검사비 손해배상 안과",
    summary: "다초점 인공수정체 비용이 실손 보장에서 빠지자 안과가 실손이 되는 검사비는 올리고 렌즈값은 낮춰 받은 사건입니다. 대법원은 비급여 진료비는 의료기관과 환자가 정하는 영역이라는 점 등을 들어, 그 사정만으로 의사와 환자의 공동불법행위를 인정하기 어렵다며 원심을 파기환송했습니다. 보험금 지급이 확정된다는 뜻은 아닙니다.",
    source: "https://www.law.go.kr/LSW/precInfoP.do?precSeq=600501",
    pdf: "https://scourt.go.kr/sjudge/1735639196767_185956.pdf"
  },
  {
    type: "판례",
    title: "고지의무 위반과 사고의 인과관계 — '관계없음'은 가입자가 증명해야",
    reference: "대법원 2024다272941 · 2025. 1. 9. 선고",
    tags: "고지의무 계약전알릴의무 인과관계 계약해지 백혈병 진료의뢰 상법655조",
    summary: "청약 직전 혈액 수치 이상으로 추가 진료를 의뢰받고도 알리지 않았다가 백혈병 진단을 받은 사건입니다. 대법원은 알리지 않은 사실이 사고에 영향을 주지 않았다는 점은 가입자 쪽이 증명해야 하고, 인과관계가 조금이라도 있을 여지가 있으면 보험금을 받을 수 없다고 보아 원심을 파기환송했습니다.",
    source: "https://www.scourt.go.kr/sjudge/1737004289327_141129.pdf",
    pdf: "https://www.scourt.go.kr/sjudge/1737004289327_141129.pdf"
  },
  {
    type: "판례",
    title: "요양병원 입원도 항암치료에 꼭 필요했다면 '암 직접치료 입원'",
    reference: "대법원 2016다230164·2016다230171 · 2016. 9. 9. 선고 (심리불속행 기각)",
    tags: "암입원 암입원비 요양병원 직접치료 항암치료 입원일당",
    summary: "보험사가 암 환자의 요양병원 입원은 회복·후유증 완화 목적이라 '암의 직접 치료 목적 입원'이 아니라고 다툰 사건입니다. 1·2심은 계속되는 항암치료 과정에서 그 치료에 꼭 필요한 입원이었다면 직접 치료 목적 입원에 해당한다고 보았고, 대법원이 보험사 상고를 심리불속행으로 기각해 확정됐습니다. 단순 요양 목적 입원은 인정되지 않은 판례도 있어 사안마다 판단합니다.",
    note: "대법원이 심리불속행으로 기각해 공개된 판결 원문이 없습니다."
  },
  {
    type: "판례",
    title: "배달 오토바이 사용 — 약관 설명을 안 했어도 상법으로는 해지 가능",
    reference: "대법원 2024다289680 · 2025. 8. 14. 선고",
    tags: "통지의무 계약후알릴의무 오토바이 이륜차 배달 직업변경 상해사망 상법652조 설명의무",
    summary: "운전하지 않는다고 답하고 가입한 피보험자가 배달 오토바이를 몰다 사망한 사건입니다. 대법원은 보험사가 약관을 설명하지 않아 약관 조항을 내세울 수 없더라도, 위험이 현저히 커졌을 때 알릴 의무는 상법이 정한 의무이므로 상법 제652조에 따른 해지는 따로 판단해야 한다며 원심을 파기환송했습니다. 직업이 바뀌거나 오토바이를 타기 시작하면 바로 보험사에 알려야 합니다.",
    source: "https://www.scourt.go.kr/sjudge/1755741127652_105207.pdf",
    pdf: "https://www.scourt.go.kr/sjudge/1755741127652_105207.pdf"
  },
  {
    type: "판례",
    title: "갑상선암 림프절 전이, 설명 안 했으면 일반암 기준 차액 지급",
    reference: "대법원 2023다250746 · 2025. 3. 13. 선고",
    tags: "암진단비 갑상선암 림프절 전이암 원발부위 소액암 일반암 설명의무",
    summary: "갑상선암과 림프절 전이 진단을 받았는데 보험사가 '원발부위 기준' 조항을 들어 갑상선암(소액암) 보험금만 지급한 사건입니다. 대법원은 이 조항은 받을 보험금을 직접 좌우하는 중요한 내용이라 보험사가 구체적으로 설명해야 하고, 설명하지 않았다면 그 조항을 주장할 수 없으므로 일반암 기준 금액과의 차액을 지급하는 것이 맞다며 원심을 파기환송했습니다.",
    source: "https://www.law.go.kr/LSW/precInfoP.do?precSeq=605061",
    pdf: "https://www.scourt.go.kr/sjudge/1742432849382_100729.pdf"
  },
  {
    type: "조정례",
    title: "효과 없이 반복된 도수치료는 실손 지급 대상이 아님",
    reference: "금융감독원 금융분쟁조정위원회 · 2016. 6. 9. 결정",
    tags: "실손 실비 도수치료 과잉진료 비급여 물리치료 분쟁조정 금감원",
    summary: "경추통으로 도수치료 19회를 받아 실손보험금을 받은 뒤 22회를 더 받고 청구했다가 거절된 사안입니다. 분쟁조정위원회는 질병에 대한 객관적 검사 결과가 없고 상태가 나아졌는지 의학적 평가 없이 반복된 도수치료는 질병 치료로 보기 어려워 실손 지급 대상이 아니라고 결정했습니다.",
    source: "https://www.fss.or.kr/fss/bbs/B0000188/view.do?nttId=12547&menuNo=200218",
    pdf: "https://www.fss.or.kr/fss/cmmn/file/fileDown.do?menuNo=200218&atchFileId=8ee621ce57400b0e0c3b80d1180a9b45&fileSn=2&bbsId="
  },
  {
    type: "조정례",
    title: "항암치료 중 요양병원 입원비 — 분조위 지급 권고를 보험사가 수용",
    reference: "금융감독원 금융분쟁조정위원회 · 2018년 결정 (2018. 11. 수용)",
    tags: "암입원 암입원비 요양병원 직접치료 항암치료 분쟁조정 금감원",
    summary: "암 수술 후 후유증이 심해 요양병원에 입원한 환자에게 보험사가 일부 기간만 암입원비를 주고 나머지는 직접치료가 아니라며 거절한 사안입니다. 분쟁조정위원회는 해당 입원도 암의 직접치료에 해당한다고 보아 지급을 권고했고, 보험사가 2018년 11월 이를 수용했습니다. 같은 날 다른 사안은 기각되어, 암입원비는 환자 상태와 치료 내용에 따라 개별 판단됩니다.",
    source: "https://news.bizwatch.co.kr/article/finance/2018/11/05/0023",
    sourceLabel: "보도 기사 (공개된 결정문 없음)"
  },
  {
    type: "조정례",
    title: "간편심사보험 — 추적관찰 혈액검사는 알려야 할 '추가검사'가 아님",
    reference: "금융감독원 금융분쟁조정위원회 · 2026. 7. 24. 결정",
    tags: "고지의무 계약전알릴의무 간편심사 유병자보험 추가검사 추적관찰 혈액검사 암진단비 계약해지 분쟁조정 금감원",
    summary: "가입 전 병원에서 '두 달 뒤 혈액검사'를 권유받은 사실을 알리지 않았다며 보험사가 계약을 해지하고 암진단비를 거절한 사안입니다. 분쟁조정위원회는 청약서의 추가검사는 이상 소견이 있어 더 정확한 진단을 위해 하는 검사를 뜻하며, 수치 변화를 지켜보는 추적관찰은 이에 해당하지 않는다고 보아 보험금 지급을 결정했습니다.",
    source: "https://www.fss.or.kr/fss/bbs/B0000188/view.do?nttId=219361&menuNo=200218#case1",
    pdf: "https://www.fss.or.kr/fss/cmmn/file/fileDown.do?menuNo=200218&atchFileId=e325d19fe80e46f6bb8dc451cc7c448a&fileSn=2&bbsId=#case1"
  },
  {
    type: "조정례",
    title: "임상시험 참여를 위한 입원은 알려야 할 '질병으로 인한 입원'이 아님",
    reference: "금융감독원 금융분쟁조정위원회 · 2026. 7. 24. 결정",
    tags: "고지의무 계약전알릴의무 간편심사 유병자보험 임상시험 입원 입원일당 계약해지 분쟁조정 금감원",
    summary: "가입 전 신약 임상시험에 참여하며 입원한 사실을 보험사가 '질병으로 인한 입원' 미고지로 보고 계약을 해지한 사안입니다. 분쟁조정위원회는 당시 병증이 통원으로 관리 가능했고 입원 목적이 치료가 아닌 임상시험 참여였다는 점 등을 들어 고지 대상이 아니라고 보고 보험금 지급을 결정했습니다.",
    source: "https://www.fss.or.kr/fss/bbs/B0000188/view.do?nttId=219361&menuNo=200218#case2",
    pdf: "https://www.fss.or.kr/fss/cmmn/file/fileDown.do?menuNo=200218&atchFileId=e325d19fe80e46f6bb8dc451cc7c448a&fileSn=2&bbsId=#case2"
  }
];

const SB_URL = "https://xcwcblnndpwzidnvlgev.supabase.co";
const SB_KEY = "sb_publishable_bEbrgGLqGaLP3pSwN4aARA_dSYEvjqE";
const FILE_BUCKET = "claim-files";
const MAX_FILES = 5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const params = new URLSearchParams(location.search);
const initialQuestion = params.get("q")?.trim().slice(0, 300) || "";
const scope = params.get("category");
const claims = scope === "claims";
const legal = scope === "legal";
const category = claims ? "청구사례 공유" : legal ? "판례·조정례" : "전체 자료";
const exampleQuestion = claims ? "실손" : "사망";
const form = document.querySelector("#case-form");
const input = document.querySelector("#case-query");
const type = document.querySelector("#case-type");
const status = document.querySelector("#case-status");
const results = document.querySelector("#case-results");
const syncStatus = document.querySelector("#case-sync");
const example = document.querySelector("#case-example");
const answer = document.querySelector("#case-answer");
const responsePanel = document.querySelector("#case-response");
let submitted = initialQuestion;
let followUpScope = null;
let lastMatches = [];
let retrieve;
let retrieveRelated;

function rebuildIndex() {
  retrieve = CaseSearch.index((!claims && !legal) ? cases : cases.filter(record => (record.type === "보험금 청구사례") === claims));
  if (claims) retrieveRelated = CaseSearch.index(cases.filter(record => record.type !== "보험금 청구사례"));
}

function addText(parent, element, text, className) {
  const node = document.createElement(element);
  node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function link(parent, text, url, download = false) {
  const node = addText(parent, "a", text);
  node.href = url;
  if (download) node.download = "";
  else {
    node.target = "_blank";
    node.rel = "noopener";
  }
}

function renderResults() {
  const engine = followUpScope ? CaseSearch.index(followUpScope) : retrieve;
  const query = submitted.replace(/^(그\s*중(에서)?|이\s*중(에서)?|그럼)\s*/, "");
  const detailRequest = followUpScope && /^(요약|핵심|결론|원문|다운로드|pdf|다시|자세히)/i.test(query);
  const matches = engine(detailRequest ? "" : query, type.value);
  const related = claims && !followUpScope && query
    ? retrieveRelated(query.replace(/(?:보험금\s*)?청구\s*사례/g, "").trim() || query, "")
    : [];
  const displayed = [...matches, ...related];
  lastMatches = displayed;
  responsePanel.hidden = !submitted;
  answer.replaceChildren();
  if (submitted && displayed.length) {
    addText(answer, "p", displayed.length > 1 ? "질문과 가까운 자료는 다음과 같습니다." : "다음 자료에서 질문과 관련된 쟁점을 다룹니다.");
    for (const [i, record] of displayed.slice(0, 3).entries()) {
      const p = addText(answer, "p", "", "answer-source");
      const source = addText(p, "a", record.title);
      source.href = "#result-" + i;
      addText(p, "span", ` · ${record.type} · ${record.reference}`);
      addText(answer, "p", record.summary.slice(0, 600), "answer-detail");
    }
  } else if (submitted) {
    addText(answer, "p", "현재 자료에서 이 질문에 답할 근거를 찾지 못했습니다. 사건번호나 보험금 종류, 쟁점으로 다시 물어보세요.");
  }
  results.replaceChildren();
  status.textContent = displayed.length
    ? (claims && !followUpScope ? `공유 청구사례 ${matches.length}건 · 관련 판례·조정례 ${related.length}건` : `자료 ${displayed.length}건`)
    : (claims && !submitted ? "현재 공개된 청구사례가 없습니다." : "일치하는 자료가 없습니다. 보험금 유형이나 사건번호로 다시 검색해 보세요.");
  for (const [index, record] of displayed.entries()) {
    if (related.length && index === matches.length) addText(results, "h2", "관련 판례·조정례", "case-related");
    const card = document.createElement("article");
    card.id = "result-" + index;
    addText(card, "p", `${record.type} · ${record.reference}`, "case-meta");
    addText(card, "h2", record.title);
    addText(card, "p", record.summary, "case-summary");
    const links = addText(card, "div", "", "case-links");
    if (record.pdf) {
      link(links, "PDF 웹 바로보기", record.pdf);
      link(links, "PDF 다운로드", record.pdf, true);
    }
    if (record.source && record.source !== record.pdf) link(links, record.sourceLabel || "공식 출처", record.source);
    if (record.note) addText(links, "span", record.note, "case-note");
    if (record.attachment) link(links, "공식 HWP 원문", record.attachment);
    for (const file of record.files || []) link(links, file.name, file.url);
    if (record.dbId && Staff.canDelete(record)) {
      const del = addText(links, "button", "삭제", "case-del");
      del.type = "button";
      del.addEventListener("click", () => deleteShared(record, del));
    }
    results.append(card);
  }
}

function submitQuestion() {
  const next = input.value.trim();
  if (next !== submitted) {
    followUpScope = /^(그\s*중|이\s*중|그럼)/.test(next) && lastMatches.length ? lastMatches : null;
  }
  submitted = next;
  renderResults();
}

form.addEventListener("submit", event => {
  event.preventDefault();
  submitQuestion();
});
type.addEventListener("change", submitQuestion);
example.addEventListener("click", () => {
  input.value = exampleQuestion;
  type.value = "";
  submitQuestion();
});

/* 직원 로그인(app.html)과 같은 세션을 사용합니다. */
const Staff = (() => {
  const local = {
    get: key => { try { return localStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { localStorage.setItem(key, value); } catch {} }
  };
  const session = {
    get: key => { try { return sessionStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { sessionStorage.setItem(key, value); } catch {} }
  };
  const json = text => { try { return JSON.parse(text || "null"); } catch { return null; } };
  let token = null;

  function server() {
    const lic = json(local.get("bj_lic")) || {};
    return { url: (lic.sbUrl || SB_URL).replace(/\/$/, ""), key: lic.sbKey || SB_KEY };
  }
  function stored() {
    const kept = local.get("bj_keep") !== "0";
    const store = kept ? local : session;
    const sess = json(store.get("bj_sess"));
    return sess && sess.rt && sess.uid ? { store, sess } : null;
  }
  function me() {
    const found = stored();
    const cached = json(local.get("bj_me"));
    if (!found || !cached || cached.uid !== found.sess.uid || !cached.me) return null;
    return cached.me;
  }
  function signedIn() {
    const user = me();
    return !!(user && user.status === "approved");
  }
  async function accessToken() {
    if (token && Date.now() < token.exp - 60000) return token.at;
    const found = stored();
    if (!found) throw new Error("login");
    const { url, key } = server();
    const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: found.sess.rt })
    });
    if (!response.ok) throw new Error("login");
    const data = await response.json();
    token = { at: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 };
    // 새 토큰을 같은 자리에 다시 저장해 직원 전용 화면의 로그인이 유지되게 합니다.
    found.store.set("bj_sess", JSON.stringify({ ...found.sess, rt: data.refresh_token || found.sess.rt }));
    return token.at;
  }
  async function call(path, options = {}, anonymous = false) {
    const { url, key } = server();
    const headers = { apikey: key, ...(options.headers || {}) };
    if (!anonymous) headers.Authorization = `Bearer ${await accessToken()}`;
    const response = await fetch(url + path, { ...options, headers, signal: AbortSignal.timeout(60000) });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch {}
    if (!response.ok) {
      const error = new Error(data?.message || data?.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function canDelete(record) {
    const user = me();
    if (!user || user.status !== "approved") return false;
    return user.role === "admin" || record.authorId === user.id;
  }
  function fileUrl(path) {
    return `${server().url}/storage/v1/object/public/${FILE_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
  }
  return { me, signedIn, call, canDelete, fileUrl };
})();

function toSharedCase(row) {
  const files = Array.isArray(row.files) ? row.files.filter(file => file && file.path && file.name) : [];
  const date = new Date(row.created_at);
  const when = Number.isNaN(date.getTime()) ? "" : ` · ${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
  return {
    dbId: row.id,
    authorId: row.author_id,
    type: "보험금 청구사례",
    title: row.title,
    reference: `공유 사례${row.author_name ? ` · ${row.author_name}` : ""}${when}`,
    summary: row.summary || "첨부파일에서 사례 내용을 확인할 수 있습니다.",
    tags: (row.keywords || "").replace(/[,，]/g, " "),
    files: files.map(file => ({ name: file.name, url: Staff.fileUrl(file.path), path: file.path }))
  };
}

function addShared(rows) {
  for (const row of rows) cases.push(toSharedCase(row));
  rebuildIndex();
  renderResults();
}

async function loadSharedCases() {
  try {
    const rows = await Staff.call("/rest/v1/claim_cases?select=*&order=created_at.desc", {}, true);
    addShared(rows || []);
    syncStatus.textContent = "";
  } catch {
    syncStatus.textContent = "공유 사례를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.";
  }
}

async function deleteShared(record, button) {
  if (!window.confirm(`"${record.title}" 사례를 삭제할까요? 첨부파일도 함께 삭제됩니다.`)) return;
  button.disabled = true;
  try {
    await Staff.call(`/rest/v1/claim_cases?id=eq.${encodeURIComponent(record.dbId)}`, { method: "DELETE" });
    const paths = record.files.map(file => file.path).filter(Boolean);
    if (paths.length) {
      await Staff.call(`/storage/v1/object/${FILE_BUCKET}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: paths })
      }).catch(() => {});
    }
    cases.splice(cases.indexOf(record), 1);
    rebuildIndex();
    renderResults();
  } catch (error) {
    button.disabled = false;
    window.alert(error.message === "login" ? "로그인이 만료되었습니다. 직원 로그인 후 다시 시도해 주세요." : "삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

const claimForm = document.querySelector("#claim-draft");
const claimLogin = document.querySelector("#claim-login");
const claimError = document.querySelector("#claim-error");
const claimSend = document.querySelector("#claim-send");
const claimFiles = document.querySelector("#claim-files");

function showClaimForm() {
  const user = Staff.signedIn() ? Staff.me() : null;
  claimForm.hidden = !user;
  claimLogin.hidden = !!user;
  if (user) document.querySelector("#claim-who").textContent = `${user.name || user.email || "직원"} 님으로 등록합니다.`;
}

document.querySelector("#claim-login-link").addEventListener("click", () => {
  try { sessionStorage.setItem("bj_return", "cases.html?category=claims#claim-submit"); } catch {}
});

function checkFiles(list) {
  if (list.length > MAX_FILES) return `첨부파일은 최대 ${MAX_FILES}개까지 올릴 수 있습니다.`;
  for (const file of list) {
    if (!/\.(pdf|txt)$/i.test(file.name)) return `${file.name}: PDF 또는 TXT 파일만 올릴 수 있습니다.`;
    if (file.size > MAX_FILE_BYTES) return `${file.name}: 파일당 20MB 이하만 올릴 수 있습니다.`;
  }
  return "";
}

claimForm.addEventListener("submit", async event => {
  event.preventDefault();
  claimError.textContent = "";
  const title = document.querySelector("#claim-title").value.trim();
  const keywords = document.querySelector("#claim-keywords").value.trim();
  const summary = document.querySelector("#claim-summary").value.trim();
  const files = [...claimFiles.files];
  if (!title || !summary) {
    document.querySelector(title ? "#claim-summary" : "#claim-title").focus();
    return;
  }
  const problem = checkFiles(files);
  if (problem) {
    claimError.textContent = problem;
    claimFiles.focus();
    return;
  }
  const user = Staff.me();
  if (!user) return showClaimForm();
  claimSend.disabled = true;
  const uploaded = [];
  try {
    for (const [i, file] of files.entries()) {
      claimSend.textContent = `파일 올리는 중 (${i + 1}/${files.length})`;
      const ext = file.name.split(".").pop().toLowerCase();
      const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      await Staff.call(`/storage/v1/object/${FILE_BUCKET}/${path}`, {
        method: "POST",
        headers: { "Content-Type": ext === "pdf" ? "application/pdf" : "text/plain; charset=utf-8", "x-upsert": "false" },
        body: file
      });
      uploaded.push({ name: file.name, path });
    }
    claimSend.textContent = "등록하는 중…";
    const rows = await Staff.call("/rest/v1/claim_cases?select=*", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ title, keywords, summary, files: uploaded })
    });
    claimForm.reset();
    addShared(rows || []);
    claimError.textContent = "";
    status.textContent = "사례가 등록되었습니다.";
    results.scrollIntoView({ block: "start", behavior: "smooth" });
  } catch (error) {
    if (uploaded.length) {
      Staff.call(`/storage/v1/object/${FILE_BUCKET}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: uploaded.map(file => file.path) })
      }).catch(() => {});
    }
    claimError.textContent = error.message === "login"
      ? "로그인이 만료되었습니다. 직원 로그인을 다시 한 뒤 등록해 주세요."
      : error.status === 401 || error.status === 403
        ? "승인된 직원 계정만 등록할 수 있습니다. 지사 관리자에게 문의하세요."
        : "등록하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    if (error.message === "login") showClaimForm();
  } finally {
    claimSend.disabled = false;
    claimSend.textContent = "등록하기";
  }
});

document.title = `약관본부 AI | ${category} 검색`;
input.value = submitted;
document.querySelector(claims ? "#case-claims" : legal ? "#case-legal" : "#case-all").setAttribute("aria-current", "page");
document.querySelector("#case-filters").hidden = claims;
document.querySelector("#claim-jump").hidden = !claims;
document.querySelector("#claim-submit").hidden = !claims;
document.querySelector("#case-submit").hidden = claims;
input.placeholder = claims ? "예: 실손, 진단비" : "예: 사망, 시효, 사실혼";
example.textContent = exampleQuestion;
rebuildIndex();
renderResults();
showClaimForm();
window.addEventListener("storage", showClaimForm);
syncStatus.textContent = "공유 사례를 불러오는 중입니다…";
loadSharedCases();
