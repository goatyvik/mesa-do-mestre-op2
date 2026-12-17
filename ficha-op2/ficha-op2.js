/* Ficha · Ordem Paranormal RPG II (fase experimental) — JS puro, dados no localStorage */
(() => {
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const KEY = "opmestre.op2.v1";

/* ===================== regras ===================== */
const DICE = [
  { d: 4,  n: "Destreinado" },
  { d: 6,  n: "Treinado" },
  { d: 8,  n: "Especialista" },
  { d: 10, n: "Mestre" },
  { d: 12, n: "Grão-mestre" }
];
const ATTRS = [
  { k: "fisico", n: "Físico", img: "img/fisico.png" },
  { k: "mente",  n: "Mente",  img: "img/mente.png" },
  { k: "emocao", n: "Emoção", img: "img/emocao.png" }
];
const ATTR = Object.fromEntries(ATTRS.map(a => [a.k, a]));
/* Lista de perícias (README2). Para mudar a lista, edite só este array. */
const SKILLS = [
  ["Acrobacia","fisico"],["Atletismo","fisico"],["Crime","fisico"],["Furtividade","fisico"],["Luta","fisico"],["Máquinas","fisico"],["Pontaria","fisico"],["Vigor","fisico"],
  ["Aptidão","mente"],["Artes","mente"],["Atualidades","mente"],["Burocracia","mente"],["Ciências Exatas","mente"],["Ciências Humanas","mente"],["Medicina","mente"],["Ocultismo","mente"],["Percepção","mente"],["Pesquisar","mente"],["Sobrevivência","mente"],["Tecnologia","mente"],
  ["Animais","emocao"],["Disciplina","emocao"],["Enganação","emocao"],["Intimidar","emocao"],["Intuição","emocao"],["Persuasão","emocao"]
].map(([n, a]) => ({ k: n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "_"), n, a }));
const SK = Object.fromEntries(SKILLS.map(s => [s.k, s]));

const validDie = v => DICE.some(x => x.d === v) ? v : 4;
const dieName = d => (DICE.find(x => x.d === d) || {}).n || "";

/* ===================== dados ===================== */
function blank(name) {
  const attrs = {}, skills = {};
  ATTRS.forEach(a => attrs[a.k] = 4);
  SKILLS.forEach(s => skills[s.k] = 4);
  return { id: uid(), name: name || "", perfil: "", ocupacao: "", nivel: "", nex: "",
    pvAtual: "", pvTotal: "", pdAtual: "", pdTotal: "", aptNome: "",
    attrs, skills, habs: ["", "", "", "", ""], portrait: "", t: Date.now() };
}
function norm(c) {
  const b = blank();
  const o = Object.assign(b, c || {});
  o.id = o.id || uid();
  o.attrs = Object.assign(b.attrs, (c && c.attrs) || {});
  o.skills = Object.assign(b.skills, (c && c.skills) || {});
  ATTRS.forEach(a => o.attrs[a.k] = validDie(+o.attrs[a.k]));
  SKILLS.forEach(s => o.skills[s.k] = validDie(+o.skills[s.k]));
  o.habs = Array.from({ length: 5 }, (_, i) => String((c && c.habs && c.habs[i]) || ""));
  return o;
}
let DB = { chars: [], cur: null, dt: 7 };
try {
  const raw = JSON.parse(localStorage.getItem(KEY) || "null");
  if (raw && Array.isArray(raw.chars)) { DB.chars = raw.chars.map(norm); DB.cur = raw.cur; DB.dt = +raw.dt || 7; }
} catch (e) { /* começa vazio */ }
if (!DB.chars.length) { const c = blank(); DB.chars.push(c); DB.cur = c.id; }
if (!DB.chars.some(c => c.id === DB.cur)) DB.cur = DB.chars[0].id;
const cur = () => DB.chars.find(c => c.id === DB.cur);

let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200);
}
let saveT;
function persist(now) {
  const run = () => {
    try { localStorage.setItem(KEY, JSON.stringify(DB)); return true; }
    catch (e) { toast("Não foi possível salvar (armazenamento cheio). Use uma imagem menor ou exporte um backup."); return false; }
  };
  clearTimeout(saveT);
  if (now) return run();
  saveT = setTimeout(run, 250);
  return true;
}
window.addEventListener("pagehide", () => persist(true));

