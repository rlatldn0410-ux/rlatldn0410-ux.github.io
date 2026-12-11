(() => {
  const room = document.querySelector("#staff-sales");
  const content = document.querySelector("#sales-content");
  const toggle = document.querySelector("#sales-toggle");
  const filter = document.querySelector("#sales-filter");
  const search = document.querySelector("#sales-search");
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
    search.value = "";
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

  const FIELDS = [
    ["principle", "적용 원칙", "principle"],
    ["hook", "첫 한마디", "hook"],
    ["before_line", "이렇게 말하지 말고", "before"],
    ["after_line", "이렇게 바꾸세요", "after"],
    ["customer", "고객이 이렇게 말하면", "customer"],
    ["advisor", "전문가 화법", "advisor"],
    ["questions", "확인 질문", "questions"],
    ["closing", "다음 단계 제안", "closing"],
    ["caution", "주의 · 준법", "caution"],
    ["followup", "상담 후 할 일", "followup"],
  ];

  function scriptText(row) {
    return [row.hook, row.after_line, row.advisor, row.closing].filter(Boolean).join("\n\n");
  }

  async function copy(button, row) {
    try {
      await navigator.clipboard.writeText(scriptText(row));
      button.textContent = "복사됨";
    } catch {
      button.textContent = "복사 실패";
    }
    setTimeout(() => { button.textContent = "화법 복사"; }, 1500);
  }

  function render() {
    cards.replaceChildren();
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = records.filter(row => {
      if (filter.value && row.category !== filter.value) return false;
      const all = FIELDS.map(([key]) => row[key] || "").concat(row.title).join(" ").toLowerCase();
      return words.every(word => all.includes(word));
    });
    status.textContent = matches.length + "개 사례";
    let group = null;
    for (const row of matches) {
      if (!filter.value && row.category !== group) {
        group = row.category;
        text(cards, "h3", group).className = "sales-group";
      }
      const detail = document.createElement("details");
      text(detail, "summary", row.title);
      const dialogue = document.createElement("dl");
      for (const [key, label, cls] of FIELDS) {
        if (!row[key]) continue;
        const shown = key === "advisor" && !row.customer ? "설명 · 오늘 연습" : label;
        text(dialogue, "dt", shown).className = cls;
        text(dialogue, "dd", row[key]).className = cls;
      }
      detail.append(dialogue);
      const button = text(detail, "button", "화법 복사");
      button.type = "button";
      button.className = "sales-copy";
      button.addEventListener("click", () => copy(button, row));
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
      const data = await BJ.rest("branch_sales_scripts?select=*&order=position.asc");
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
    else if (location.hash === "#sales-library" && content.hidden) {
      open();
      document.querySelector("#sales-title").focus({ preventScroll: true });
      room.scrollIntoView({ block: "start" });
    }
  }
  toggle.addEventListener("click", () => { if (content.hidden) open(); else clear(); });
  filter.addEventListener("change", render);
  search.addEventListener("input", render);
  window.addEventListener("bj:ready", sync);
  window.addEventListener("hashchange", sync);
  new MutationObserver(sync).observe(lock, { attributes: true, attributeFilter: ["hidden"] });
  sync();
})();
