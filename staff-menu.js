/* 업무툴 카테고리 정리 (app.html 전용)
   - 숨김: 청구 도우미 · 안내 문구함 · 업무 도구
   - 추가: 보상관리(보험금 청구 / 청구내역) · 영업자료실 · 약관 비교(/yakgwan/) · 간병인 청구자(care.html)
   - 배치: 메뉴는 6칸씩 두 줄(휴대폰은 3칸씩), 홈 카드는 같은 순서로 두 묶음. 순서는 아래 ORDER에서 바꿉니다
   업무툴 본체(app.js)는 건드리지 않고, 화면이 그려진 뒤 메뉴만 바꿉니다. */
(function () {
  var HIDE = ["claim", "msg", "tools"];
  // 앞줄은 상담·제안, 뒷줄은 청구·보상. 고지의무·판례·청구사례 카드는 본체가 「청구 도우미」 카드가 있는 묶음에 넣으므로 뒷줄에 둡니다
  var ORDER = [["상담 · 제안", ["[data-go=crm]", "[data-go=remodel]", "[data-go=calc]", "[data-link=yakgwan]", "[data-ext=sales]"]],
    ["청구 · 보상", ["[data-ext=hira]", "[data-ext=bosang]", "[data-link=care]", "[data-ext=claims]", "[data-ext=law]"]]];
  // 순서가 다를 때만 옮깁니다 (옮기면 다시 불리므로 같으면 멈춥니다)
  function line(box, list) {
    var want = list.filter(Boolean), now = [].filter.call(box.children, function (e) { return want.indexOf(e) >= 0; });
    if (now.length !== want.length || now.some(function (e, i) { return e !== want[i]; })) want.forEach(function (e) { box.append(e); });
  }
  function openYakgwan() { location.href = "yakgwan/"; }
  try { if (HIDE.indexOf(sessionStorage.getItem("bj_page")) >= 0) sessionStorage.setItem("bj_page", "home"); } catch (e) {}

  var css = document.createElement("style");
  css.textContent =
    HIDE.map(function (id) { return ".snav [data-go=" + id + "],.s-card[data-go=" + id + "]"; }).join(",") + ",#ceMsg{display:none!important}" +
    "body>#staff-sales{display:none!important}" +
    "#staff-sales.in-pg{width:auto;margin:0}#staff-sales.in-pg #sales-toggle{display:none}#staff-sales.in-pg #sales-content{margin:0}" +
    ".bs-grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));margin:4px 0 14px}" +
    ".bs-grid a.s-card{text-decoration:none;color:inherit;padding:22px 22px}.bs-grid a.s-card b{font-size:19px}" +
    ".bs-grid a.s-card.main{border-color:#1f3a63;box-shadow:inset 0 -3px #c9a24b}" +
    ".s-card[data-ext]{cursor:pointer}" +
    "nav.snav .wrap{display:grid;grid-template-columns:repeat(6,1fr);gap:4px 6px;overflow:visible}" +
    "nav.snav .wrap>button{padding:4px 6px;min-width:0;white-space:normal;line-height:1.25;word-break:keep-all}" +
    ".pg[data-pg=home] .s-grid{grid-template-columns:repeat(5,1fr)}.pg[data-pg=home] .s-grid .s-card{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start}.pg[data-pg=home] .s-grp.none,.pg[data-pg=home] .s-grid.none{display:none}" +
    "@media(max-width:1000px){.pg[data-pg=home] .s-grid{grid-template-columns:repeat(3,1fr)}}" +
    "@media(max-width:820px){nav.snav .wrap{grid-template-columns:repeat(4,1fr)}}" +
    "@media(max-width:600px){nav.snav{position:static}nav.snav .wrap{grid-template-columns:repeat(3,1fr);padding-left:12px;padding-right:12px}nav.snav .wrap>button{min-height:42px;font-size:14px;padding:4px 2px}.pg[data-pg=home] .s-grid{grid-template-columns:repeat(2,1fr);gap:10px}.pg[data-pg=home] .s-card{padding:14px}}";
  document.head.appendChild(css);

  function claimCounts(el) {
    if (!el || !window.indexedDB) return;
    var rq;
    try { rq = indexedDB.open("bosang"); } catch (e) { return; }
    rq.onupgradeneeded = function () { rq.transaction.abort(); }; // 아직 청구가 없으면 저장소를 새로 만들지 않음
    rq.onerror = function () { el.textContent = "아직 접수한 청구가 없습니다"; };
    rq.onsuccess = function () {
      var db = rq.result;
      try {
        if (!db.objectStoreNames.contains("claims")) { db.close(); el.textContent = "아직 접수한 청구가 없습니다"; return; }
        var all = db.transaction("claims").objectStore("claims").getAll();
        all.onsuccess = function () {
          var a = all.result || [], by = {};
          a.forEach(function (c) { by[c.status] = (by[c.status] || 0) + 1; });
          el.textContent = a.length ? "총 " + a.length + "건 · " + Object.keys(by).map(function (k) { return k + " " + by[k]; }).join(" · ") : "아직 접수한 청구가 없습니다";
          db.close();
        };
      } catch (e) { db.close(); }
    };
  }

  function setup() {
    var main = document.querySelector("main"), nav = document.querySelector(".snav .wrap"), header = document.querySelector("header.top");
    if (!main || !nav || !header || nav.querySelector("[data-ext=bosang]")) return;
    var h1 = header.querySelector("h1"), hp = header.querySelector("p"), steps = header.querySelector(".steps");

    function page(id) { var d = document.createElement("div"); d.className = "pg"; d.dataset.pg = id; d.hidden = true; main.append(d); return d; }
    function navBtn(id, label) { var b = document.createElement("button"); b.type = "button"; b.dataset.ext = id; b.textContent = label; return b; }

    // ── 보상관리
    var pB = page("bosang");
    pB.innerHTML =
      '<div class="bs-grid">' +
      '<a class="s-card main" href="bosang/#claim"><div class="ic">✍️</div><b>보험금 청구</b><span>보험사 선택 → 고객정보 입력 → 보험사 공식 청구서 자동 작성·접수</span></a>' +
      '<a class="s-card" href="bosang/#claims"><div class="ic">🗂️</div><b>청구내역</b><span data-cnt>접수한 청구를 상태별로 확인·관리</span></a>' +
      '</div><p class="s-hint">청구서류를 접수하면 청구내역에 자동으로 저장됩니다. 고객 개인정보는 이 PC에만 저장되고 서버로 올라가지 않습니다.</p>';
    var bB = navBtn("bosang", "보상관리");

    // ── 영업자료실 (기존 영업자료실을 이 카테고리 안으로 옮김)
    var pS = page("sales");
    var room = document.getElementById("staff-sales");
    if (room) { room.classList.add("in-pg"); pS.append(room); }
    var bS = navBtn("sales", "영업자료실");

    // 메뉴 위치: 보험 계산기 다음에 보상관리, 관리자 앞에 영업자료실
    var calc = nav.querySelector("[data-go=calc]");
    if (calc) calc.after(bB); else nav.append(bB);
    // ── 약관 비교 (보상관리처럼 별도 화면으로 이동)
    var bY = document.createElement("button"); bY.type = "button"; bY.dataset.link = "yakgwan"; bY.textContent = "약관 비교";
    bY.addEventListener("click", openYakgwan);
    bB.after(bY);
    // ── 간병인 청구자 (간병인이 보낸 신청 파일을 열어 서류를 만드는 화면)
    var who = null; try { who = JSON.parse(localStorage.getItem("bj_me") || "null").me; } catch (e) {}
    var isStaff = !!(who && who.status === "approved");
    function openCare() { location.href = "care.html?staff"; }
    if (isStaff) {
      var bC = document.createElement("button"); bC.type = "button"; bC.dataset.link = "care"; bC.textContent = "간병인 청구자";
      bC.addEventListener("click", openCare);
      bY.after(bC);
    }
    var admin = nav.querySelector("[data-go=admin]");
    if (admin) admin.before(bS); else nav.append(bS);

    function menu() {
      var pick = function (q) { return nav.querySelector(q); };
      line(nav, [pick("[data-go=home]")].concat(ORDER[0][1].map(pick), ORDER[1][1].map(pick), pick("[data-go=admin]")));
    }
    new MutationObserver(menu).observe(nav, { childList: true }); menu();

    function show(btn, pg, title, sub) {
      [].forEach.call(main.children, function (el) { el.hidden = el !== pg; });
      nav.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b === btn); });
      if (h1) h1.textContent = title; if (hp) hp.textContent = sub; if (steps) steps.hidden = true;
      try { sessionStorage.setItem("bj_page_ext", btn.dataset.ext); } catch (e) {}
        window.scrollTo(0, 0);
    }
    function showBosang() { show(bB, pB, "보상관리", "보험사 공식 청구서 자동 작성부터 청구내역 관리까지 한곳에서 합니다."); claimCounts(pB.querySelector("[data-cnt]")); }
    function showSales() {
      show(bS, pS, "영업자료실", "상담 상황별 첫 한마디·전문가 화법·확인 질문을 찾아 바로 활용하세요.");
      var c = document.getElementById("sales-content"), t = document.getElementById("sales-toggle");
      if (c && c.hidden && t) t.click();
    }
    bB.addEventListener("click", showBosang);
    bS.addEventListener("click", showSales);
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-go],[data-ext]");
      if (!t) return;
      if (t.dataset.ext !== "bosang") { pB.hidden = true; bB.classList.remove("on"); }
      if (t.dataset.ext !== "sales") { pS.hidden = true; bS.classList.remove("on"); }
      if (t.dataset.ext !== "bosang" && t.dataset.ext !== "sales") { try { sessionStorage.removeItem("bj_page_ext"); } catch (er) {} }
    }, true);

    // 홈 화면 카드도 같은 구성으로
    function homeCards() {
      var grids = [].slice.call(document.querySelectorAll(".pg[data-pg=home] .s-grid"));
      if (!grids.length) return;
      var gClaim = grids.find(function (g) { return g.querySelector("[data-go=claim]"); }) || grids[grids.length - 1];
      var gTools = grids.find(function (g) { return g.querySelector("[data-go=tools]"); }) || gClaim;
      if (!document.querySelector(".pg[data-pg=home] .s-card[data-ext=bosang]")) {
        var c1 = document.createElement("button"); c1.type = "button"; c1.className = "s-card"; c1.dataset.ext = "bosang";
        c1.innerHTML = '<div class="ic">✍️</div><b>보상관리</b><span>보험금 청구(공식 청구서 자동 작성)와 청구내역 관리</span>';
        c1.addEventListener("click", showBosang); gClaim.prepend(c1);
      }
      if (!document.querySelector(".pg[data-pg=home] .s-card[data-ext=sales]")) {
        var c2 = document.createElement("button"); c2.type = "button"; c2.className = "s-card"; c2.dataset.ext = "sales";
        c2.innerHTML = '<div class="ic">📚</div><b>영업자료실</b><span>상담 상황별 화법·확인 질문·다음 단계 제안</span>';
        c2.addEventListener("click", showSales); gTools.append(c2);
      }
      if (!document.querySelector(".pg[data-pg=home] .s-card[data-link=yakgwan]")) {
        var c3 = document.createElement("button"); c3.type = "button"; c3.className = "s-card"; c3.dataset.link = "yakgwan";
        c3.innerHTML = '<div class="ic">📑</div><b>약관 비교</b><span>약관 PDF 두 개를 올리면 바뀐 조항과 문구를 찾아 표시</span>';
        c3.addEventListener("click", openYakgwan); gTools.append(c3);
      }
      if (isStaff && !document.querySelector(".pg[data-pg=home] .s-card[data-link=care]")) {
        var c4 = document.createElement("button"); c4.type = "button"; c4.className = "s-card"; c4.dataset.link = "care";
        c4.innerHTML = '<div class="ic">🏥</div><b>간병인 청구자</b><span>일반회원이 보낸 신청 파일을 PDF나 한글파일 서류로 만들기</span>';
        c4.addEventListener("click", openCare); gClaim.append(c4);
      }
      // 카드를 메뉴와 같은 순서로 두 묶음에 모으고, 빈 묶음은 숨깁니다
      var home = document.querySelector(".pg[data-pg=home]"), g1 = grids.find(function (g) { return g !== gClaim; });
      if (!g1) return;
      [g1, gClaim].forEach(function (g, i) {
        line(g, ORDER[i][1].map(function (q) { return home.querySelector(".s-card" + q); }));
        var t = g.previousElementSibling; if (t && t.className.indexOf("s-grp") === 0 && t.textContent !== ORDER[i][0]) t.textContent = ORDER[i][0];
      });
      grids.forEach(function (g) {
        var none = g !== g1 && g !== gClaim, t = g.previousElementSibling;
        g.classList.toggle("none", none); if (t && t.classList.contains("s-grp")) t.classList.toggle("none", none);
      });
    }
    var home = document.querySelector(".pg[data-pg=home]");
    if (home) { new MutationObserver(homeCards).observe(home, { childList: true, subtree: true }); homeCards(); }

    // 숨긴 화면이 열려 있으면 홈으로, 직전에 보던 보상관리·영업자료실은 다시 열기
    var cur = (document.querySelector(".snav .wrap button.on") || {}).dataset || {};
    var last = ""; try { last = sessionStorage.getItem("bj_page_ext") || ""; } catch (e) {}
    if (location.hash === "#sales-library" || last === "sales") showSales();
    else if (last === "bosang") showBosang();
    else if (HIDE.indexOf(cur.go) >= 0) { var hb = nav.querySelector("[data-go=home]"); if (hb) hb.click(); }
  }

  new MutationObserver(setup).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", setup);
  setup();
})();