/* ===================== dado (svg) ===================== */
const SHAPE = {
  4:  '<polygon points="20,3 38,35 2,35"/>',
  6:  '<rect x="4" y="4" width="32" height="32" rx="4"/>',
  8:  '<polygon points="20,1 39,20 20,39 1,20"/>',
  10: '<polygon points="20,1 38,16 20,39 2,16"/>',
  12: '<polygon points="20,2 38,15 31,38 9,38 2,15"/>'
};
function dieSvg(sides, label, cls = "") {
  const ty = sides === 4 ? 31 : sides === 10 ? 25 : 26;
  const fs = String(label).length > 1 ? 15 : 18;
  return `<svg class="die ${cls}" viewBox="0 0 40 40" aria-hidden="true"><g class="sh">${SHAPE[sides]}</g><text x="20" y="${ty}" font-size="${fs}">${esc(label)}</text></svg>`;
}

/* ===================== render da ficha ===================== */
const wrap = $("#sheetWrap");

function skillRow(s) {
  const a = ATTR[s.a];
  return `<li class="sk" data-sk="${s.k}">
    <button class="nm" data-roll="s:${s.k}" title="Rolar ${esc(s.n)}">${esc(s.n)}</button>
    ${s.k === "aptidao" ? `<input class="apt" data-f="aptNome" placeholder="especifique (ex.: Folclore)" maxlength="40" aria-label="Nome da aptidão">` : ""}
    <span class="dd">
      <button class="pick" data-pick="s:${s.k}" aria-label="Escolher dado de ${esc(s.n)}" title="Mudar dado"><i></i></button>
      <button class="db" data-roll="s:${s.k}" data-slot="s:${s.k}" aria-label="Rolar ${esc(s.n)}"></button>
    </span>
    <span class="pl">+</span>
    <button class="db ro" data-roll="s:${s.k}" data-slot="a:${s.a}" tabindex="-1" aria-label="Dado de ${a.n}"></button>
    <span class="al">${a.n}</span>
  </li>`;
}

