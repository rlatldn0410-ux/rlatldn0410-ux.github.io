/* 업무툴은 직원만 (app.html 전용, 다른 스크립트보다 먼저 실행)
   간병인 청구에 가입한 회원(가입 정보 kind: "care")도 같은 서버에 계정이 있습니다.
   1) 간병인 계정은 관리자가 실수로 승인해도 업무툴에 로그인할 수 없습니다.
   2) 관리자 화면의 직원·승인 대기 목록에 간병인 회원이 나오지 않습니다. (care.js가 가입 때 적는 소속으로 가려냄) */
(function () {
  var real = window.fetch, MSG = "간병인 회원은 업무툴을 이용할 수 없습니다. 홈페이지의 간병인 청구를 이용해 주세요.";
  var STAFF_ONLY = "or=" + encodeURIComponent('(org.is.null,org.not.like."간병인 회원*")');
  function forget() {
    ["bj_sess", "bj_me"].forEach(function (k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {} });
  }
  function notice() {
    if (document.getElementById("careOnly") || !document.body) return;
    var d = document.createElement("div"); d.id = "careOnly"; d.setAttribute("role", "alert");
    d.style.cssText = "position:fixed;left:16px;right:16px;top:16px;z-index:99999;max-width:520px;margin:auto;padding:18px 20px;border-radius:12px;background:#fff;color:#1c355e;border:1px solid #d9d2c3;box-shadow:0 8px 30px rgba(0,0,0,.25);font:16px/1.6 Pretendard,'Malgun Gothic',sans-serif";
    d.textContent = MSG + " ";
    var a = document.createElement("a"); a.href = "care"; a.textContent = "간병인 청구로 가기"; a.style.cssText = "color:#1c355e;font-weight:700"; d.append(a); document.body.append(d);
  }
  // 관리자가 직원 명단을 보거나 승인·차단하면 담당자 휴대폰을 간병인 신청함에 자동으로 맞춥니다 (care-api.js의 CareBox)
  var last = 0, timer;
  function syncTel(init, now) {
    if (!now && Date.now() - last < 300000) return;
    var h = (init && init.headers) || {}, t = String(h.Authorization || h.authorization || "").replace(/^Bearer /, "");
    if (!t || typeof CareBox === "undefined") return;
    last = Date.now(); clearTimeout(timer); timer = setTimeout(function () { CareBox.sync(t); }, 1500);
  }
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || String(input), get = !init || !init.method || init.method === "GET";
    if (get && typeof input === "string" && /\/rest\/v1\/staff\?select=/.test(url)) return real.call(window, url + "&" + STAFF_ONLY, init).then(function (r) { if (r.ok) syncTel(init); return r.status === 400 ? real.call(window, url, init) : r; });
    var p = real.call(window, input, init);
    if (init && init.method === "PATCH" && /\/rest\/v1\/staff\?/.test(url)) p.then(function (r) { if (r.ok) syncTel(init, true); }, function () {});
    if (!/\/auth\/v1\/(token|signup)/.test(url)) return p;
    return p.then(function (r) {
      if (!r.ok) return r;
      return r.clone().json().then(function (j) {
        var m = j && j.user && j.user.user_metadata;
        if (!m || m.kind !== "care") return r;
        forget(); notice();
        return new Response(JSON.stringify({ code: 403, error_code: "care_member", msg: MSG }), { status: 403, headers: { "Content-Type": "application/json" } });
      }, function () { return r; });
    });
  };
})();
