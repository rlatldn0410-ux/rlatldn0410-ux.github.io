/* 질의 예문을 사용하는 최근접 이웃 검색. 승인된 자료의 제목·요약도 같은 색인에 포함한다. */
const CaseSearch = (() => {
  const examples = {
    "case-pdfs/2015da243347.pdf": [
      "책임 개시 후 이년이 지났을 때의 면책 예외",
      "가입한 지 2년 뒤 스스로 목숨을 끊은 경우",
      "고의로 자신을 해친 경우 재해사망특약 지급 대상인지",
      "자살 면책기간 지난 뒤 보상 가능한지",
      "극단적 선택과 보험약관의 예외 규정"
    ],
    "case-pdfs/2016da218713.pdf": [
      "청구 기한을 놓쳤을 때 보험사의 시효 항변",
      "유족이 늦게 청구한 보험금의 소멸시효",
      "보험금을 너무 늦게 신청했을 때",
      "청구할 수 있는 기간이 지나서 거절당했어요",
      "보험사의 지급 거절이 권리 남용인지"
    ],
    "https://www.kca.go.kr/odr/bj/br/osBjDecisionExamDetW.do?brdId=00000007&dataStts=Y&seq=1001872448": [
      "이혼 후에도 같이 산 부부의 교통사고 사망",
      "혼인 신고 없이 함께 살던 배우자가 사망했어요",
      "서류상 이혼한 남편이 사고로 숨졌어요",
      "사실혼 관계에서도 종피보험자 자격이 유지될까"
    ]
  };
  const compact = text => text.normalize("NFKC").toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
  const keywordForm = text => compact(text)
    .replace(/실손의료비|실손의료보험|실비보험|실비/g, "실손")
    .replace(/금융감독원/g, "금감원")
    .replace(/한국소비자원/g, "소비자원")
    .replace(/극단적선택/g, "자살");
  const stripRequest = text => text.toLowerCase()
    .replace(/찾아\s*(줘|주세요)|알려\s*(줘|주세요)|보여\s*(줘|주세요)|검색해\s*(줘|주세요)|관련(된)?|부탁해요|부탁드립니다/g, " ")
    .replace(/판례|판결문?|조정례|분쟁\s*조정|조정\s*사례|청구\s*사례|사례|자료|검색|다운로드|pdf|웹\s*바로보기/gi, " ").trim();
  function grams(text) {
    const value = compact(text);
    const features = new Set();
    for (const size of [2, 3]) {
      for (let i = 0; i + size <= value.length; i++) features.add(value.slice(i, i + size));
    }
    return features;
  }

  function index(records) {
    const frequencies = new Map();
    const rows = records.map(record => {
      const phrases = [record.title, record.tags || "", record.reference, record.summary.slice(0, 1600),
        ...(examples[record.pdf || record.source] || [])].filter(Boolean);
      const vectors = phrases.map(grams);
      const unique = new Set(vectors.flatMap(vector => [...vector]));
      for (const term of unique) frequencies.set(term, (frequencies.get(term) || 0) + 1);
      const fields = [record.title, record.reference, record.summary, ...(record.tags || "").split(/\s+/),
        ...(examples[record.pdf || record.source] || [])].filter(Boolean).map(keywordForm);
      return { record, vectors, fields };
    });
    const weight = term => 1 + Math.log((1 + records.length) / (1 + (frequencies.get(term) || 0)));
    function lengthSquared(vector) {
      let sum = 0;
      for (const term of vector) sum += weight(term) ** 2;
      return sum;
    }
    const prepared = rows.map(({ record, vectors, fields }) => ({
      record, fields, vectors: vectors.map(terms => ({ terms, norm: Math.sqrt(lengthSquared(terms)) }))
    }));
    return function retrieve(question, selectedType) {
      const court = /판례|판결/.test(question);
      const mediation = /조정례|분쟁\s*조정|조정\s*사례/.test(question);
      const kind = selectedType || (/청구\s*사례/.test(question) && !court && !mediation ? "보험금 청구사례" : court === mediation ? "" : court ? "판례" : "조정례");
      const candidates = prepared.filter(row => !kind || row.record.type === kind);
      const query = stripRequest(question);
      if (!compact(query)) return candidates.map(row => row.record);
      const docket = compact(question).match(/\d{4}[가-힣]{1,3}\d{3,}/);
      if (docket) return candidates.filter(row => compact(row.record.reference + row.record.title + row.record.summary).includes(docket[0])).map(row => row.record);
      const whole = keywordForm(query);
      const words = query.split(/[\s,·/]+/).map(keywordForm).filter(Boolean);
      const exact = candidates.map(row => {
        const contains = word => row.fields.some(field => field.includes(word));
        const fullMatch = contains(whole);
        const allWords = words.length > 1 && words.every(contains);
        const score = fullMatch ? 2 : allWords ? 1 : 0;
        return { record: row.record, score };
      }).filter(row => row.score).sort((a, b) => b.score - a.score);
      if (exact.length) return exact.map(row => row.record);
      // 짧은 키워드의 일부 글자만 겹치는 자료는 결과에서 제외한다.
      const shortKeywords = words.length <= 3 && words.every(word => word.length <= 4);
      if (shortKeywords && !/[?？]|(나요|까요|어요|했을|놓친|지난|있을)/.test(query)) return [];
      const vector = grams(query);
      const norm = Math.sqrt(lengthSquared(vector));
      if (!norm) return [];
      const ranked = candidates.map(({ record, vectors }) => {
        const scores = vectors.map(({ terms, norm: otherNorm }) => {
          let intersection = 0;
          for (const term of vector) if (terms.has(term)) intersection += weight(term) ** 2;
          return otherNorm ? intersection / (norm * otherNorm) : 0;
        });
        return { record, score: Math.max(...scores) };
      }).sort((a, b) => b.score - a.score);
      const threshold = Math.max(0.17, (ranked[0]?.score || 0) * 0.51);
      return ranked.filter(row => row.score >= threshold).map(row => row.record);
    };
  }
  return { index };
})();
