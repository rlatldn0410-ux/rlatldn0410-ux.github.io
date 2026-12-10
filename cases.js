"use strict";

const cases = [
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
  }
];

const repository = "rlatldn0410-ux/rlatldn0410-ux.github.io";
const issuePage = `https://github.com/${repository}/issues`;
const publishedLabel = "사례 공개";
const params = new URLSearchParams(location.search);
const initialQuestion = params.get("q")?.trim().slice(0, 300) || "";
const scope = params.get("category");
const claims = scope === "claims";
const legal = scope === "legal";
const category = claims ? "보험금 청구사례" : legal ? "판례·조정례" : "전체 자료";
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

function rebuildIndex() {
  retrieve = CaseSearch.index((!claims && !legal) ? cases : cases.filter(record => (record.type === "보험금 청구사례") === claims));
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
  lastMatches = matches;
  responsePanel.hidden = !submitted;
  answer.replaceChildren();
  if (submitted && matches.length) {
    addText(answer, "p", matches.length > 1 ? "질문과 가까운 자료는 다음과 같습니다." : "다음 자료에서 질문과 관련된 쟁점을 다룹니다.");
    for (const [i, record] of matches.slice(0, 3).entries()) {
      const p = addText(answer, "p", "", "answer-source");
      const source = addText(p, "a", record.title);
      source.href = "#result-" + i;
      addText(p, "span", " · " + record.reference);
      addText(answer, "p", record.summary.slice(0, 600), "answer-detail");
    }
  } else if (submitted) {
    addText(answer, "p", "현재 자료에서 이 질문에 답할 근거를 찾지 못했습니다. 사건번호나 보험금 종류, 쟁점으로 다시 물어보세요.");
  }
  results.replaceChildren();
  status.textContent = matches.length ? `자료 ${matches.length}건` : "일치하는 자료가 없습니다. 보험금 유형이나 사건번호로 다시 검색해 보세요.";
  for (const [index, record] of matches.entries()) {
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
    link(links, record.community ? "게시글·출처·첨부 보기" : "공식 출처", record.source);
    if (record.attachment) link(links, "공식 HWP 원문", record.attachment);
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

function toCommunityCase(issue) {
  const title = /^\[(보험금 청구사례|판례|조정례)\]\s*(.+)$/u.exec(issue.title);
  if (issue.pull_request || !title || typeof issue.body !== "string" || !Number.isSafeInteger(issue.number)) return null;
  const summary = issue.body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^## 출처 및 첨부\s*$/m, "\n")
    .replace(/^(?:## 사례 내용|보험금 유형과 주요 쟁점, 처리 결과를 자유롭게 작성해 주세요\.|공개 원문 주소를 붙여넣거나, 공개 가능한 파일을 편집기에 끌어다 놓으세요\.)$/gm, "")
    .trim();
  if (!summary) return null;
  return {
    type: title[1],
    title: title[2].trim(),
    reference: `등록 자료 #${issue.number}`,
    summary,
    source: `${issuePage}/${issue.number}`,
    community: true
  };
}

async function loadCommunityCases() {
  try {
    let url = `https://api.github.com/repos/${repository}/issues?state=all&per_page=100&labels=${encodeURIComponent(publishedLabel)}`;
    const loaded = [];
    while (url) {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);
      for (const issue of await response.json()) {
        const record = toCommunityCase(issue);
        if (record) loaded.push(record);
      }
      url = response.headers.get("Link")?.match(/<(https:\/\/api\.github\.com\/[^>]+)>; rel="next"/)?.[1];
    }
    cases.push(...loaded);
    rebuildIndex();
    syncStatus.textContent = "";
    renderResults();
  } catch {
    syncStatus.textContent = "등록 글을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.";
  }
}

document.title = `약관본부 AI | ${category} 검색`;
input.value = submitted;
document.querySelector(claims ? "#case-claims" : legal ? "#case-legal" : "#case-all").setAttribute("aria-current", "page");
document.querySelector("#case-filters").hidden = claims;
input.placeholder = claims ? "예: 실손, 진단비" : "예: 사망, 시효, 사실혼";
example.textContent = exampleQuestion;
const submissionLinks = document.querySelector("#case-submit-links");
const templates = claims ? [["보험금 청구사례", "claim"]] : [["판례", "decision"], ["조정례", "mediation"]];
if (!claims && !legal) templates.push(["보험금 청구사례", "claim"]);
for (const [label, template] of templates) {
  link(submissionLinks, `${label} 작성·첨부`, `${issuePage}/new?template=${template}.md`);
}
rebuildIndex();
renderResults();
syncStatus.textContent = "등록 글을 불러오는 중입니다…";
loadCommunityCases();
