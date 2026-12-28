// 자료 목록. 구글 시트 「자료실」에서 읽고, 시트를 읽지 못하면 아래 목록을 씁니다
// 받는 주소가 dm-글코드.pdf 이면 「그 인스타 글에 댓글 남기고 DM으로 받기」, dm.pdf 이면 「곧 공개」로 보입니다 (실제 파일이 아니라 표시입니다)
const SHEET = 'https://script.google.com/macros/s/AKfycbwi90uY5Cc9AT1FPgGDyZ5RwnizNHu544Da8-HuYm_F1u8KLYofKSqpNvP3p4utsBn6/exec';
const HOME = 'https://insulawcheonan.com/simba/';
const INSTA = 'https://www.instagram.com/insu.law.simba/'; // 아이디를 바꾸면 여기도 바꿉니다
const BASIC = [
  ['계약·수수료', '설계사가 모르면 손해 보는 12가지', '계약서, 환수, 2027년에 바뀌는 수수료까지', 'dm-DhfQaksANX6.pdf'],
  ['상담 대본', '상담 말투 바꾸기 카드', '“무조건 이게 좋아요” 대신 할 말 10가지', 'dm.pdf'],
  ['상담 대본', '“생각해 볼게요” 상담 대본', '재촉하지 않고 이유를 묻는 법', 'dm.pdf'],
  ['상담 대본', '청약 전 질문 상담 대본', '“건강하시죠?”라고 묻지 않는 이유', 'dm.pdf'],
  ['고객 안내 서식', '기존 계약과 새 계약 비교표', '“갈아타는 게 나을까요?”에 답하기 전에', 'dm.pdf'],
  ['고객 안내 서식', '실손보험 청구 서류 한 장 정리', '병원과 약국을 나서기 전에 챙길 서류', 'silson.pdf'],
  ['고객 안내 서식', '보험금 청구 기한 기록표', '진단일과 사고일을 적어 3년을 챙기는 표', 'gihan.pdf'],
  ['고객 안내 서식', '청약철회 날짜 계산표', '언제까지 철회할 수 있는지 적어 보는 표', 'cheolhoe.pdf']
].map(x => ready({ group: x[0], name: x[1], note: x[2], url: HOME + x[3] }));

// step 0 바로 받기, 1 댓글 남기고 DM으로 받기, 2 곧 공개
function ready(x) {
  const m = x.url.match(/\/simba\/dm(?:-([-\w]+))?\.pdf$/);
  return !m ? { ...x, step: 0 } : m[1] ? { ...x, step: 1, url: 'https://www.instagram.com/p/' + m[1] + '/' } : { ...x, step: 2, url: '' };
}

// 분류별로 묶고, 바로 받을 수 있는 자료가 먼저 보이게 합니다: [['상담 대본', [자료, 자료]], ...]
function byGroup(list) {
  const map = new Map();
  [...list].sort((a, b) => a.step - b.step).forEach(x => map.has(x.group) ? map.get(x.group).push(x) : map.set(x.group, [x]));
  return [...map];
}

function loadShelf(show) {
  show(BASIC);
  fetch(SHEET).then(r => r.json()).then(list => {
    const ok = Array.isArray(list) ? list.filter(x => x && x.name && /^https:\/\/(insulawcheonan\.com\/simba\/|drive\.google\.com\/uc\?)/.test(x.url))
      .map(x => ready({ group: /[가-힣A-Za-z]/.test(x.icon) ? x.icon.trim() : '그 밖의 자료', name: x.name, note: x.note || '', url: x.url })) : []; // icon에 「분류」가 들어 있습니다
    if (ok.length) show(ok);
  }).catch(() => {});
}
