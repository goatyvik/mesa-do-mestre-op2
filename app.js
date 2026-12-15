/* Mesa do Mestre · Ordem Paranormal
   Fichas de ameaça por @riaodmdlart (créditos). Site fan-made, dados salvos só no navegador. */
(() => {
"use strict";

/* ===================== utilidades ===================== */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const PAGE_W = 594.922, PAGE_H = 798.143, RATIO = PAGE_W / PAGE_H;

const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="1"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  zin: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/>',
  zout: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8 11h6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true">${ICON[n]}</svg>`;

let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2800);
}

/* ===================== dados ===================== */
const KEY = "opmestre.v1";
let DB = { threats: [], npcs: [], links: [] };
try {
  const raw = JSON.parse(localStorage.getItem(KEY) || "null");
  if (raw) DB = Object.assign(DB, raw);
} catch (e) { /* começa vazio */ }
let saveT;
function persist(now) {
  const run = () => {
    try { localStorage.setItem(KEY, JSON.stringify(DB)); }
    catch (e) { toast("Não foi possível salvar (armazenamento cheio). Exporte um backup."); }
  };
  clearTimeout(saveT);
  if (now) run(); else saveT = setTimeout(run, 250);
}

/* ===================== elementos ===================== */
const ELEMS = [
  { k: "sangue",       n: "Sangue",       c: "#d3202d", icon: "sangue" },
  { k: "morte",        n: "Morte",        c: "#aaaabb", icon: "morte" },
  { k: "conhecimento", n: "Conhecimento", c: "#e0a817", icon: "conhecimento" },
  { k: "energia",      n: "Energia",      c: "#a24bff", icon: "energia" },
  { k: "medo",         n: "Medo",         c: "#f1f1f6", icon: "medo" },
  { k: "alheios",      n: "Alheios",      c: "#27b85a", icon: null }          // ícone "A"
];
const EL = Object.fromEntries(ELEMS.map(e => [e.k, e]));
const elIcon = (e, cls = "") => e.icon
  ? `<img src="el-${e.icon}.png" alt="" ${cls}>`
  : `<span class="A">A</span>`;

const FONT = {
  fstein: ['"FStein",Georgia,serif', 400],
  optima: ['"Optima","Segoe UI",sans-serif', 400],
  optimanova: ['"Optima","Segoe UI",sans-serif', 700],
  gabriele: ['"Gabriele","Courier New",monospace', 400]
};
// campos que já nascem preenchidos (títulos editáveis); o resto mostra o texto padrão como "placeholder"
const PRE = n => /^(Ataque|Nome Habilidade)/.test(n) || ["ENIGMA DE MEDO", "Definições da Ameaça", "Visão no Escuro"].includes(n);

function newThreat(kind) {
  const vals = {};
  for (const f of FIELDS[kind]) if (PRE(f.n)) vals[f.n] = f.d;
  const t = { id: uid(), kind, vals, t: Date.now() };
  DB.threats.push(t); persist(true);
  return t;
}
const tTitle = t => (t.vals["Nome"] || "").trim() || "Sem nome";
const ofKind = k => DB.threats.filter(t => t.kind === k).sort((a, b) => b.t - a.t);

