/* 간병인 신청관리 (업무툴 관리자 전용): 회원 승인 · 신청 확인 · 날인 · PDF
   권한은 서버(supabase/care.sql)가 확인합니다. 로그인은 업무툴(app.html)과 같은 세션을 씁니다. */
(() => {
  const box = () => localStorage.getItem("bj_keep") !== "0" ? localStorage : sessionStorage;
  const api = CareApi({ get: () => { try { return JSON.parse(box().getItem("bj_sess")); } catch { return null; } },
    set: v => { if (v) box().setItem("bj_sess", JSON.stringify(v)); else box().removeItem("bj_sess"); } });
  const LABEL = { new: "확인 필요", done: "날인 완료", rejected: "반려", pending: "승인 대기", approved: "승인", blocked: "차단" };
  let S = null, seal = null, cur = null;
  const day = s => { const d = new Date(s); return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const say = (id, msg, ok) => { const e = $("#" + id); e.textContent = msg; e.hidden = !msg; e.classList.toggle("ok", !!ok); };

  async function load() {
    S = await api.rpc("care_admin_list");
    seal = S.seal ? await loadImg(S.seal) : null;
    $("#sealImg").hidden = !seal; if (seal) $("#sealImg").src = S.seal;
    $("#sealBtn").textContent = seal ? "인감 이미지 바꾸기" : "인감 이미지 등록";
    const waitR = S.requests.filter(r => r.status === "new").length, waitM = S.members.filter(m => m.status === "pending").length;
    $("#nReq").textContent = waitR ? `확인 필요 ${waitR}` : ""; $("#nMem").textContent = waitM ? `승인 대기 ${waitM}` : "";
    const first = k => (a, b) => (b.status === k) - (a.status === k);
    $("#reqs").innerHTML = S.requests.sort(first("new")).map(r => `<div class="item"><div><b>${esc(r.data.cgName)}</b> · 환자 ${esc(r.data.ptName)}
      <small>${esc(r.data.hospital)} · ${esc(r.data.from)} ~ ${esc(r.data.to)} (${r.data.days.length}일)</small><small>신청 ${day(r.at)}${r.status === "done" ? ` · ${r.mailed ? "메일 발송됨" : "메일 발송 대기"}` : ""}${r.reason ? ` · ${esc(r.reason)}` : ""}</small></div>
      <em class="${r.status}">${LABEL[r.status]}</em><div class="acts"><button type="button" class="cta" data-open="${r.id}">${r.status === "new" ? "서류 확인" : "서류 보기"}</button><button type="button" class="link" data-del="${r.id}">삭제</button></div></div>`).join("") || '<p class="hint">아직 신청이 없습니다.</p>';
    $("#mems").innerHTML = S.members.sort(first("pending")).map(m => `<div class="item"><div><b>${esc(m.name)}</b> · ${esc(m.birth)}<small>${esc(m.phone)} · ${esc(m.email)}</small><small>가입 신청 ${day(m.at)}</small></div>
      <em class="${m.status}">${LABEL[m.status]}</em><div class="acts">${m.status === "approved" ? `<button type="button" class="link" data-mem="${m.id}" data-to="blocked">차단</button>` : `<button type="button" class="cta" data-mem="${m.id}" data-to="approved">승인</button>${m.status === "pending" ? `<button type="button" class="link" data-mem="${m.id}" data-to="blocked">거절</button>` : ""}`}</div></div>`).join("") || '<p class="hint">아직 가입 신청이 없습니다.</p>';
  }

  const fileName = p => `간병인청구_${p.cgName}_${p.ptName}_${p.from.replace(/-/g, "")}.pdf`.replace(/[\\/:*?"<>|\s]/g, "");
  const issued = r => ymd(r.decided ? new Date(r.decided) : new Date());
  async function open(r) {
    cur = r; const done = r.status === "done";
    $("#dlgT").textContent = `${r.data.cgName} · 환자 ${r.data.ptName}`;
    $("#okFirm").checked = false; $("#okFirm").closest("label").hidden = done; $("#dlgF").hidden = r.status === "rejected";
    $("#btnSeal").textContent = done ? "PDF 저장" : "확인 후 날인"; $("#btnNo").hidden = done; say("dlgMsg", "");
    $("#pages").innerHTML = '<p class="hint">서류를 만드는 중…</p>'; $("#dlg").showModal();
    const cs = await CareDocs.render(CareDocs.prepare(r.data, issued(r)), done ? seal : null);
    if (cur === r) $("#pages").replaceChildren(...cs.map(c => CareDocs.shrink(c, 420)));
  }
  const b64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.split(",")[1]); f.onerror = rej; f.readAsDataURL(blob); });
  async function sealIt() {
    const r = cur, done = r.status === "done", btn = $("#btnSeal"); say("dlgMsg", "");
    if (!seal) return say("dlgMsg", "인감이 등록되지 않았습니다. 화면 아래 「인감」에서 먼저 등록해 주세요.");
    if (!done && !$("#okFirm").checked) return say("dlgMsg", "재직과 간병 사실을 확인한 뒤 체크해 주세요.");
    btn.disabled = true;
    try {
      const cs = await CareDocs.render(CareDocs.prepare(r.data, issued(r)), seal), pdf = await makePdf(cs.map(c => c.toDataURL("image/jpeg", .88)));
      if (!done) await api.rpc("care_admin_finish", { p_id: r.id, p_pdf: await b64(pdf) });
      download(pdf, fileName(r.data));
      if (!done) { $("#dlg").close(); await load(); }
    } catch (e) { say("dlgMsg", e.msg || "처리하지 못했습니다. 다시 시도해 주세요."); } finally { btn.disabled = false; }
  }
  $("#btnSeal").onclick = sealIt;
  $("#dlgX").onclick = () => $("#dlg").close();
  $("#btnNo").onclick = async () => {
    const why = prompt("반려 사유를 적어 주세요. 신청자에게 보입니다."); if (!why?.trim()) return;
    try { await api.rpc("care_admin_reject", { p_id: cur.id, p_reason: why.trim() }); $("#dlg").close(); await load(); } catch (e) { say("dlgMsg", e.msg); }
  };
  $("#main").addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    const o = b.dataset;
    if (o.open) return open(S.requests.find(r => r.id === o.open));
    if (o.del && !confirm("이 신청을 서버에서 삭제할까요? 되돌릴 수 없습니다.")) return;
    if (!o.del && !o.mem) return;
    b.disabled = true;
    try { o.del ? await api.rpc("care_admin_delete", { p_id: o.del }) : await api.rpc("care_admin_member", { p_id: o.mem, p_status: o.to }); await load(); }
    catch (err) { alert(err.msg); b.disabled = false; }
  });
  $("#sealFile").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const u = URL.createObjectURL(f), img = await loadImg(u), k = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      await api.rpc("care_admin_seal", { p_seal: c.toDataURL("image/png") }); await load(); say("sealMsg", "인감을 등록했습니다.", true);
    } catch (err) { say("sealMsg", err.msg || "이미지를 읽지 못했습니다."); }
  };

  (async () => {
    const back = () => { try { sessionStorage.setItem("bj_return", "care-admin.html"); } catch {} };
    try {
      if (!api.signedIn()) throw { login: true };
      await load(); $("#gate").hidden = true; $("#main").hidden = false;
    } catch (e) {
      if (e.login) { back(); $("#gate").innerHTML = '업무툴 관리자 로그인이 필요합니다. <a href="app.html">로그인하기</a>'; }
      else { console.error(e); $("#gate").textContent = e.msg || "불러오지 못했습니다. 새로고침해 주세요."; }
    }
  })();
})();