function render() {
  const c = cur();
  const groups = ATTRS.map(a => `
    <div class="grp">
      <div class="gh"><img src="${a.img}" alt="${a.n}"><span class="ga">atributo-base</span></div>
      <ul class="sks">${SKILLS.filter(s => s.a === a.k).map(skillRow).join("")}</ul>
    </div>`).join("");
  wrap.innerHTML = `
  <article class="paper" id="paper">
    <div class="p-top">
      <label class="nome"><span>Nome:</span><input data-f="name" maxlength="60" placeholder="Nome do personagem" autocomplete="off"></label>
      <img class="logo" src="img/logo.png" alt="Ordem Paranormal RPG II">
    </div>

    <div class="p-grid">
      <section class="col-l">
        <img class="ban" src="img/atributos.png" alt="Atributos">
        <ul class="attrs">
          ${ATTRS.map(a => `<li>
            <button class="an" data-roll="a:${a.k}" title="Rolar ${a.n}"><img src="${a.img}" alt="${a.n}"></button>
            <span class="dd big">
              <button class="pick" data-pick="a:${a.k}" aria-label="Escolher dado de ${a.n}" title="Mudar dado"><i></i></button>
              <button class="db" data-roll="a:${a.k}" data-slot="a:${a.k}" aria-label="Rolar ${a.n}"></button>
            </span>
          </li>`).join("")}
        </ul>

        <label class="op2fld"><img src="img/perfil.png" alt="Perfil"><input data-f="perfil" maxlength="40" autocomplete="off"></label>
        <label class="op2fld"><img src="img/ocupacao.png" alt="Ocupação"><input data-f="ocupacao" maxlength="40" autocomplete="off"></label>
        <div class="two">
          <label class="box"><img src="img/nivel.png" alt="Nível"><input data-f="nivel" inputmode="numeric" maxlength="3" autocomplete="off"></label>
          <label class="box"><img src="img/nex.png" alt="NEX"><input data-f="nex" maxlength="5" autocomplete="off" placeholder="%"></label>
        </div>
        <div class="two">
          <div class="box stat"><img src="img/pv.png" alt="PV"><div class="st"><input data-f="pvAtual" inputmode="numeric" aria-label="PV atual"><span>/</span><input data-f="pvTotal" inputmode="numeric" aria-label="PV total"></div><small>atual / total</small></div>
          <div class="box stat"><img src="img/pd.png" alt="PD"><div class="st"><input data-f="pdAtual" inputmode="numeric" aria-label="PD atual"><span>/</span><input data-f="pdTotal" inputmode="numeric" aria-label="PD total"></div><small>atual / total</small></div>
        </div>
      </section>

      <section class="col-m">
        <div class="portrait" id="portrait" tabindex="0" role="button" aria-label="Enviar imagem do personagem">
          <div class="ph"><b>Imagem do personagem</b><span>Toque, clique ou arraste uma imagem aqui</span></div>
          <img id="pImg" alt="" hidden>
        </div>
        <p class="tip"><b>Dica:</b> use uma imagem <u>sem fundo</u> (PNG transparente) para o personagem se encaixar melhor na ficha.</p>
        <div class="pbtns">
          <button class="ib" id="pUp">Enviar imagem</button>
          <button class="ib danger" id="pRm" hidden>Remover</button>
        </div>
        <input type="file" id="pFile" accept="image/*" hidden>
      </section>

      <section class="col-r">
        <img class="ban r" src="img/pericias.png" alt="Perícias">
        <p class="hint">Clique no nome ou no dado para rolar (dado da perícia + dado do atributo). O botão <i class="ch"></i> acima de cada dado muda o dado.</p>
        ${groups}
      </section>
    </div>

    <img class="ban hab" src="img/habilidades.png" alt="Habilidades">
    <div class="habs">${c.habs.map((_, i) => `<textarea data-h="${i}" aria-label="Habilidades coluna ${i + 1}" rows="8"></textarea>`).join("")}</div>
  </article>`;
  // preencher valores
  wrap.querySelectorAll("[data-f]").forEach(el => el.value = c[el.dataset.f] || "");
  wrap.querySelectorAll("[data-h]").forEach(el => el.value = c.habs[+el.dataset.h] || "");
  refreshDice(); refreshPortrait();
}

function slotVal(key) {
  const c = cur(), [t, k] = key.split(":");
  return t === "a" ? c.attrs[k] : c.skills[k];
}
function refreshDice() {
  wrap.querySelectorAll("[data-slot]").forEach(el => {
    const d = slotVal(el.dataset.slot);
    el.innerHTML = dieSvg(d, d);
    el.title = `d${d} · ${dieName(d)}`;
  });
}
function refreshSelect() {
  const sel = $("#selChar");
  sel.innerHTML = DB.chars.map(c => `<option value="${c.id}">${esc(c.name || "Sem nome")}</option>`).join("");
  sel.value = DB.cur;
}

/* ===================== edição ===================== */
wrap.addEventListener("input", e => {
  const el = e.target, c = cur();
  if (el.dataset.f) {
    c[el.dataset.f] = el.value; c.t = Date.now();
    if (el.dataset.f === "name") refreshSelect();
    persist();
  } else if (el.dataset.h) {
    c.habs[+el.dataset.h] = el.value; persist();
  }
});

