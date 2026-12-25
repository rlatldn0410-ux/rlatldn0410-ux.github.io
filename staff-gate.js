/* 화면에서는 이 회원을 「일반회원」이라고 부릅니다. 서버에 적힌 소속 「간병인 회원 …」은 가려내는 기준이라 바꾸지 마세요.
   업무툴은 직원만 (app.html 전용, 다른 스크립트보다 먼저 실행)
   간병인 청구에 가입한 회원(가입 정보 kind: "care")도 같은 서버에 계정이 있습니다.
   1) 간병인 계정은 관리자가 실수로 승인해도 업무툴에 로그인할 수 없습니다.
      단, 관리자가 「직원으로 바꾸기」를 눌렀거나(staff-members.js) 본인이 직원 가입란에서 다시 신청해 소속이 직원으로 바뀐 계정은 통과합니다. 이때도 관리자 승인이 있어야 업무툴이 열립니다.
   2) 관리자 화면의 직원·승인 대기 목록에 간병인 회원이 나오지 않습니다. (care.js가 가입 때 적는 소속으로 가려냄) */
(function () {
  var real = window.fetch, MSG = "일반회원은 업무툴을 이용할 수 없습니다. 홈페이지의 간병인 청구를 이용해 주세요. 직원이면 「직원 가입」에서 같은 이메일과 비밀번호로 신청해 주세요.";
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
  function care(j) { var m = j && j.user && j.user.user_metadata; return !!m && m.kind === "care"; }
  function reply(status, o) { return new Response(JSON.stringify(o), { status: status, headers: { "Content-Type": "application/json" } }); }
  // 간병인으로 가입된 계정을 다룰 때 쓰는 서버 요청. url은 업무툴이 부른 가입·로그인 주소
  function server(url, init, j) {
    var base = url.split("/auth/v1/")[0], h = { apikey: init.headers.apikey, Authorization: "Bearer " + j.access_token, "Content-Type": "application/json" };
    return function (path, body, method) {
      return real.call(window, base + path, { method: method || "POST", headers: h, body: JSON.stringify(body) }).then(function (r) {
        if (!r.ok) throw new Error(path + " " + r.status);
        return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
      });
    };
  }
  function row(call) { return call("/rest/v1/rpc/touch", { v: "L" + (window.LAUNCHER_V || "3.0") }).then(function (a) { return (Array.isArray(a) ? a[0] : a) || {}; }); }
  function isCareOrg(me) { return !me.org || String(me.org).indexOf("간병인 회원") === 0; }
  function toStaff(call, j, data) {
    return call("/auth/v1/user", { data: Object.assign({}, data, { kind: "staff" }) }, "PUT").then(function () { j.user.user_metadata.kind = "staff"; return reply(200, j); });
  }
  // 직원 가입 신청에 이미 가입된 이메일을 적은 경우: 비밀번호가 맞으면 직원 신청(승인 대기)으로 바꿉니다
  function rejoin(url, init, r) {
    var q; try { q = JSON.parse(init.body); } catch (e) { return r; }
    function stop(msg) { setTimeout(function () { var e = document.getElementById("upErr"); if (e) e.textContent = msg; }, 80); return reply(422, { code: 422, error_code: "rejoin", msg: msg }); }
    return real.call(window, url.replace("/signup", "/token?grant_type=password"), { method: "POST", headers: init.headers, body: JSON.stringify({ email: q.email, password: q.password }) }).then(function (t) {
      if (t.status === 400) return stop("이미 가입된 이메일입니다. 전에 가입할 때 정한 비밀번호를 똑같이 적으면 직원 신청으로 이어집니다. 비밀번호를 모르면 다른 이메일로 신청하거나 관리자에게 알려 주세요.");
      if (!t.ok) return r;
      return t.json().then(function (j) {
        if (!care(j)) return reply(200, j); // 이미 직원으로 신청한 계정: 그대로 로그인
        var call = server(url, init, j), d = q.data || {}, org = String(d.org || "").trim();
        if (!org || org.indexOf("간병인") === 0) org = "약관본부 천안지사";
        return row(call).then(function (me) {
          if (!isCareOrg(me)) return toStaff(call, j, { name: d.name, phone: d.phone, org: me.org });
          if (me.status !== "pending") return stop("이 계정은 관리자가 확인해야 합니다. 관리자에게 「일반회원」 목록에서 「직원으로 바꾸기」를 눌러 달라고 해 주세요.");
          if (!confirm("이 이메일은 일반회원으로 가입되어 있습니다.\n직원 계정으로 바꾸어 신청할까요?\n\n관리자가 승인하면 업무툴을 쓸 수 있고, 이 이메일로는 간병비 청구를 신청할 수 없게 됩니다.")) return stop("바꾸지 않았습니다. 다른 이메일로 신청해 주세요.");
          return call("/rest/v1/rpc/update_me", { n: d.name, o: org, p: d.phone || me.phone || "" }).then(function () { return row(call); }).then(function (now) {
            if (isCareOrg(now)) throw new Error("org");
            return toStaff(call, j, { name: d.name, phone: d.phone, org: org });
          });
        }).catch(function (e) { console.warn("직원 전환", e); return stop("직원 신청으로 바꾸지 못했습니다. 관리자에게 「일반회원」 목록에서 「직원으로 바꾸기」를 눌러 달라고 해 주세요."); });
      });
    }, function () { return r; });
  }
  // app.html#join: 직원 가입란을 바로 엽니다. 업무툴이 준비되면서 로그인 칸으로 되돌리면 다시 엽니다
  function openJoin() {
    var $ = function (id) { return document.getElementById(id); }, up = $("fUp"), seen;
    if (location.hash !== "#join" || !up) return;
    function show() { up.hidden = false; $("fIn").hidden = true; $("tbUp").classList.add("on"); $("tbIn").classList.remove("on"); }
    show(); seen = new MutationObserver(function () { if (up.hidden) show(); });
    seen.observe(up, { attributes: true, attributeFilter: ["hidden"] });
    // 사용자가 로그인 칸을 고르거나 신청을 누른 뒤에는 업무툴이 보여 주는 화면을 그대로 둡니다
    function stop() { seen.disconnect(); if (location.hash === "#join") history.replaceState(null, "", location.pathname); }
    $("tbIn").addEventListener("click", stop); up.addEventListener("submit", stop, true);
  }
  openJoin(); window.addEventListener("hashchange", openJoin);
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
      var join = /\/auth\/v1\/signup/.test(url);
      if (!r.ok && !join) return r;
      return r.clone().json().then(function (j) {
        if (join) {
          var u = j.user || j, dup = r.ok ? !j.access_token && Array.isArray(u.identities) && !u.identities.length : /user_already_exists|email_exists/.test(j.error_code || j.code || "") || /already registered/i.test(j.msg || j.message || "");
          return dup ? rejoin(url, init, r) : r;
        }
        if (!care(j)) return r;
        function no() { forget(); notice(); return reply(403, { code: 403, error_code: "care_member", msg: MSG }); }
        var call = server(url, init, j);
        return row(call).then(function (me) { return isCareOrg(me) ? no() : toStaff(call, j, {}); }).catch(no);
      }, function () { return r; });
    });
  };
})();
