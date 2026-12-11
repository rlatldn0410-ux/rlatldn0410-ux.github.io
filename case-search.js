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
    ],
    "https://www.scourt.go.kr/sjudge/1730890383997_195303.pdf": [
      "병원에서 할인받은 금액도 실비로 청구할 수 있나요",
      "지인 할인 받은 진료비 실손 보상",
      "감면받은 병원비는 실손에서 빠지나요",
      "실제로 낸 돈만 실비 보상되나요"
    ],
    "https://scourt.go.kr/sjudge/1735639196767_185956.pdf": [
      "백내장 수술 다초점렌즈 실비 청구",
      "안과에서 검사비를 올리고 렌즈값을 낮췄어요",
      "백내장 수술비 보험사가 돌려달라고 소송",
      "다초점 인공수정체 실손 보장"
    ],
    "https://www.scourt.go.kr/sjudge/1737004289327_141129.pdf": [
      "가입 전에 병원 간 걸 안 알렸어요",
      "고지의무 위반인데 병과 관계없으면 보험금 받나요",
      "알릴의무 위반으로 계약이 해지됐어요",
      "진료의뢰서를 안 알리고 가입했는데 백혈병 진단"
    ],
    "대법원 2016다230164·2016다230171 · 2016. 9. 9. 선고 (심리불속행 기각)": [
      "요양병원 입원비 암보험에서 나오나요",
      "항암치료 받으면서 요양병원 입원",
      "암 직접치료 목적 입원이 뭔가요",
      "요양병원 암입원비 거절당했어요"
    ],
    "https://www.scourt.go.kr/sjudge/1755741127652_105207.pdf": [
      "배달 오토바이 타다 사고가 났어요",
      "직업이 바뀐 걸 보험사에 안 알렸어요",
      "오토바이 운전 시작하면 알려야 하나요",
      "계약 후 알릴 의무 위반으로 해지"
    ],
    "https://www.scourt.go.kr/sjudge/1742432849382_100729.pdf": [
      "갑상선암인데 림프절로 전이됐어요",
      "갑상선암 진단비를 소액만 줬어요",
      "전이암이면 일반암 진단비 받을 수 있나요",
      "원발부위 기준 조항 설명을 못 들었어요"
    ],
    "https://www.fss.or.kr/fss/cmmn/file/fileDown.do?menuNo=200218&atchFileId=8ee621ce57400b0e0c3b80d1180a9b45&fileSn=2&bbsId=": [
      "도수치료 실비 거절당했어요",
      "도수치료를 계속 받으면 실손이 안 되나요",
      "도수치료 몇 번까지 보상되나요",
      "물리치료 반복했는데 보험금 거절"
    ],
    "https://news.bizwatch.co.kr/article/finance/2018/11/05/0023": [
      "암 수술 후 요양병원 입원비 거절",
      "요양병원 암입원비 금감원 분쟁조정",
      "후유증 때문에 요양병원에 입원했어요"
    ],
    "https://www.fss.or.kr/fss/cmmn/file/fileDown.do?menuNo=200218&atchFileId=e325d19fe80e46f6bb8dc451cc7c448a&fileSn=2&bbsId=#case1": [
      "유병자보험 가입 전에 혈액검사 권유받았어요",
      "간편보험 추가검사 고지 안 했다고 해지",
      "추적관찰 검사도 알려야 하나요",
      "두 달 뒤 다시 검사하자는 말을 안 알렸어요"
    ],
    "https://www.fss.or.kr/fss/cmmn/file/fileDown.do?menuNo=200218&atchFileId=e325d19fe80e46f6bb8dc451cc7c448a&fileSn=2&bbsId=#case2": [
      "임상시험 때문에 입원한 것도 알려야 하나요",
      "간편보험 입원 이력 안 알렸다고 해지",
      "신약 임상시험 참여 입원 고지의무",
      "유병자보험 질병으로 인한 입원 뜻"
    ]
  };
  const compact = text => text.normalize("NFKC").toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
  const keywordForm = text => compact(text)
    .replace(/실손의료비|실손의료보험|실비보험|실비/g, "실손")
    .replace(/금융감독원/g, "금감원")
    .replace(/한국소비자원/g, "소비자원")
    .replace(/극단적선택/g, "자살")
    .replace(/유병자보험|간편보험|간편고지/g, "간편심사")
    .replace(/계약전알릴의무|알릴의무|알릴의무위반/g, "고지의무")
    .replace(/이륜차|바이크|스쿠터/g, "오토바이")
    .replace(/갑상샘/g, "갑상선")
    .replace(/인공수정체|다초점/g, "다초점렌즈")
    .replace(/암입원비|암입원보험금/g, "암입원")
    .replace(/분조위/g, "분쟁조정");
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
      const filenames = (record.files || []).map(file => file.name);
      const phrases = [record.title, record.tags || "", record.reference, record.summary.slice(0, 1600), ...filenames,
        ...(examples[record.pdf || record.source || record.reference] || [])].filter(Boolean);
      const vectors = phrases.map(grams);
      const unique = new Set(vectors.flatMap(vector => [...vector]));
      for (const term of unique) frequencies.set(term, (frequencies.get(term) || 0) + 1);
      const fields = [record.title, record.reference, record.summary, ...filenames, ...(record.tags || "").split(/\s+/),
        ...(examples[record.pdf || record.source || record.reference] || [])].filter(Boolean).map(keywordForm);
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
