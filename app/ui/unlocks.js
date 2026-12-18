// Pagina Sblocchi: tutto ciò che si sblocca, con i passi per ottenerlo e i progressi.
// Le reliquie uniche si spuntano da sole se sono nel salvataggio; il resto si spunta a mano
// e viene salvato nella cartella utente (unlock-progress.json).

Object.assign(state, {
  unlocks: null,
  unlockCat: load("unlockCat", ""),
  unlockText: "",
  hideDone: load("hideDone", "0") === "1",
});

async function loadUnlocks() {
  try {
    state.unlocks = await api("/api/unlocks");
  } catch {
    state.unlocks = { categories: [], progress: {}, missing: true };
  }
}

// Una voce è ottenuta se la reliquia è nel salvataggio, oppure se l'hai spuntata.
function ownedRelic(item) {
  return item.relic && state.relics.some((r) => r.name_en === item.relic);
}
const isDone = (item) => ownedRelic(item) || !!state.unlocks.progress[item.id];

async function setDone(id, done) {
  state.unlocks.progress[id] = done;
  try {
    state.unlocks.progress = await postJson("/api/unlock-progress", { [id]: done });
  } catch (err) {
    setSync(err.message, "error");
  }
  renderUnlocks();
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function unlockMatches(item) {
  if (state.hideDone && isDone(item)) return false;
  const q = state.unlockText;
  if (!q) return true;
  const hay = [tx(item.name), ...(item.steps || []).map(tx), tx(item.reward), tx(item.notes)].join(" ").toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

function progressBar(done, total) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<span class="progress" title="${done}/${total}"><span style="width:${pct}%"></span></span>
    <span class="progress-num">${done}/${total}</span>`;
}

function sourceLinks(ids) {
  const all = new Map((state.unlocks.sources || []).map((s) => [s.id, s]));
  return (ids || []).map((id) => all.get(id)).filter(Boolean)
    .map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title || s.url)}">[${s.id}]</a>`)
    .join(" ");
}

function unlockItem(item) {
  const t = T();
  const auto = ownedRelic(item);
  const done = isDone(item);
  const steps = (item.steps || []).map((s) => `<li>${highlightText(tx(s))}</li>`).join("");
  const conf = item.confidence && item.confidence !== "high"
    ? `<span class="badge conf-${item.confidence}">${t.confidence[item.confidence]}</span>` : "";
  return `
    <article class="unlock${done ? " done" : ""}">
      <label class="unlock-head">
        <input type="checkbox" data-unlock="${esc(item.id)}" ${done ? "checked" : ""} ${auto ? "disabled" : ""}>
        <span class="unlock-name">${highlightText(tx(item.name))}</span>
        ${auto ? `<span class="badge owned-badge">${t.ownedAuto}</span>` : ""}
        ${conf}
      </label>
      <ol class="steps">${steps}</ol>
      ${item.reward ? `<p class="reward"><b>${t.reward}:</b> ${highlightText(tx(item.reward))}</p>` : ""}
      ${item.notes ? `<p class="why">${highlightText(tx(item.notes))}</p>` : ""}
      ${item.sources?.length ? `<p class="src">${t.sources}: ${sourceLinks(item.sources)}</p>` : ""}
    </article>`;
}

function groupGuide(g) {
  const t = T();
  const link = g.guide?.url
    ? `<a class="guide-link" href="${esc(g.guide.url)}" target="_blank" rel="noopener">${esc(t.guideImages(g.guide.site || ""))} ↗</a>`
    : "";
  const rows = (g.chapters || [])
    .map((c) => `<li><b>${esc(t.chapterShort(c.ch))}</b> ${highlightText(tx(c))}</li>`).join("");
  const path = rows ? `<details class="chapters"><summary>${esc(t.chapterPath)}</summary><ul>${rows}</ul></details>` : "";
  return link || path ? `<div class="group-guide">${link}${path}</div>` : "";
}

function highlightText(text) {
  let html = esc(text);
  for (const w of state.unlockText.split(/\s+/).filter(Boolean)) {
    const re = new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    html = html.replace(re, (m) => `<mark>${m}</mark>`);
  }
  return html;
}

async function renderUnlocks() {
  const t = T();
  if (!state.unlocks) await loadUnlocks();
  const data = state.unlocks;
  if (data.missing || !data.categories.length) {
    $("#unlockBody").innerHTML = `<p class="empty">${t.noUnlocks}</p>`;
    $("#unlockCats").innerHTML = "";
    $("#unlockSummary").textContent = "";
    return;
  }

  const all = data.categories.flatMap((c) => c.groups.flatMap((g) => g.items));
  if (!data.categories.some((c) => c.id === state.unlockCat)) state.unlockCat = data.categories[0].id;
  $("#unlockCats").innerHTML = data.categories.map((c) => {
    const items = c.groups.flatMap((g) => g.items);
    const done = items.filter(isDone).length;
    return `<button class="chip${c.id === state.unlockCat ? " on" : ""}" data-cat="${esc(c.id)}">${esc(tx(c.name))} <b>${done}/${items.length}</b></button>`;
  }).join("");

  const cat = data.categories.find((c) => c.id === state.unlockCat);
  const totalDone = all.filter(isDone).length;
  const date = data.updated ? new Date(data.updated).toLocaleDateString(t.locale, { dateStyle: "medium" }) : "";
  $("#unlockSummary").textContent = t.unlockTotal(totalDone, all.length) + (date ? " · " + t.researchDate(date) : "");

  const groups = cat.groups.map((g) => {
    const items = g.items.filter(unlockMatches);
    if (!items.length) return "";
    const done = g.items.filter(isDone).length;
    const who = g.character && g.character !== "all" ? ` <span class="who">${esc(charName(g.character))}</span>` : "";
    return `<section class="char-sec unlock-group">
      <h2>${esc(tx(g.name))}${who} ${progressBar(done, g.items.length)}</h2>
      ${groupGuide(g)}
      ${items.map(unlockItem).join("")}
    </section>`;
  }).join("");
  $("#unlockBody").innerHTML = groups || `<p class="empty">${t.empty}</p>`;
}

$("#unlockCats").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cat]");
  if (!btn) return;
  state.unlockCat = btn.dataset.cat;
  save("unlockCat", state.unlockCat);
  renderUnlocks();
});
$("#unlockBody").addEventListener("change", (e) => {
  const box = e.target.closest("[data-unlock]");
  if (box) setDone(box.dataset.unlock, box.checked);
});
$("#unlockSearch").addEventListener("input", (e) => { state.unlockText = e.target.value.trim().toLowerCase(); renderUnlocks(); });
$("#hideDone").checked = state.hideDone;
$("#hideDone").addEventListener("change", (e) => {
  state.hideDone = e.target.checked;
  save("hideDone", e.target.checked ? "1" : "0");
  renderUnlocks();
});