/* ===================== seletor de dado ===================== */
const pk = $("#pk"), pkBack = $("#pkBack");
let pkFor = null, pkAnchor = null;
function openPick(key, anchor) {
  const c = cur(), [t, k] = key.split(":");
  pkFor = key; pkAnchor = anchor;
  const name = t === "a" ? ATTR[k].n : SK[k].n;
  $("#pkT").textContent = name;
  const d0 = slotVal(key);
  $("#pkL").innerHTML = DICE.map(x => `<button role="option" class="pk-i${x.d === d0 ? " on" : ""}" data-d="${x.d}" aria-selected="${x.d === d0}">
      ${dieSvg(x.d, x.d)}<span><b>d${x.d}</b><small>${x.n}</small></span></button>`).join("");
  pk.hidden = false; pkBack.hidden = false;
  position();
  requestAnimationFrame(() => { pk.classList.add("open"); pkBack.classList.add("open"); });
  anchor.setAttribute("aria-expanded", "true");
  const on = $("#pkL .on"); if (on) on.focus({ preventScroll: true });
}
function position() {
  if (matchMedia("(max-width:640px)").matches) { pk.style.left = pk.style.top = ""; pk.classList.add("sheet"); return; }
  pk.classList.remove("sheet");
  const r = pkAnchor.getBoundingClientRect(), w = 230;
  const h = pk.offsetHeight || 330;
  let left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  let top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  pk.style.left = left + "px"; pk.style.top = top + "px";
}
function closePick() {
  if (pk.hidden) return;
  pk.classList.remove("open"); pkBack.classList.remove("open");
  if (pkAnchor) pkAnchor.setAttribute("aria-expanded", "false");
  const a = pkAnchor; pkFor = null;
  setTimeout(() => { if (!pkFor) { pk.hidden = true; pkBack.hidden = true; } }, 220);
  if (a) a.focus({ preventScroll: true });
}
$("#pkL").addEventListener("click", e => {
  const b = e.target.closest(".pk-i"); if (!b || !pkFor) return;
  const c = cur(), [t, k] = pkFor.split(":"), d = +b.dataset.d;
  (t === "a" ? c.attrs : c.skills)[k] = d;
  persist(); refreshDice(); closePick();
});
$("#pkX").addEventListener("click", closePick);
pkBack.addEventListener("click", closePick);
addEventListener("keydown", e => { if (e.key === "Escape") closePick(); });
addEventListener("resize", () => { if (!pk.hidden) position(); });
addEventListener("scroll", () => { if (!pk.hidden && !pk.classList.contains("sheet")) closePick(); }, { passive: true });

/* ===================== rolagem ===================== */
const dtEl = $("#dt");
dtEl.value = DB.dt;
const getDT = () => Math.max(1, Math.min(99, parseInt(dtEl.value, 10) || 7));
function setDT(v) { dtEl.value = Math.max(1, Math.min(99, v)); DB.dt = +dtEl.value; persist(); if (last) showRoll(last, false); }
dtEl.addEventListener("input", () => { DB.dt = getDT(); persist(); if (last) showRoll(last, false); });
$("#dtM").addEventListener("click", () => setDT(getDT() - 1));
$("#dtP").addEventListener("click", () => setDT(getDT() + 1));

const rnd = n => {
  if (window.crypto && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return 1 + a[0] % n; }
  return 1 + Math.floor(Math.random() * n);
};
let last = null; const hist = [];

