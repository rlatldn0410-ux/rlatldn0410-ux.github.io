(() => {
  const room = document.querySelector("#staff-sales");
  const content = document.querySelector("#sales-content");
  const toggle = document.querySelector("#sales-toggle");
  const filter = document.querySelector("#sales-filter");
  const cards = document.querySelector("#sales-cards");
  const status = document.querySelector("#sales-status");
  const lock = document.querySelector("#lock");
  let records = [];
  let revision = 0;

  function authorized() {
    return lock.hidden && window.BJ?.user?.status === "approved";
  }

  function clear() {
    revision++;
    records = [];
    cards.replaceChildren();
    filter.replaceChildren(new Option("전체", ""));
    status.textContent = "";
    content.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }

  function text(parent, tag, value) {
    const el = document.createElement(tag);
    el.textContent = value;
    parent.append(el);
    return el;
  }

  function render() {
    cards.replaceChildren();
    const matches = records.filter(row => !filter.value || row.category === filter.value);
    status.textContent = matches.length + "개 사례";
    for (const row of matches) {
      const detail = document.createElement("details");
      text(detail, "summary", row.title);
      const dialogue = document.createElement("dl");
      for (const [label, value] of [["고객", row.customer], ["설계사", row.advisor], ["상담 후 확인", row.followup]]) {
        text(dialogue, "dt", label);
        text(dialogue, "dd", value);
      }
      detail.append(dialogue);
      cards.append(detail);
    }
  }

  async function open() {
    if (!authorized()) return;
    clear();
    const version = revision;
    content.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    status.textContent = "상담 사례를 불러오는 중입니다.";
    try {
      const data = await BJ.rest("branch_sales_scripts?select=category,title,customer,advisor,followup&order=position.asc");
      if (version !== revision || !authorized()) return;
      records = data;
      for (const category of new Set(records.map(row => row.category))) filter.add(new Option(category, category));
      render();
    } catch {
      if (version === revision) status.textContent = "자료를 불러오지 못했습니다. 영업자료실을 닫았다가 다시 열어 주세요.";
    }
  }

  function sync() {
    room.hidden = !authorized();
    if (room.hidden) clear();
    else if (location.hash === "#sales-library" && content.hidden) open();
  }
  toggle.addEventListener("click", () => { if (content.hidden) open(); else clear(); });
  filter.addEventListener("change", render);
  window.addEventListener("bj:ready", sync);
  window.addEventListener("hashchange", sync);
  new MutationObserver(sync).observe(lock, { attributes: true, attributeFilter: ["hidden"] });
  sync();
})();
