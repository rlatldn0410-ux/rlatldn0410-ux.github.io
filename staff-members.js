/* 업무툴 관리자 화면을 「직원 관리」와 「일반회원」으로 나눕니다 (app.html 전용)
   - 직원 관리: 업무툴이 원래 그리는 화면 그대로 (staff-gate.js가 간병인 회원을 빼 줌)
   - 일반회원: 간병인 청구에 가입한 회원의 이름·연락처·이메일·가입일. 직원이 잘못 가입한 경우에만 「직원으로 바꾸기」로 옮깁니다(바꾸면서 승인)
   업무툴 본체가 관리자 화면을 다시 그릴 때마다 탭을 다시 붙입니다. */
(function () {
  var css = document.createElement("style");
  css.textContent = "#admCare{display:none}.adm-care>*{display:none!important}.adm-care>#admTabs{display:flex!important}.adm-care>#admCare{display:block!important}" +
    "#admCare h3{margin-top:0}#admCare .bar{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}#admCare .bar input{flex:1 1 220px;min-height:44px}#admCare td{padding:10px 8px;white-space:nowrap}";
  document.head.appendChild(css);

  var pg, bar, box, rows = null, busy = false, care = false;
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function day(v) { var d = new Date(v); return isNaN(d) ? "" : d.getFullYear() + "." + ("0" + (d.getMonth() + 1)).slice(-2) + "." + ("0" + d.getDate()).slice(-2); }
  function $(s) { return box.querySelector(s); }
  function match(r) {
    var q = $("input").value.replace(/[\s-]/g, "").toLowerCase();
    return !q || [r.name, r.phone, r.email].join("|").replace(/[\s-]/g, "").toLowerCase().indexOf(q) >= 0;
  }
  function shown() { return (rows || []).filter(match); }
  // 검색은 줄을 숨기기만 합니다 (다시 그리면 업무툴이 직원 명단을 서버에서 또 불러옴)
  function filter() {
    var n = 0;
    box.querySelectorAll("tbody tr").forEach(function (tr, i) { var ok = match(rows[i]); tr.hidden = !ok; n += ok; });
    $("[data-none]").hidden = !rows || !rows.length || n > 0; $("[data-xls]").disabled = !n;
  }
  // 네이버·카카오·구글로 가입한 회원은 이메일 대신 자동으로 만든 아이디가 들어 있어 가입 방법으로 보여 줍니다. 업무툴 비밀번호가 없어 직원으로 바꿀 수 없습니다
  function via(r) { var m = /^(naver|kakao|google)-[0-9a-f]{32}@login\.insulawcheonan\.com$/.exec(r.email || ""); return m ? { naver: "네이버", kakao: "카카오", google: "구글" }[m[1]] + "로 가입" : ""; }
  function draw() {
    bar.children[1].textContent = "일반회원" + (rows ? " (" + rows.length + ")" : "");
    if (!rows) return;
    $("[data-list]").innerHTML = rows.length
      ? '<div style="overflow-x:auto"><table class="s-tbl"><thead><tr><th>이름</th><th>연락처</th><th>이메일</th><th>가입일</th><th></th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td><b>" + esc(r.name) + "</b></td><td>" + esc(r.phone) + "</td><td>" + esc(via(r) || r.email) + "</td><td>" + day(r.created_at) + "</td><td>" + (via(r) ? "" : '<button type="button" class="s-sm" data-staff="' + esc(r.id) + '">직원으로 바꾸기</button>') + "</td></tr>"; }).join("") + "</tbody></table></div>"
      : '<p class="s-hint">아직 가입한 일반회원이 없습니다.</p>';
    filter();
  }
  async function load() {
    if (busy) return; busy = true;
    if (!rows) $("[data-list]").innerHTML = '<p class="s-hint">불러오는 중…</p>';
    try {
      var all = [], got;
      do {
        got = await window.BJ.rest("staff?org=like." + encodeURIComponent("간병인 회원*") + "&select=id,name,phone,email,created_at&order=created_at.desc,id&limit=500&offset=" + all.length) || [];
        all = all.concat(got);
      } while (got.length === 500);
      rows = all; draw();
    } catch (e) { $("[data-list]").innerHTML = '<p class="s-hint">일반회원을 불러오지 못했습니다. ' + esc(e && e.msg) + "</p>"; }
    busy = false;
  }
  function csv() {
    var cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var t = [["이름", "연락처", "이메일", "가입일"]].concat(shown().map(function (r) { return [r.name, r.phone, via(r) || r.email, day(r.created_at)]; })).map(function (r) { return r.map(cell).join(","); }).join("\r\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + t], { type: "text/csv" })); a.download = "일반회원_" + day(Date.now()).replace(/\./g, "") + ".csv"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }
  async function toStaff(b) {
    var r = (rows || []).find(function (x) { return x.id === b.dataset.staff; }); if (!r) return;
    if (!confirm(r.name + "님(" + r.email + ")을 직원으로 바꾸고 승인할까요?\n\n승인하면 업무툴과 일반회원의 신청 서류를 볼 수 있습니다. 천안지사 직원이 맞을 때만 눌러 주세요.")) return;
    b.disabled = true; var msg = $("[data-msg]"); msg.hidden = false; msg.textContent = "바꾸는 중…";
    try {
      await window.BJ.rest("staff?id=eq." + encodeURIComponent(r.id), { method: "PATCH", body: { org: "약관본부 천안지사", status: "approved", approved_at: new Date().toISOString() }, headers: { Prefer: "return=minimal" } });
      var now = await window.BJ.rest("staff?id=eq." + encodeURIComponent(r.id) + "&select=org,status");
      if (!now || !now[0] || now[0].status !== "approved" || String(now[0].org).indexOf("간병인") === 0) throw { msg: "" };
      msg.textContent = r.name + "님을 직원으로 바꾸고 승인했습니다. 가입할 때 쓴 이메일과 비밀번호로 업무툴에 로그인하면 됩니다. 「직원 관리」의 새로고침을 누르면 명단에 나옵니다.";
      await load();
    } catch (e) { msg.textContent = "바꾸지 못했습니다. " + (e && e.msg || "다시 눌러 주세요."); b.disabled = false; }
  }
  function tab(on) {
    care = on; pg.classList.toggle("adm-care", on);
    [].forEach.call(bar.children, function (b, i) { b.classList.toggle("on", !!i === on); b.setAttribute("aria-pressed", String(!!i === on)); });
    if (on) load();
  }
  function build() {
    bar = document.createElement("div"); bar.id = "admTabs"; bar.className = "s-tabs";
    bar.innerHTML = '<button type="button">직원 관리</button><button type="button">일반회원</button>';
    bar.children[0].onclick = function () { tab(false); }; bar.children[1].onclick = function () { tab(true); };
    box = document.createElement("div"); box.id = "admCare";
    box.innerHTML = '<h3>일반회원</h3><p class="s-hint">간병인 청구에 가입한 회원입니다. 직원이 아니므로 업무툴에 들어올 수 없고, 승인하지 않아도 신청서를 쓸 수 있습니다. 직원이 여기로 잘못 가입했다면 「직원으로 바꾸기」를 눌러 주세요.</p><p class="s-hint" data-msg role="status" style="font-weight:700" hidden></p>' +
      '<div class="bar"><input type="search" placeholder="이름·연락처·이메일 검색" aria-label="일반회원 검색"><button type="button" class="s-sm" data-xls disabled>엑셀로 내보내기</button><button type="button" class="s-sm" data-re>새로고침</button></div><p class="s-hint" data-none role="status" hidden>찾는 회원이 없습니다.</p><div data-list></div>';
    $("input").oninput = filter; $("[data-xls]").onclick = csv; $("[data-re]").onclick = load;
    $("[data-list]").onclick = function (e) { var b = e.target.closest("[data-staff]"); if (b) toStaff(b); };
  }
  function attach() {
    if (!window.BJ || !window.BJ.isAdmin || !pg.children.length) return;
    if (!bar) { build(); tab(care); load(); }
    if (pg.firstElementChild !== bar) pg.prepend(bar);
    if (box.parentNode !== pg) pg.append(box);
  }
  new MutationObserver(function () {
    var el = document.querySelector(".pg[data-pg=admin]");
    if (!el || el === pg) return;
    pg = el; new MutationObserver(attach).observe(pg, { childList: true }); attach();
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