function roll(key) {
  const c = cur(), [t, k] = key.split(":");
  let parts, label;
  if (t === "a") {
    label = ATTR[k].n;
    parts = [{ src: ATTR[k].n, d: c.attrs[k] }];
  } else {
    const s = SK[k];
    label = s.k === "aptidao" && c.aptNome ? `Aptidão (${c.aptNome})` : s.n;
    parts = [{ src: ATTR[s.a].n, d: c.attrs[s.a] }, { src: s.n, d: c.skills[k] }];
  }
  parts.forEach(p => p.v = rnd(p.d));
  const sum = parts.reduce((a, p) => a + p.v, 0);
  const two = parts.length === 2;
  const crit = two && parts[0].v === parts[1].v && parts[0].v >= 6;
  const fumble = two && parts[0].v === 1 && parts[1].v === 1;
  last = { label, parts, sum, crit, fumble, dt: null, id: uid() };
  hist.unshift(last); if (hist.length > 10) hist.pop();
  showRoll(last, true); drawHist();
}
function verdict(r) {
  const dt = getDT();
  if (r.fumble) return { cls: "bad", txt: "Falha crítica" };
  if (r.crit) return { cls: "crit", txt: "Sucesso crítico" };
  return sumOK(r, dt) ? { cls: "ok", txt: "Passou" } : { cls: "bad", txt: "Falhou" };
}
const sumOK = (r, dt) => r.sum >= dt;
function showRoll(r, anim) {
  const v = verdict(r), dt = getDT();
  const expr = r.parts.map(p => `1d${p.d}`).join(" + ");
  $("#dkRes").innerHTML = `
    <div class="rl ${anim ? "pop" : ""}">
      <div class="rn"><b>${esc(r.label)}</b><small>${expr}</small></div>
      <div class="rd">${r.parts.map((p, i) => `${i ? '<span class="op">+</span>' : ""}<span class="rdi" title="${esc(p.src)} · d${p.d}">${dieSvg(p.d, p.v, "res")}<small>${esc(p.src)}</small></span>`).join("")}
        <span class="op">=</span><span class="sum">${r.sum}</span></div>
      <div class="vd ${v.cls}"><b>${v.txt}</b><small>contra DT ${dt}</small></div>
    </div>`;
}
function drawHist() {
  const h = $("#his");
  h.innerHTML = hist.map(r => {
    const v = verdict(r);
    return `<div class="hi"><b>${esc(r.label)}</b><span>${r.parts.map(p => `${p.v} <small>d${p.d}</small>`).join(" + ")} = <em>${r.sum}</em></span><i class="${v.cls}">${v.txt}</i></div>`;
  }).join("") || '<div class="hi"><span>Sem rolagens ainda.</span></div>';
}
$("#hisB").addEventListener("click", e => {
  const h = $("#his"), open = h.hidden; h.hidden = !open;
  e.currentTarget.setAttribute("aria-expanded", String(open)); drawHist();
});

/* cliques gerais na ficha */
wrap.addEventListener("click", e => {
  const p = e.target.closest("[data-pick]");
  if (p) { openPick(p.dataset.pick, p); return; }
  const r = e.target.closest("[data-roll]");
  if (r) roll(r.dataset.roll);
});

