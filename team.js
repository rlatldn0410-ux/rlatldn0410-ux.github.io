/* 지사원 소개 — 이 목록만 채우면 '소개' 페이지에 프로필 카드가 나타납니다.
   목록이 비어 있으면 지사원 소개 칸은 보이지 않습니다.

   한 명당 아래 형식으로 추가하세요. 사진은 team 폴더에 넣고 파일 이름을 적습니다(정사각형, 600×600 권장).
   {
     name: "홍길동",
     role: "보험 전문가",                       // 직책
     photo: "team/hong.jpg",                   // 없으면 "" (이름 첫 글자로 표시)
     areas: ["보장분석", "보험금 청구"],        // 잘하는 분야 1~3개
     intro: "약관 문장으로 보장을 설명해 드립니다.", // 한두 문장
     phone: "010-0000-0000",                   // 고객에게 공개할 번호
     kakao: ""                                 // 카카오톡 오픈채팅 주소(선택)
   },
*/
window.BRANCH_TEAM = [
];

(function () {
  var team = window.BRANCH_TEAM || [];
  var box = document.querySelector("[data-team]");
  if (!box || !team.length) return;
  var list = box.querySelector("[data-team-list]");

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  team.forEach(function (m) {
    if (!m || !m.name) return;
    var digits = String(m.phone || "").replace(/\D/g, "");
    var card = el("article", "member");

    var pic = el("div", "member-photo");
    if (m.photo) {
      var img = el("img");
      img.src = m.photo;
      img.alt = m.name + " 프로필 사진";
      img.loading = "lazy";
      img.width = 600; img.height = 600;
      pic.append(img);
    } else {
      pic.textContent = m.name.slice(0, 1);
      pic.setAttribute("aria-hidden", "true");
    }
    card.append(pic);

    var body = el("div", "member-body");
    body.append(el("h3", "", m.name));
    if (m.role) body.append(el("p", "member-role", m.role));
    if (m.areas && m.areas.length) {
      var tags = el("ul", "member-areas");
      m.areas.slice(0, 3).forEach(function (a) { tags.append(el("li", "", a)); });
      body.append(tags);
    }
    if (m.intro) body.append(el("p", "member-intro", m.intro));

    var actions = el("div", "member-actions-row");
    if (digits.length >= 9) {
      var ask = el("a", "cta", "이 전문가에게 상담 신청");
      ask.href = "contact.html?n=" + encodeURIComponent(m.name) + "&t=" + digits + "#customer";
      actions.append(ask);
      var call = el("a", "member-call", "전화");
      call.href = "tel:" + digits;
      call.setAttribute("aria-label", m.name + " 전문가에게 전화");
      actions.append(call);
    }
    if (/^https:\/\/open\.kakao\.com\//.test(m.kakao || "")) {
      var kakao = el("a", "member-call", "카카오톡");
      kakao.href = m.kakao; kakao.target = "_blank"; kakao.rel = "noopener";
      actions.append(kakao);
    }
    body.append(actions);
    card.append(body);
    list.append(card);
  });

  if (list.children.length) box.hidden = false;
})();
