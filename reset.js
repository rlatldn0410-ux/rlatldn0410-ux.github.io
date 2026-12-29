/* 비밀번호 찾기: 직원(app.html)과 일반회원(care.html)이 함께 씁니다. 두 곳의 계정이 같은 서버(Supabase)에 있습니다.
   1) 이메일을 적으면 서버가 재설정 메일을 보냅니다.  2) 메일 속 링크로 돌아오면 새 비밀번호를 정합니다.
   메일이 나가려면 Supabase 설정이 필요합니다 (README의 「비밀번호 찾기」) */
(() => {
  const $ = id => document.getElementById(id);
  let kept = null; // 메일 링크로 받은 임시 로그인. 브라우저에 저장하지 않습니다
  const api = CareApi({ get: () => kept, set: v => { kept = v; } });
  const q = new URLSearchParams(location.hash.slice(1));
  // 주소에 로그인 정보가 남지 않게 바로 지웁니다
  if (q.has("access_token") || q.has("error")) history.replaceState(null, "", location.pathname + location.search);

  const say = (id, msg, ok) => { const e = $(id); e.textContent = msg; e.hidden = !msg; e.classList.toggle("ok", !!ok); };
  const show = id => ["fAsk", "fNew", "done"].forEach(k => { $(k).hidden = k !== id; });
  const stop = (el, msg) => { el.focus(); throw { msg }; };
  const expired = () => { kept = null; show("fAsk"); say("askMsg", "링크가 만료되었거나 이미 사용되었습니다. 이메일을 적고 메일을 다시 받아 주세요."); };
  async function busy(btn, msgId, fn) {
    if (btn.disabled) return; btn.disabled = true; say(msgId, "");
    try { await fn(); } catch (e) { say(msgId, e.msg || "처리하지 못했습니다. 다시 시도해 주세요."); } finally { btn.disabled = false; }
  }

  $("fAsk").addEventListener("submit", e => { e.preventDefault(); const f = e.target.elements;
    busy($("askBtn"), "askMsg", async () => {
      const email = f.email.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) stop(f.email, "이메일을 확인해 주세요.");
      await api.recover(email, location.origin + "/reset.html");
      // 가입 여부를 남에게 알려 주지 않도록 없는 이메일에도 같은 안내를 보여 줍니다
      say("askMsg", "가입된 이메일이면 재설정 메일을 보냈습니다. 메일 속 링크를 눌러 주세요. 보이지 않으면 스팸함과 적은 주소를 확인해 주세요.", true);
    }); });

  $("fNew").addEventListener("submit", e => { e.preventDefault(); const f = e.target.elements;
    busy($("newBtn"), "newMsg", async () => {
      if (f.pw.value.length < 8) stop(f.pw, "비밀번호는 8자 이상으로 정해 주세요.");
      if (f.pw.value !== f.pw2.value) stop(f.pw2, "비밀번호 확인이 맞지 않습니다.");
      let u;
      try { u = await api.setPassword(f.pw.value); }
      catch (err) { if (err.login || err.status === 401 || err.status === 403) return expired(); throw err; }
      e.target.reset(); await api.logout();
      $("goLogin").href = u?.user_metadata?.kind === "care" ? "care.html" : "app.html";
      show("done"); $("help").hidden = true;
    }); });

  if (location.search === "?staff") $("back").href = "app.html";
  if (q.get("type") === "recovery" && q.get("access_token")) {
    api.enter({ access_token: q.get("access_token"), refresh_token: q.get("refresh_token"), expires_in: Number(q.get("expires_in")) });
    show("fNew");
  } else if (q.has("error")) expired();
  else show("fAsk");
})();
