/* 업무툴 관리자 화면을 「직원 관리」와 「간병인 회원」으로 나눕니다 (app.html 전용)
   - 직원 관리: 업무툴이 원래 그리는 화면 그대로 (staff-gate.js가 간병인 회원을 빼 줌)
   - 간병인 회원: 간병인 청구에 가입한 회원의 이름·연락처·이메일·가입일. 직원 승인 버튼은 일부러 두지 않습니다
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
  function draw() {
    bar.children[1].textContent = "간병인 회원" + (rows ? " (" + rows.length + ")" : "");
    if (!rows) return;
    $("[data-list]").innerHTML = rows.length
      ? '<div style="overflow-x:auto"><table class="s-tbl"><thead><tr><th>이름</th><th>연락처</th><th>이메일</th><th>가입일</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td><b>" + esc(r.name) + "</b></td><td>" + esc(r.phone) + "</td><td>" + esc(r.email) + "</td><td>" + day(r.created_at) + "</td></tr>"; }).join("") + "</tbody></table></div>"
      : '<p class="s-hint">아직 가입한 간병인이 없습니다.</p>';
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
    } catch (e) { $("[data-list]").innerHTML = '<p class="s-hint">간병인 회원을 불러오지 못했습니다. ' + esc(e && e.msg) + "</p>"; }
    busy = false;
  }
  function csv() {
    var cell = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var t = [["이름", "연락처", "이메일", "가입일"]].concat(shown().map(function (r) { return [r.name, r.phone, r.email, day(r.created_at)]; })).map(function (r) { return r.map(cell).join(","); }).join("\r\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + t], { type: "text/csv" })); a.download = "간병인회원_" + day(Date.now()).replace(/\./g, "") + ".csv"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }
  function tab(on) {
    care = on; pg.classList.toggle("adm-care", on);
    [].forEach.call(bar.children, function (b, i) { b.classList.toggle("on", !!i === on); b.setAttribute("aria-pressed", String(!!i === on)); });
    if (on) load();
  }
  function build() {
    bar = document.createElement("div"); bar.id = "admTabs"; bar.className = "s-tabs";
    bar.innerHTML = '<button type="button">직원 관리</button><button type="button">간병인 회원</button>';
    bar.children[0].onclick = function () { tab(false); }; bar.children[1].onclick = function () { tab(true); };
    box = document.createElement("div"); box.id = "admCare";
    box.innerHTML = '<h3>간병인 회원</h3><p class="s-hint">간병인 청구에 가입한 회원입니다. 직원이 아니므로 업무툴에 들어올 수 없고, 승인하지 않아도 신청서를 쓸 수 있습니다.</p>' +
      '<div class="bar"><input type="search" placeholder="이름·연락처·이메일 검색" aria-label="간병인 회원 검색"><button type="button" class="s-sm" data-xls disabled>엑셀로 내보내기</button><button type="button" class="s-sm" data-re>새로고침</button></div><p class="s-hint" data-none role="status" hidden>찾는 회원이 없습니다.</p><div data-list></div>';
    $("input").oninput = filter; $("[data-xls]").onclick = csv; $("[data-re]").onclick = load;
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