/* ===================== retrato ===================== */
function refreshPortrait() {
  const c = cur(), img = $("#pImg"), box = $("#portrait");
  if (c.portrait) { img.src = c.portrait; img.hidden = false; box.classList.add("has"); }
  else { img.removeAttribute("src"); img.hidden = true; box.classList.remove("has"); }
  $("#pRm").hidden = !c.portrait;
  $("#pUp").textContent = c.portrait ? "Trocar imagem" : "Enviar imagem";
}
function loadImage(file) {
  if (!file || !/^image\//.test(file.type)) { toast("Escolha um arquivo de imagem (PNG, JPG, WebP…)."); return; }
  const url = URL.createObjectURL(file), im = new Image();
  im.onload = () => {
    try {
      const MAX = 1200, sc = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight));
      const w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc));
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0, w, h);
      let alpha = false;
      try {
        const d = cx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { alpha = true; break; }
      } catch (e) { alpha = /png|webp|gif|svg/.test(file.type); }
      const data = alpha ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.85);
      const c = cur(), old = c.portrait; c.portrait = data;
      if (persist(true)) { refreshPortrait(); toast(alpha ? "Imagem adicionada." : "Imagem adicionada. Dica: uma imagem sem fundo (PNG) fica melhor."); }
      else { c.portrait = old; refreshPortrait(); }
    } catch (e) { toast("Não foi possível processar essa imagem."); }
    URL.revokeObjectURL(url);
  };
  im.onerror = () => { URL.revokeObjectURL(url); toast("Não foi possível ler essa imagem."); };
  im.src = url;
}
wrap.addEventListener("click", e => {
  if (e.target.closest("#pUp") || (e.target.closest("#portrait") && !cur().portrait)) $("#pFile").click();
  else if (e.target.closest("#portrait")) $("#pFile").click();
  if (e.target.closest("#pRm")) { cur().portrait = ""; persist(true); refreshPortrait(); }
});
wrap.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.id === "portrait") { e.preventDefault(); $("#pFile").click(); } });
wrap.addEventListener("change", e => { if (e.target.id === "pFile") { loadImage(e.target.files[0]); e.target.value = ""; } });
["dragenter", "dragover"].forEach(ev => wrap.addEventListener(ev, e => { const p = e.target.closest("#portrait"); if (p) { e.preventDefault(); p.classList.add("drag"); } }));
["dragleave", "drop"].forEach(ev => wrap.addEventListener(ev, e => { const p = e.target.closest("#portrait"); if (p) { p.classList.remove("drag"); if (ev === "drop") { e.preventDefault(); loadImage(e.dataTransfer.files[0]); } } }));

/* ===================== personagens ===================== */
function select(id) { DB.cur = id; persist(true); refreshSelect(); render(); last = null; $("#dkRes").innerHTML = '<span class="dk-empty">Clique em um atributo ou perícia para rolar.</span>'; }
$("#selChar").addEventListener("change", e => select(e.target.value));
$("#bNew").addEventListener("click", () => { const c = blank(); DB.chars.push(c); select(c.id); toast("Nova ficha criada."); });
$("#bDup").addEventListener("click", () => {
  const c = JSON.parse(JSON.stringify(cur())); c.id = uid(); c.name = (c.name || "Sem nome") + " (cópia)"; c.t = Date.now();
  DB.chars.push(norm(c)); select(c.id); toast("Ficha duplicada.");
});
$("#bDel").addEventListener("click", () => {
  const c = cur();
  if (!confirm(`Excluir a ficha "${c.name || "Sem nome"}"? Isso não pode ser desfeito.`)) return;
  DB.chars = DB.chars.filter(x => x.id !== c.id);
  if (!DB.chars.length) DB.chars.push(blank());
  select(DB.chars[0].id); toast("Ficha excluída.");
});
$("#bExp").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ app: "op2-fichas", v: 1, chars: DB.chars }, null, 1)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = "fichas-ordem-paranormal-2.json"; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast("Backup exportado.");
});
$("#bImp").addEventListener("click", () => $("#fImp").click());
$("#fImp").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    const list = Array.isArray(j) ? j : Array.isArray(j.chars) ? j.chars : [j];
    if (!list.length || typeof list[0] !== "object") throw 0;
    let first = null;
    list.forEach(x => {
      const c = norm(x);
      if (DB.chars.some(y => y.id === c.id)) c.id = uid();
      DB.chars.push(c); first = first || c;
    });
    // remove a ficha vazia inicial, se ainda intocada
    if (DB.chars.length > list.length) {
      const empties = DB.chars.filter(c => !c.name && !c.portrait && !c.perfil && !c.ocupacao && !c.habs.some(Boolean));
      if (empties.length === 1 && DB.chars.length > 1 && !list.includes(empties[0])) DB.chars = DB.chars.filter(c => c !== empties[0]);
    }
    select(first.id); toast(`${list.length} ficha(s) importada(s).`);
  } catch (err) { toast("Arquivo inválido. Use um backup exportado por esta página."); }
});

/* ===================== início ===================== */
refreshSelect(); render(); drawHist();
})();