/* ===================== roteamento ===================== */
const view = $("#view");
function parse() {
  const h = decodeURIComponent(location.hash.replace(/^#/, "")) || "ameacas";
  const [tab, id] = h.split("/");
  return { tab: ["ameacas", "npcs", "fichas"].includes(tab) ? tab : "ameacas", id };
}
function go(h) { if (location.hash === "#" + h) route(); else location.hash = h; }

function route() {
  const { tab, id } = parse();
  document.querySelectorAll("#tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === tab));
  closeMenu();
  if (tab === "ameacas") {
    const t = id && DB.threats.find(x => x.id === id);
    renderHub();
    if (t) openSheet(t); else closeSheet();
  } else {
    closeSheet();
    if (tab === "npcs") renderNPCs(id); else renderLinks();
  }
  if (!(tab === "ameacas" && id)) window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* ===================== AMEAÇAS · hub ===================== */
function renderHub() {
  const q = (renderHub.q || "").toLowerCase();
  view.innerHTML = `
    <div class="head">
      <div class="ghost" aria-hidden="true">ordem paranormal</div>
      <div class="kicker">Arquivo · Bestiário</div>
      <h1 class="h1">Fichas de Ameaça</h1>
      <p class="lead">Escolha o elemento para abrir a ficha em tela cheia. Cada criatura é salva neste navegador e pode ser exportada em PDF editável.</p>
    </div>
    <div class="grid">
      ${ELEMS.map(e => {
        const n = ofKind(e.k).length;
        return `<button class="card" style="--c:${e.c};--bgimg:url(ficha-${e.k}.webp)" data-k="${e.k}" aria-label="Abrir ficha de ${e.n}">
          ${n ? `<span class="n" title="${n} salva(s)">${n}</span>` : ""}
          <span class="ico">${elIcon(e)}</span>
          <span class="lab"><small>${n ? n + (n > 1 ? " salvas" : " salva") : "Nova ficha"}</small><b>${e.n}</b></span>
        </button>`;
      }).join("")}
    </div>
    <section class="sec">
      <h2>Criaturas salvas</h2>
      <div class="bar"><input class="inp" id="q" type="search" placeholder="Buscar por nome…" value="${esc(renderHub.q || "")}"></div>
      <div class="list" id="saved"></div>
    </section>
    <div class="foot">
      <span>Fichas de ameaça de <a href="https://twitter.com/riaodmdlart" target="_blank" rel="noopener">@riaodmdlart</a> — dê os créditos ao usar.</span>
      <span>Projeto de fã, sem fins lucrativos. Ordem Paranormal © Rafael Lange / Jambô Editora.</span>
    </div>`;
  const draw = () => {
    const qq = ($("#q").value || "").toLowerCase(); renderHub.q = $("#q").value;
    const arr = DB.threats.filter(t => tTitle(t).toLowerCase().includes(qq)).sort((a, b) => b.t - a.t);
    $("#saved").innerHTML = arr.length ? arr.map(t => {
      const e = EL[t.kind];
      const vd = (t.vals["Valor de Desafio"] || "").trim(), pv = (t.vals["Valor de PV"] || "").trim();
      return `<div class="row" style="--c:${e.c}">
        <button class="open" data-id="${t.id}">${e.icon ? `<img src="el-${e.icon}.png" alt="">` : `<span class="A">A</span>`}
          <span style="min-width:0"><b>${esc(tTitle(t))}</b><small>${e.n}${vd ? " · VD " + esc(vd) : ""}${pv ? " · PV " + esc(pv) : ""}</small></span></button>
        <button class="ib danger" data-del="${t.id}" title="Excluir" aria-label="Excluir ${esc(tTitle(t))}">${ic("trash")}</button>
      </div>`;
    }).join("") : `<div class="empty">${DB.threats.length ? "Nenhuma criatura com esse nome." : "Nenhuma criatura salva ainda. Abra um elemento acima para começar."}</div>`;
  };
  draw();
  $("#q").addEventListener("input", draw);
  view.onclick = ev => {
    const c = ev.target.closest(".card"), o = ev.target.closest("[data-id]"), d = ev.target.closest("[data-del]");
    if (c) { const k = c.dataset.k, last = ofKind(k)[0]; go("ameacas/" + (last || newThreat(k)).id); }
    else if (o) go("ameacas/" + o.dataset.id);
    else if (d) {
      const t = DB.threats.find(x => x.id === d.dataset.del);
      if (t && confirm(`Excluir "${tTitle(t)}"?`)) { DB.threats = DB.threats.filter(x => x !== t); persist(true); renderHub(); }
    }
  };
}

/* ===================== AMEAÇAS · ficha em tela cheia ===================== */
const layer = $("#sheetLayer"), stage = $("#stage"), sheetEl = $("#sheet"), ctx = $("#ctx");
let cur = null, zoom = 1, showFields = false;

function openSheet(t) {
  cur = t; const e = EL[t.kind];
  document.body.classList.add("sheet-open");
  layer.hidden = false;
  stage.style.setProperty("--bgimg", `url(ficha-${t.kind}.webp)`);
  stage.scrollTo(0, 0);
  sheetEl.style.setProperty("--hl", e.c);
  sheetEl.classList.toggle("show-fields", showFields);
  // reinicia a animação
  sheetEl.style.animation = "none"; void sheetEl.offsetWidth; sheetEl.style.animation = "";

  sheetEl.innerHTML = `<img src="ficha-${t.kind}.webp" alt="Ficha de ${e.n}" width="1364" height="1830">`;
  const frag = document.createDocumentFragment();
  for (const f of FIELDS[t.kind]) {
    const el = document.createElement(f.ml ? "textarea" : "input");
    if (!f.ml) el.type = "text";
    el.className = "fld" + (f.ml ? " ml" : "");
    el.name = f.n; el.value = t.vals[f.n] ?? ""; el.placeholder = f.d;
    el.spellcheck = false; el.autocomplete = "off"; el.setAttribute("aria-label", f.n);
    const [ff, fw] = FONT[f.f] || FONT.optima;
    const s = el.style;
    s.left = f.x + "%"; s.top = f.y + "%"; s.width = f.w + "%"; s.height = f.h + "%";
    s.setProperty("--s", f.s); s.setProperty("--fc", f.c); s.setProperty("--ff", ff);
    s.setProperty("--ta", f.a === "c" ? "center" : "left"); s.fontWeight = fw;
    el.addEventListener("input", () => {
      t.vals[f.n] = el.value; t.t = Date.now(); persist();
      if (f.n === "Nome") refreshSelect();
    });
    frag.appendChild(el);
  }
  sheetEl.appendChild(frag);
  buildCtx(); fit();
}

function closeSheet() {
  if (layer.hidden) return;
  layer.hidden = true; cur = null;
  document.body.classList.remove("sheet-open");
  ctx.hidden = true; ctx.innerHTML = "";
  persist(true);
}

function fit() {
  if (!cur) return;
  const aw = stage.clientWidth - 20, ah = stage.clientHeight - 20;
  const base = Math.min(aw, ah * RATIO);
  const w = Math.max(280, base * zoom);
  sheetEl.style.width = w + "px"; sheetEl.style.height = (w / RATIO) + "px";
  sheetEl.style.setProperty("--u", (w / PAGE_W) + "px");
  const zv = $("#zv"); if (zv) zv.textContent = Math.round(zoom * 100) + "%";
}
window.addEventListener("resize", fit);

function buildCtx() {
  const e = EL[cur.kind];
  ctx.hidden = false;
  ctx.innerHTML = `
    <a class="ib" href="#ameacas" title="Voltar às ameaças (Esc)">${ic("back")}<span>Ameaças</span></a>
    <span class="chip" style="color:${e.c}">${e.icon ? `<img src="el-${e.icon}.png" alt="">` : "<i>A</i>"}<span>${e.n}</span></span>
    <select id="inst" aria-label="Criaturas salvas deste elemento"></select>
    <button class="ib" id="bNew" title="Nova ficha em branco">${ic("plus")}<span>Nova</span></button>
    <button class="ib" id="bDup" title="Duplicar esta ficha" aria-label="Duplicar">${ic("copy")}</button>
    <button class="ib danger" id="bDel" title="Excluir esta ficha" aria-label="Excluir">${ic("trash")}</button>
    <span class="sep"></span>
    <button class="ib" id="bZo" title="Diminuir zoom" aria-label="Diminuir zoom">${ic("zout")}</button>
    <button class="zv" id="zv" style="background:none;border:0;cursor:pointer" title="Ajustar à tela">100%</button>
    <button class="ib" id="bZi" title="Aumentar zoom" aria-label="Aumentar zoom">${ic("zin")}</button>
    <button class="ib ${showFields ? "on" : ""}" id="bShow" title="Destacar campos editáveis">${ic("eye")}<span>Campos</span></button>
    <button class="ib" id="bPdf" title="Baixar PDF editável preenchido">${ic("down")}<span>PDF</span></button>`;
  refreshSelect();
  $("#inst").onchange = ev => go("ameacas/" + ev.target.value);
  $("#bNew").onclick = () => { const t = newThreat(cur.kind); go("ameacas/" + t.id); toast("Nova ficha criada"); };
  $("#bDup").onclick = () => {
    const c = JSON.parse(JSON.stringify(cur)); c.id = uid(); c.t = Date.now();
    if ((c.vals["Nome"] || "").trim()) c.vals["Nome"] += " (cópia)";
    DB.threats.push(c); persist(true); go("ameacas/" + c.id); toast("Ficha duplicada");
  };
  $("#bDel").onclick = () => {
    if (!confirm(`Excluir "${tTitle(cur)}"?`)) return;
    const k = cur.kind; DB.threats = DB.threats.filter(x => x !== cur); persist(true);
    const next = ofKind(k)[0]; go(next ? "ameacas/" + next.id : "ameacas");
  };
  $("#bZi").onclick = () => { zoom = Math.min(3, +(zoom + .15).toFixed(2)); fit(); };
  $("#bZo").onclick = () => { zoom = Math.max(.5, +(zoom - .15).toFixed(2)); fit(); };
  $("#zv").onclick = () => { zoom = 1; fit(); };
  $("#bShow").onclick = ev => { showFields = !showFields; sheetEl.classList.toggle("show-fields", showFields); ev.currentTarget.classList.toggle("on", showFields); };
  $("#bPdf").onclick = exportPDF;
}
function refreshSelect() {
  const s = $("#inst"); if (!s || !cur) return;
  s.innerHTML = ofKind(cur.kind).map(t => `<option value="${t.id}" ${t === cur ? "selected" : ""}>${esc(tTitle(t))}</option>`).join("");
}

document.addEventListener("keydown", ev => {
  if (ev.key === "Escape") { if (!$("#menuPop").hidden) closeMenu(); else if (cur) go("ameacas"); }
});

/* ---- exportar PDF editável preenchido ---- */
const clean = (s, ml) => String(s ?? "").replace(/\r/g, "").replace(ml ? /$^/ : /\n/g, " ").replace(/[^\n\x20-\x7E\xA0-\xFF]/g, "?");
async function exportPDF() {
  if (!cur) return;
  if (!window.PDFLib) { toast("Biblioteca de PDF não carregou."); return; }
  const t = cur;
  try {
    const res = await fetch(`pdf-${t.kind}.pdf`);
    if (!res.ok) throw new Error("http " + res.status);
    const doc = await PDFLib.PDFDocument.load(await res.arrayBuffer());
    const form = doc.getForm();
    for (const f of FIELDS[t.kind]) {
      try { form.getTextField(f.n).setText(clean(t.vals[f.n], f.ml)); } catch (e) { /* campo ausente */ }
    }
    form.updateFieldAppearances();
    form.acroForm.dict.set(PDFLib.PDFName.of("NeedAppearances"), PDFLib.PDFBool.True);
    const bytes = await doc.save();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    a.download = `Ficha ${EL[t.kind].n} - ${tTitle(t).replace(/[\\/:*?"<>|]+/g, "")}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("PDF gerado");
  } catch (e) {
    toast("Não deu para gerar o PDF aqui. Abra pelo site (GitHub Pages) ou servidor local.");
  }
}

/* ===================== NPCs ===================== */
const NPC_TEXT = [
  ["funcao", "Função / ocupação"], ["classe", "Classe"], ["nex", "NEX"], ["origem", "Origem"],
  ["idade", "Idade"], ["local", "Local / afiliação"]
];
const NPC_AREAS = [
  ["pericias", "Perícias"], ["ataques", "Ataques"], ["habilidades", "Habilidades e rituais"], ["itens", "Equipamento"],
  ["aparencia", "Aparência"], ["personalidade", "Personalidade"], ["relacoes", "Relações"], ["segredos", "Segredos · notas do mestre"]
];
const VITALS = [["pv", "Pontos de vida", "#d3202d"], ["san", "Sanidade", "#3b82f6"], ["pe", "Pontos de esforço", "#e0a817"]];
const newNPC = () => ({ id: uid(), name: "", t: Date.now() });
const npcName = n => (n.name || "").trim() || "Sem nome";

function renderNPCs(id) {
  const n = id && DB.npcs.find(x => x.id === id);
  view.innerHTML = `
    <div class="head">
      <div class="ghost" aria-hidden="true">arquivo</div>
      <div class="kicker">Arquivo · Pessoas</div>
      <h1 class="h1">NPCs</h1>
      <p class="lead">Fichas rápidas para aliados, suspeitos e cultistas. Controle PV, SAN e PE direto na ficha.</p>
    </div>
    <div class="split ${n ? "editing" : ""}">
      <aside class="side">
        <button class="btn" id="nNew">${ic("plus")} Novo NPC</button>
        <input class="inp" id="nq" type="search" placeholder="Buscar NPC…">
        <div class="list" id="nlist"></div>
      </aside>
      <div class="main" id="nmain"></div>
    </div>`;
  const draw = () => {
    const q = ($("#nq").value || "").toLowerCase();
    const arr = DB.npcs.filter(x => npcName(x).toLowerCase().includes(q) || (x.funcao || "").toLowerCase().includes(q)).sort((a, b) => b.t - a.t);
    $("#nlist").innerHTML = arr.length ? arr.map(x => `
      <div class="row npc ${n && x.id === n.id ? "on" : ""}">
        <button class="open" data-id="${x.id}">
          <span class="av" style="${x.foto ? `background-image:url(${x.foto})` : ""}">${x.foto ? "" : esc(npcName(x)[0].toUpperCase())}</span>
          <span style="min-width:0"><b>${esc(npcName(x))}</b><small>${esc(x.funcao || "—")}</small></span>
        </button></div>`).join("") : `<div class="empty">${DB.npcs.length ? "Nada encontrado." : "Nenhum NPC ainda."}</div>`;
  };
  draw(); $("#nq").addEventListener("input", draw);
  $("#nNew").onclick = () => { const x = newNPC(); DB.npcs.push(x); persist(true); go("npcs/" + x.id); };
  $("#nlist").onclick = ev => { const o = ev.target.closest("[data-id]"); if (o) go("npcs/" + o.dataset.id); };

  const main = $("#nmain");
  if (!n) { main.innerHTML = `<div class="empty">Selecione um NPC ou crie um novo.</div>`; return; }
  const v = k => esc(n[k] ?? "");
  main.innerHTML = `
    <button class="btn ghost" id="nBack" style="margin-bottom:12px;display:${innerWidth <= 860 ? "inline-flex" : "none"}">${ic("back")} Lista</button>
    <div class="dossier">
      <div class="dh">
        <div class="photo ${n.foto ? "has" : ""}" id="photo" style="${n.foto ? `background-image:url(${n.foto})` : ""}" title="Clique para escolher uma imagem" tabindex="0">
          <span>Clique para<br>adicionar foto</span>
          ${n.foto ? `<button id="photoX" type="button">remover</button>` : ""}
        </div>
        <div>
          <div class="lbl" style="margin-bottom:2px">Nome</div>
          <input class="name-in" data-k="name" value="${v("name")}" placeholder="Nome do NPC">
          <div class="meta">${NPC_TEXT.map(([k, l]) => `<div class="f"><label>${l}</label><input data-k="${k}" value="${v(k)}"></div>`).join("")}</div>
        </div>
      </div>
      <input id="photoIn" type="file" accept="image/*" hidden>

      <div class="tag">Atributos</div>
      <div class="attrs">${[["agi", "AGI"], ["for", "FOR"], ["int", "INT"], ["pre", "PRE"], ["vig", "VIG"]].map(([k, l]) =>
        `<div class="attr"><input data-k="${k}" value="${v(k)}" inputmode="numeric" maxlength="2" aria-label="${l}"><label>${l}</label></div>`).join("")}</div>

      <div class="tag">Condição</div>
      <div class="vitals">${VITALS.map(([k, l, c]) => `
        <div class="vital" style="--c:${c}" data-v="${k}">
          <div class="t">${l.toUpperCase()}<span>${k.toUpperCase()}</span></div>
          <div class="v">
            <button type="button" data-d="-1" data-t="${k}" aria-label="Diminuir ${l}">−</button>
            <input data-k="${k}_c" value="${v(k + "_c")}" inputmode="numeric" aria-label="${l} atual">
            <em>/</em>
            <input data-k="${k}_m" value="${v(k + "_m")}" inputmode="numeric" aria-label="${l} máximo">
            <button type="button" data-d="1" data-t="${k}" aria-label="Aumentar ${l}">+</button>
          </div>
          <div class="meter"><i></i></div>
        </div>`).join("")}</div>
      <div class="mini" style="margin-top:12px">
        <div class="f"><label>Defesa</label><input data-k="defesa" value="${v("defesa")}"></div>
        <div class="f"><label>Deslocamento</label><input data-k="desl" value="${v("desl")}"></div>
        <div class="f"><label>Proteção / resistências</label><input data-k="prot" value="${v("prot")}"></div>
      </div>

      <div class="cols" style="margin-top:6px">
        ${NPC_AREAS.map(([k, l]) => `<div class="f" style="margin-top:14px"><label>${l}</label><textarea data-k="${k}">${v(k)}</textarea></div>`).join("")}
      </div>
      <div style="display:flex;gap:10px;margin-top:22px;flex-wrap:wrap">
        <button class="btn ghost" id="nDup">${ic("copy")} Duplicar</button>
        <button class="btn ghost" id="nDel">${ic("trash")} Excluir</button>
      </div>
    </div>`;

  const meter = k => {
    const c = parseFloat(n[k + "_c"]), m = parseFloat(n[k + "_m"]);
    const el = main.querySelector(`.vital[data-v="${k}"] .meter i`);
    el.style.width = (m > 0 && !isNaN(c) ? Math.max(0, Math.min(100, c / m * 100)) : 0) + "%";
  };
  VITALS.forEach(([k]) => meter(k));
  main.addEventListener("input", ev => {
    const k = ev.target.dataset.k; if (!k) return;
    n[k] = ev.target.value; n.t = Date.now(); persist();
    if (k.includes("_")) meter(k.split("_")[0]);
    if (k === "name" || k === "funcao") draw();
  });
  main.addEventListener("click", ev => {
    const b = ev.target.closest("[data-d]"); if (!b) return;
    const k = b.dataset.t, inp = main.querySelector(`[data-k="${k}_c"]`);
    const val = (parseFloat(inp.value) || 0) + parseInt(b.dataset.d, 10);
    inp.value = val; n[k + "_c"] = String(val); n.t = Date.now(); persist(); meter(k);
  });
  $("#nBack").onclick = () => go("npcs");
  $("#nDel").onclick = () => { if (confirm(`Excluir "${npcName(n)}"?`)) { DB.npcs = DB.npcs.filter(x => x !== n); persist(true); go("npcs"); } };
  $("#nDup").onclick = () => { const c = JSON.parse(JSON.stringify(n)); c.id = uid(); c.t = Date.now(); if (c.name) c.name += " (cópia)"; DB.npcs.push(c); persist(true); go("npcs/" + c.id); toast("NPC duplicado"); };
  // foto
  const pin = $("#photoIn");
  $("#photo").addEventListener("click", ev => { if (ev.target.id !== "photoX") pin.click(); });
  const px = $("#photoX"); if (px) px.onclick = () => { n.foto = ""; persist(true); renderNPCs(n.id); };
  pin.onchange = () => {
    const f = pin.files[0]; if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const w = 360, h = Math.round(w * 4 / 3), cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const c = cv.getContext("2d"), r = Math.max(w / img.width, h / img.height);
      c.drawImage(img, (w - img.width * r) / 2, (h - img.height * r) / 2, img.width * r, img.height * r);
      n.foto = cv.toDataURL("image/jpeg", .8); URL.revokeObjectURL(url); persist(true); renderNPCs(n.id);
    };
    img.src = url;
  };
}

/* ===================== FICHAS (links) ===================== */
function normUrl(s) {
  s = (s || "").trim(); if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : null; } catch (e) { return null; }
}
function renderLinks() {
  view.innerHTML = `
    <div class="head">
      <div class="ghost" aria-hidden="true">agentes</div>
      <div class="kicker">Arquivo · Agentes</div>
      <h1 class="h1">Fichas dos Jogadores</h1>
      <p class="lead">Cole o link da ficha (Cris, Ordem Paranormal RPG e afins) e dê um nome. Ele vira um botão que abre a ficha em outra aba.</p>
    </div>
    <div class="addlink">
      <input class="inp" id="lName" placeholder="Nome do personagem / jogador" maxlength="60">
      <input class="inp" id="lUrl" placeholder="Cole o link da ficha aqui" inputmode="url">
      <button class="btn" id="lAdd">${ic("plus")} Adicionar</button>
    </div>
    <div class="links" id="links"></div>`;
  const draw = () => {
    $("#links").innerHTML = DB.links.length ? DB.links.map(l => {
      let host = ""; try { host = new URL(l.url).hostname.replace(/^www\./, ""); } catch (e) {}
      return `<div class="lk">
        <a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="Abrir ficha">
          <span class="ph">${esc((l.name || "?")[0].toUpperCase())}</span>
          <span style="min-width:0"><b>${esc(l.name)}</b><small>${esc(host)}</small></span>
        </a>
        <div class="acts">
          <button data-ren="${l.id}" title="Editar" aria-label="Editar ${esc(l.name)}">${ic("edit")}</button>
          <button data-rm="${l.id}" title="Remover" aria-label="Remover ${esc(l.name)}">${ic("trash")}</button>
        </div></div>`;
    }).join("") : `<div class="empty" style="grid-column:1/-1">Nenhum link ainda. Cole o primeiro acima.</div>`;
  };
  draw();
  const add = () => {
    const name = $("#lName").value.trim(), url = normUrl($("#lUrl").value);
    if (!name) { toast("Dê um nome para o botão."); $("#lName").focus(); return; }
    if (!url) { toast("Link inválido. Cole um endereço http(s)."); $("#lUrl").focus(); return; }
    DB.links.push({ id: uid(), name, url }); persist(true);
    $("#lName").value = ""; $("#lUrl").value = ""; draw(); $("#lName").focus();
  };
  $("#lAdd").onclick = add;
  [$("#lName"), $("#lUrl")].forEach(i => i.addEventListener("keydown", ev => { if (ev.key === "Enter") add(); }));
  $("#links").onclick = ev => {
    const r = ev.target.closest("[data-rm]"), e = ev.target.closest("[data-ren]");
    if (r) { const l = DB.links.find(x => x.id === r.dataset.rm); if (l && confirm(`Remover "${l.name}"?`)) { DB.links = DB.links.filter(x => x !== l); persist(true); draw(); } }
    if (e) {
      const l = DB.links.find(x => x.id === e.dataset.ren); if (!l) return;
      const nm = prompt("Nome:", l.name); if (nm === null) return;
      const nu = prompt("Link:", l.url); if (nu === null) return;
      const u = normUrl(nu); if (!nm.trim() || !u) { toast("Nome ou link inválido."); return; }
      l.name = nm.trim(); l.url = u; persist(true); draw();
    }
  };
}

/* ===================== backup ===================== */
const pop = $("#menuPop");
$("#bMenu").innerHTML = ic("menu") + "<span>Backup</span>";
function closeMenu() { pop.hidden = true; }
$("#bMenu").onclick = ev => { ev.stopPropagation(); pop.hidden = !pop.hidden; };
document.addEventListener("click", ev => { if (!ev.target.closest(".menu")) closeMenu(); });
$("#bExport").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(DB, null, 1)], { type: "application/json" }));
  a.download = `mesa-do-mestre-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  closeMenu(); toast("Backup exportado");
};
$("#bImport").onclick = () => $("#fileImport").click();
$("#fileImport").onchange = ev => {
  const f = ev.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || typeof d !== "object") throw 0;
      if (!confirm("Importar substitui os dados atuais deste navegador. Continuar?")) return;
      DB = { threats: Array.isArray(d.threats) ? d.threats.filter(t => EL[t.kind]) : [], npcs: d.npcs || [], links: d.links || [] };
      persist(true); closeMenu(); route(); toast("Backup importado");
    } catch (e) { toast("Arquivo de backup inválido."); }
  };
  r.readAsText(f); ev.target.value = "";
};

route();
})();
