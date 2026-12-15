import * as api from "./api.js";
import { connectRealtime } from "./realtime.js";
import { Board } from "./board.js?v=2";
import { Banner, Cinematic } from "./overlays.js";
import { REC } from "../config.js";

/* ===================== utilidades ===================== */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ROLE = { master: "Mestre", player: "Jogador", spectator: "Espectador" };
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); }
function throttle(fn, ms) { let last = 0, tm; return (...a) => { const n = performance.now(), w = ms - (n - last); clearTimeout(tm); if (w <= 0) { last = n; fn(...a); } else tm = setTimeout(() => { last = performance.now(); fn(...a); }, w); }; }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
const fail = e => { console.error(e); toast(e?.message || "Algo deu errado"); };

/* ===================== estado ===================== */
const S = {
  user: null, session: null, role: null, members: [], online: new Set(),
  scenes: [], scene: null, cinematics: [], tokens: [], rt: null, loaded: false,
  curSceneId: null, sceneTok: 0, lastView: null, tab: "scenes", clockOffset: 0, pongs: {}
};
const isMaster = () => S.role === "master";

const board = new Board($("#cv"), {
  onSelect: t => { if (isMaster() && S.tab === "tokens") renderPanel(); },
  onCamera: () => { if (isMaster()) sendCamera(); },
  onTokenDrag: (id, x, y) => { if (isMaster()) sendDrag(id, x, y); },
  onTokenMove: onTokenMove,
  onTokenResize: onTokenResize
});
const banner = new Banner($("#banner"));
const cine = new Cinematic($("#cine"), {
  isMaster, send: (ev, p) => S.rt?.sendCtl(ev, p), now: () => Date.now() + S.clockOffset,
  onState: () => { if (isMaster() && S.tab === "cine") renderPanel(); }
});

/* ===================== lobby ===================== */
const lobbyMsg = m => { const el = $("#lobbyMsg"); el.hidden = !m; el.textContent = m || ""; };
const savedName = () => localStorage.getItem("opmestre.vtt.name") || "";

async function boot() {
  const code = location.hash.replace("#", "").trim();
  if (/^[A-Za-z0-9]{6}$/.test(code)) $("#fJoin [name=code]").value = code.toUpperCase();
  $("#fCreate [name=who]").value = $("#fJoin [name=who]").value = savedName();
  try { S.user = await api.ensureAuth(); await renderMine(); }
  catch (e) { lobbyMsg("Não foi possível conectar ao Supabase: " + e.message); }
}

async function renderMine() {
  const list = await api.mySessions().catch(() => []);
  $("#mineSec").hidden = !list.length;
  $("#mine").innerHTML = list.map(s => `
    <div class="row"><button class="open" data-enter="${s.id}">
      <span><b>${esc(s.name)}</b><small>Código ${esc(s.code)} · <span class="role">${ROLE[s.role]}</span></small></span>
    </button></div>`).join("");
}
$("#mine").addEventListener("click", e => { const b = e.target.closest("[data-enter]"); if (b) enter(b.dataset.enter).catch(fail); });

async function submitLobby(e, fn) {
  e.preventDefault(); lobbyMsg("");
  const f = e.target, btn = f.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    const who = f.elements.who.value.trim(); localStorage.setItem("opmestre.vtt.name", who);
    const s = await fn(f, who); await enter(s.id);
  } catch (err) { lobbyMsg(err.message); } finally { btn.disabled = false; }
}
$("#fCreate").onsubmit = e => submitLobby(e, (f, who) => api.createSession(f.elements.name.value.trim(), who));
$("#fJoin").onsubmit = e => submitLobby(e, (f, who) => api.joinSession(f.elements.code.value, who));

/* ===================== entrar / sair da mesa ===================== */
async function enter(id) {
  S.loaded = false; S.curSceneId = null; S.scenes = []; S.cinematics = []; S.tokens = []; S.online = new Set();
  await loadCore(id);
  $("#lobby").hidden = true; $("#table").hidden = false; $("#tblInfo").hidden = false;
  document.body.classList.add("in-table"); board.resize();
  S.rt = connectRealtime(id, S.user, {
    onStatus: s => { $("#netDot").className = "dot " + s; },
    onResync: () => { if (S.loaded) loadAll(true).catch(fail); },
    onSession, onMember, onScene, onToken, onCtl, onPres,
    onPresence: ids => { const grew = [...ids].some(i => !S.online.has(i)); S.online = new Set(ids); renderPresence(); if (grew && isMaster()) sendCamera(true); }
  });
  await loadAll(false);
  S.loaded = true;
  syncClock(); S.clockTimer = setInterval(syncClock, 60000);
}

async function loadCore(id) {
  const [session, members] = await Promise.all([api.getSession(id), api.getMembers(id)]);
  S.session = session; S.members = members; S.lastView = session.camera;
  const me = members.find(m => m.user_id === S.user.id);
  if (!me) throw new Error("Você não participa desta mesa.");
  setRole(me.role);
}

function setRole(role) {
  S.role = role; board.role = role; board.userId = S.user.id;
  document.body.classList.toggle("is-master", role === "master");
  if (role === "master") board.follow = false;
  const b = $("#roleBadge"); b.textContent = ROLE[role]; b.className = "badge " + role;
  $("#viewTag").textContent = "Visão do " + ROLE[role];
  $("#codeBtn").textContent = S.session.code;
  $("#panel").hidden = !(role === "master" && !$("#panel").dataset.closed);
  updateFollowBtn(); renderPresence();
  if (role === "master") renderPanel();
}

async function loadAll(resync) {
  await loadCore(S.session.id);
  if (isMaster()) [S.scenes, S.cinematics] = await Promise.all([api.getScenes(S.session.id), api.getCinematics(S.session.id)]);
  await openScene(S.session.active_scene_id, { silent: resync && S.curSceneId === S.session.active_scene_id, force: true });
  renderPanel();
}

function leave() {
  clearInterval(S.clockTimer); S.rt?.leave(); S.rt = null; cine.close(); banner.cancel();
  board.setScene(null, []); S.session = null; S.loaded = false;
  $("#table").hidden = true; $("#tblInfo").hidden = true; $("#lobby").hidden = false;
  document.body.classList.remove("in-table", "is-master"); history.replaceState(null, "", location.pathname);
  renderMine();
}
$("#leaveBtn").onclick = () => { if (confirm("Sair da mesa? Você pode voltar depois com o código.")) leave(); };

/* ===================== cena (com banner) ===================== */
async function openScene(id, { silent = false, force = false } = {}) {
  if (!force && id === S.curSceneId) return;
  const tok = ++S.sceneTok; S.curSceneId = id;
  if (!id) { S.scene = null; S.tokens = []; await board.setScene(null, []); return; }
  let scene = (isMaster() && S.scenes.find(s => s.id === id)) || await api.getScene(id);
  if (!scene) { await sleep(400); scene = await api.getScene(id); }
  if (tok !== S.sceneTok) return;
  if (!scene) { toast("Não foi possível abrir a cena."); return; }
  S.scene = scene;
  const bn = !silent && scene.banner_url ? await banner.show(scene.banner_url) : null;   // aparece ao abrir a cena
  try {
    const tokens = await api.getTokens(id);
    if (tok !== S.sceneTok) { await bn?.hide(0); return; }
    S.tokens = tokens;
    await board.setScene(scene, tokens, silent);                                         // espera mapa + imagens
    if (!isMaster() && board.follow && S.lastView) board.applyView(S.lastView, true);
    if (isMaster() && !silent) { sendCamera(true); persistCamera(); }
  } finally { await bn?.hide(); }                                                         // some quando termina de carregar
  renderPanel();
}

async function switchScene(id) {
  if (id === S.session.active_scene_id) return;
  try {
    await api.patchSession(S.session.id, { active_scene_id: id });
    S.session.active_scene_id = id; await openScene(id);
  } catch (e) { fail(e); }
}

/* ===================== handlers de Realtime ===================== */
function onSession(row) {
  const prev = S.session; S.session = { ...prev, ...row };
  if (row.active_scene_id !== prev.active_scene_id) openScene(row.active_scene_id).catch(fail);
  if (row.name !== prev.name) renderPanel();
}
function onMember(evt, n, o) {
  if (evt === "DELETE") {
    if (o?.session_id !== S.session.id) return;
    if (o.user_id === S.user.id) { toast("Você foi removido da mesa."); leave(); return; }
    S.members = S.members.filter(m => m.user_id !== o.user_id);
  } else {
    const i = S.members.findIndex(m => m.user_id === n.user_id);
    if (i >= 0) S.members[i] = n; else S.members.push(n);
    if (n.user_id === S.user.id && n.role !== S.role) { setRole(n.role); toast("Seu papel agora é: " + ROLE[n.role]); }
  }
  renderPresence(); if (isMaster()) renderPanel();
}
function onScene(evt, n, o) {
  if (isMaster()) {
    if (evt === "DELETE") S.scenes = S.scenes.filter(s => s.id !== o.id);
    else { const i = S.scenes.findIndex(s => s.id === n.id); if (i >= 0) S.scenes[i] = n; else S.scenes.push(n); S.scenes.sort((a, b) => a.position - b.position); }
    renderPanel();
  }
  if (evt === "UPDATE" && n.id === S.scene?.id) { S.scene = n; board.patchScene(n); }
}
function onToken(evt, n, o) {
  if (evt === "DELETE") { if (board.tokens.has(o.id)) board.removeToken(o.id); S.tokens = S.tokens.filter(t => t.id !== o.id); }
  else if (n.scene_id === S.scene?.id) {
    board.clearRemoteDrag(n.id); board.upsertToken(n);
    const i = S.tokens.findIndex(t => t.id === n.id); if (i >= 0) S.tokens[i] = n; else S.tokens.push(n);
  } else return;
  if (isMaster()) renderPanel();
}
function onCtl(ev, p) {
  if (ev === "camera") { S.lastView = p; if (!isMaster() && board.follow) board.applyView(p); }
  else if (ev === "drag") board.setRemoteDrag(p.id, p.x, p.y);
  else if (ev === "dragend") { const t = board.tokens.get(p.id); if (t) board.upsertToken({ ...t, x: p.x, y: p.y }); board.clearRemoteDrag(p.id); }
  else if (ev === "token:hide") board.removeToken(p.id);
  else if (ev === "clock:pong") { if (p.to === S.user.id) S.pongs[p.t0]?.(p); }
  else if (ev.startsWith("cinematic:")) cine.handle(ev, p);
}
function onPres(ev, p) { if (ev === "clock:ping" && isMaster()) S.rt?.sendCtl("clock:pong", { to: p.id, t0: p.t0, tm: Date.now() }); }

/* ===================== câmera / arrasto (Mestre → todos) ===================== */
const sendCamNow = () => S.rt?.sendCtl("camera", board.getView());
const sendCamThrottled = throttle(sendCamNow, 70);
const persistCamera = debounce(() => { if (isMaster() && S.session) api.patchSession(S.session.id, { camera: board.getView() }).catch(() => {}); }, 1500);
function sendCamera(now) { if (now) sendCamNow(); else sendCamThrottled(); persistCamera(); }
const sendDrag = throttle((id, x, y) => S.rt?.sendCtl("drag", { id, x, y }), 50);

async function onTokenResize(id, grid_w, grid_h, old) {
  board.upsertToken({ ...old, grid_w, grid_h });                         // otimista
  try {
    await api.patchToken(id, { grid_w, grid_h });
    const t = S.tokens.find(x => x.id === id); if (t) Object.assign(t, { grid_w, grid_h });
    if (S.tab === "tokens") renderPanel();
  } catch (e) { board.upsertToken(old); fail(e); }
}

async function onTokenMove(id, x, y, old) {
  board.upsertToken({ ...old, x, y }); board.clearRemoteDrag(id);        // otimista
  try {
    if (isMaster()) { S.rt?.sendCtl("dragend", { id, x, y }); await api.patchToken(id, { x, y }); }
    else await api.moveTokenRpc(id, x, y);
  } catch (e) { board.upsertToken(old); fail(e); }
}

/* relógio: estima a diferença entre o relógio local e o do Mestre (cinemática sincronizada) */
async function syncClock() {
  if (isMaster()) { S.clockOffset = 0; return; }
  const samples = [];
  for (let i = 0; i < 4 && S.rt; i++) {
    const t0 = Date.now();
    const r = await new Promise(res => { S.pongs[t0] = res; setTimeout(() => res(null), 1500); S.rt.sendPres("clock:ping", { t0, id: S.user.id }); });
    delete S.pongs[t0];
    if (r) { const t1 = Date.now(); samples.push({ rtt: t1 - t0, off: r.tm - (t0 + t1) / 2 }); }
    await sleep(150);
  }
  if (samples.length) S.clockOffset = samples.sort((a, b) => a.rtt - b.rtt)[0].off;
}

/* ===================== barra de ferramentas / cabeçalho ===================== */
$("#tFit").onclick = () => { if (!isMaster() && board.follow && S.lastView) board.applyView(S.lastView); else if (board.canCam) board.fit(); };
$("#tZin").onclick = () => board.canCam && board.zoomBy(1.25);
$("#tZout").onclick = () => board.canCam && board.zoomBy(0.8);
$("#tSnap").onclick = e => { board.snap = !board.snap; e.currentTarget.classList.toggle("on", board.snap); };
$("#tFollow").onclick = () => { board.follow = !board.follow; updateFollowBtn(); if (board.follow && S.lastView) board.applyView(S.lastView); };
function updateFollowBtn() {
  $("#tFollow").classList.toggle("on", board.follow);
  $("#viewTag").textContent = "Visão do " + ROLE[S.role] + (!isMaster() && !board.follow ? " · câmera livre" : "");
}
$("#tPanel").onclick = () => { const p = $("#panel"); p.hidden = !p.hidden; p.dataset.closed = p.hidden ? "1" : ""; };
$("#codeBtn").onclick = async () => {
  const link = location.origin + location.pathname + "#" + S.session.code;
  try { await navigator.clipboard.writeText(isMaster() ? link : S.session.code); toast(isMaster() ? "Link da mesa copiado!" : "Código copiado!"); }
  catch { toast("Código: " + S.session.code); }
};
$("#presBtn").onclick = () => { const p = $("#presPop"); p.hidden = !p.hidden; renderPresence(); };

function renderPresence() {
  if (!S.session) return;
  const online = S.members.filter(m => S.online.has(m.user_id)).length;
  $("#presN").textContent = online;
  const order = { master: 0, player: 1, spectator: 2 };
  $("#presPop").innerHTML = [...S.members].sort((a, b) => order[a.role] - order[b.role] || a.display_name.localeCompare(b.display_name))
    .map(m => `<div class="p ${S.online.has(m.user_id) ? "on" : ""}"><i></i>${esc(m.display_name)}${m.user_id === S.user.id ? " (você)" : ""}<em>${ROLE[m.role]}</em></div>`).join("") || "<div class='hint'>Ninguém ainda.</div>";
  if (isMaster() && S.tab === "people") renderPanel();
}

/* ===================== diálogos + upload com recomendação ===================== */
const dlg = $("#dlg");
function openDialog(title, body, submitLabel, onSubmit) {
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}
    <div class="dlg-act"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn red" type="submit">${esc(submitLabel)}</button></div></form>`;
  const form = $("form", dlg);
  $("[data-x]", dlg).onclick = () => dlg.close();
  form.onsubmit = async e => {
    e.preventDefault(); form.classList.add("busy"); const btn = $("[type=submit]", dlg); const lbl = btn.textContent; btn.textContent = "Enviando…";
    try { await onSubmit(form); dlg.close(); } catch (err) { fail(err); } finally { form.classList.remove("busy"); btn.textContent = lbl; }
  };
  dlg.showModal();
  return form;
}

/** Campo de upload com a resolução recomendada e checagem da imagem escolhida. */
function uploadHtml(name, label, rec, accept = "image/*", current = "") {
  return `<div class="up" data-up="${name}" data-kind="${name}">
    <span class="lbl">${label}</span>
    <span class="rec-t">Recomendado: ${esc(rec.label)}</span>
    <input type="file" name="${name}" accept="${accept}">
    <img class="prev" ${current ? `src="${esc(current)}"` : "hidden"} alt="">
    <span class="info" data-info>${current ? "Arquivo atual mantido se você não escolher outro." : ""}</span>
  </div>`;
}
function bindUploads(root) {
  for (const box of root.querySelectorAll("[data-up]")) {
    const kind = box.dataset.up, rec = REC[kind === "tokenimg" ? "token" : kind], inp = $("input", box), info = $("[data-info]", box), prev = $(".prev", box);
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      info.className = "info"; const mb = f.size / 1048576;
      if (f.type.startsWith("video/")) { info.textContent = `${f.name} · ${mb.toFixed(1)} MB` + (mb > rec.maxMB ? " — acima do limite de 50 MB, o envio será recusado." : ""); info.classList.toggle("bad", mb > rec.maxMB); return; }
      const url = URL.createObjectURL(f), im = new Image();
      im.onload = () => {
        prev.src = url; prev.hidden = false; const msgs = []; let level = "";
        msgs.push(`${im.naturalWidth}×${im.naturalHeight}px · ${mb.toFixed(1)} MB`);
        if (im.naturalWidth < rec.minW || im.naturalHeight < rec.minH) { msgs.push(`menor que o mínimo (${rec.minW}×${rec.minH}) — pode ficar borrado`); level = "warn"; }
        if (kind === "banner" && Math.abs(im.naturalWidth / im.naturalHeight - 16 / 9) > 0.15) { msgs.push("proporção diferente de 16:9 — as bordas serão cortadas"); level = "warn"; }
        if (kind === "tokenimg" && Math.abs(im.naturalWidth / im.naturalHeight - 1) > 0.15) { msgs.push("não é quadrada — será esticada no token"); level = "warn"; }
        if (mb > rec.maxMB) { msgs.push(`pesado (recomendado até ${rec.maxMB} MB) — carrega mais devagar para os jogadores`); level = "warn"; }
        info.textContent = msgs.join(" · "); if (level) info.classList.add(level);
      };
      im.src = url;
    };
  }
}
async function maybeUpload(form, name, kind, current) {
  const f = form.elements[name]?.files?.[0]; if (!f) return current ?? null;
  if (f.size > 50 * 1048576) throw new Error("Arquivo maior que 50 MB.");
  return api.uploadMedia(S.session.id, kind, f);
}

/* ===================== painel do Mestre ===================== */
$("#ptabs").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return; S.tab = b.dataset.p; renderPanel(); });

function renderPanel() {
  if (!isMaster() || !S.session) return;
  document.querySelectorAll("#ptabs button").forEach(b => b.classList.toggle("on", b.dataset.p === S.tab));
  const el = $("#pbody"); const keep = el.scrollTop;
  el.innerHTML = ({ scenes: panelScenes, tokens: panelTokens, cine: panelCine, people: panelPeople })[S.tab]();
  el.scrollTop = keep;
}

function panelScenes() {
  const act = S.session.active_scene_id, sc = S.scene;
  return `<button class="btn" data-a="scene-new">+ Nova cena</button>
    <p class="hint">Ao abrir uma cena, o banner dela aparece para todos e some quando o mapa termina de carregar.</p>
    ${S.scenes.map(s => `<div class="item ${s.id === act ? "act" : ""}">
      <b title="${esc(s.name)}">${esc(s.name)}<small>${s.id === act ? "Cena ativa" : s.banner_url ? "com banner" : "sem banner"}</small></b>
      ${s.id === act ? "" : `<button class="ib" data-a="scene-open" data-id="${s.id}">Abrir</button>`}
      <button class="ib" data-a="scene-edit" data-id="${s.id}" title="Editar">✎</button>
      ${S.scenes.length > 1 ? `<button class="ib danger" data-a="scene-del" data-id="${s.id}" title="Excluir">🗑</button>` : ""}
    </div>`).join("")}
    ${sc ? `<h3>Grade da cena ativa</h3><div class="editor" id="gridEd">
      <label class="chk"><input type="checkbox" id="gEn" ${sc.grid_enabled ? "checked" : ""}> Mostrar grade</label>
      <div class="two"><label class="f"><span class="lbl">Tamanho (px)</span><input class="inp" id="gSz" type="number" min="5" max="1000" step="any" value="${sc.grid_size}"></label>
      <span></span>
      <label class="f"><span class="lbl">Deslocar X</span><input class="inp" id="gOx" type="number" step="any" value="${sc.grid_offset_x}"></label>
      <label class="f"><span class="lbl">Deslocar Y</span><input class="inp" id="gOy" type="number" step="any" value="${sc.grid_offset_y}"></label></div>
    </div>` : ""}`;
}
const saveGrid = debounce(() => {
  const sc = S.scene; if (!sc) return;
  const size = Math.min(1000, Math.max(5, +$("#gSz").value || sc.grid_size));
  api.patchScene(sc.id, { grid_enabled: $("#gEn").checked, grid_size: size, grid_offset_x: +$("#gOx").value || 0, grid_offset_y: +$("#gOy").value || 0 }).catch(fail);
}, 500);
$("#pbody").addEventListener("input", e => { if (e.target.closest("#gridEd")) saveGrid(); });
$("#pbody").addEventListener("change", e => { if (e.target.closest("#gridEd")) saveGrid(); });

function sizeSlider(t) {
  const max = Math.max(1, board.maxGridW(t)), v = Math.min(t.grid_w, max);
  return `<label class="f tsize"><span class="lbl">Tamanho: <b data-tsl>${v}</b> ${v === 1 ? "casa" : "casas"} de largura</span>
    <input type="range" data-tsize="${t.id}" min="1" max="${max}" step="1" value="${v}"></label>`;
}
function panelTokens() {
  const sel = board.selected;
  return `<button class="btn" data-a="tok-new">+ Novo token</button>
    <p class="hint">Arraste os tokens no mapa. Jogadores só movem tokens atribuídos a eles. Tokens ocultos só o Mestre enxerga.</p>
    ${S.tokens.map(t => `<div class="item ${t.id === sel ? "act" : ""}" style="border-left-color:${esc(t.color)}">
      <b>${esc(t.name || "(sem nome)")}<small>${t.grid_w}×${t.grid_h}${t.hidden ? " · oculto" : ""}${t.owner_id ? " · " + esc(S.members.find(m => m.user_id === t.owner_id)?.display_name || "jogador") : ""}</small></b>
      <button class="ib" data-a="tok-hide" data-id="${t.id}" title="${t.hidden ? "Revelar" : "Ocultar"}">${t.hidden ? "👁" : "🚫"}</button>
      <button class="ib" data-a="tok-edit" data-id="${t.id}" title="Editar">✎</button>
      <button class="ib danger" data-a="tok-del" data-id="${t.id}" title="Excluir">🗑</button>
    </div>${t.id === sel ? sizeSlider(t) : ""}`).join("") || `<div class="empty">Nenhum token nesta cena.</div>`}`;
}

function panelCine() {
  return `<button class="btn" data-a="cine-new">+ Adicionar cinemática</button>
    <p class="hint">Ao exibir, uma janela abre com o vídeo para todos os jogadores, sincronizada com a sua. ${esc(REC.video.label)}.</p>
    ${cine.open_ ? `<button class="btn red" data-a="cine-stop">■ Encerrar cinemática atual</button>` : ""}
    ${S.cinematics.map(c => `<div class="item"><b>${esc(c.title)}</b>
      <button class="ib" data-a="cine-play" data-id="${c.id}">▶ Exibir</button>
      <button class="ib danger" data-a="cine-del" data-id="${c.id}" title="Excluir">🗑</button></div>`).join("") || `<div class="empty">Nenhuma cinemática salva.</div>`}`;
}

function panelPeople() {
  const link = location.origin + location.pathname + "#" + S.session.code;
  return `<div class="editor"><span class="lbl">Código da mesa</span><b style="font-family:var(--f-type);letter-spacing:.3em;font-size:24px">${esc(S.session.code)}</b>
    <button class="btn ghost" data-a="copy-link">Copiar link de convite</button><small class="hint">${esc(link)}</small></div>
    <p class="hint">Quem entra é Espectador. Promova a Jogador para poder atribuir tokens a essa pessoa.</p>
    ${S.members.map(m => `<div class="item"><b><span style="color:${S.online.has(m.user_id) ? "var(--green)" : "#666"}">●</span> ${esc(m.display_name)}<small>${ROLE[m.role]}${m.user_id === S.user.id ? " (você)" : ""}</small></b>
      ${m.role === "master" ? "" : `<select data-a="role" data-id="${m.user_id}"><option value="spectator" ${m.role === "spectator" ? "selected" : ""}>Espectador</option><option value="player" ${m.role === "player" ? "selected" : ""}>Jogador</option></select>
      <button class="ib danger" data-a="kick" data-id="${m.user_id}" title="Remover da mesa">✕</button>`}</div>`).join("")}`;
}

/* ---------- ações do painel ---------- */
$("#pbody").addEventListener("click", e => {
  const b = e.target.closest("[data-a]"); if (!b || b.tagName === "SELECT") return;
  const id = b.dataset.id; actions[b.dataset.a]?.(id)?.catch?.(fail);
});
$("#pbody").addEventListener("input", e => {          // slider de tamanho: prévia ao vivo
  const r = e.target.closest("input[data-tsize]"); if (!r) return;
  const t = board.tokens.get(r.dataset.tsize); if (!t) return;
  const gw = +r.value; board.upsertToken({ ...t, grid_w: gw, grid_h: board.gridH(t, gw) });
  const l = r.closest(".tsize").querySelector("[data-tsl]"); if (l) l.textContent = gw;
});
$("#pbody").addEventListener("change", e => {          // ao soltar, salva
  const r = e.target.closest("input[data-tsize]"); if (!r) return;
  const t = S.tokens.find(x => x.id === r.dataset.tsize); if (!t) return;
  const gw = +r.value, cur = board.tokens.get(t.id);
  onTokenResize(t.id, gw, board.gridH(cur, gw), t);
});
$("#pbody").addEventListener("change", e => { const s = e.target.closest("select[data-a=role]"); if (s) api.setMemberRole(S.session.id, s.dataset.id, s.value).catch(fail); });

const actions = {
  "scene-open": id => switchScene(id),
  "scene-new": () => sceneDialog(null),
  "scene-edit": id => sceneDialog(S.scenes.find(s => s.id === id)),
  "scene-del": async id => {
    const s = S.scenes.find(x => x.id === id);
    if (!confirm(`Excluir a cena "${s.name}" e todos os seus tokens?`)) return;
    if (id === S.session.active_scene_id) { const other = S.scenes.find(x => x.id !== id); await switchScene(other.id); }
    await api.delScene(id); S.scenes = S.scenes.filter(x => x.id !== id); renderPanel();
  },
  "tok-new": () => tokenDialog(null),
  "tok-edit": id => tokenDialog(S.tokens.find(t => t.id === id)),
  "tok-del": async id => { await api.delToken(id); S.rt?.sendCtl("token:hide", { id }); board.removeToken(id); S.tokens = S.tokens.filter(t => t.id !== id); renderPanel(); },
  "tok-hide": async id => {
    const t = S.tokens.find(x => x.id === id), hidden = !t.hidden;
    await api.patchToken(id, { hidden });
    if (hidden) S.rt?.sendCtl("token:hide", { id });        // quem não vê tokens ocultos (RLS) não recebe o UPDATE
    board.upsertToken({ ...t, hidden }); Object.assign(t, { hidden }); renderPanel();
  },
  "cine-new": () => cineDialog(),
  "cine-play": async id => { const c = S.cinematics.find(x => x.id === id); cine.masterPlay({ id: c.id, title: c.title, url: c.video_url }); renderPanel(); },
  "cine-stop": async () => { cine.masterStop(); renderPanel(); },
  "cine-del": async id => { if (!confirm("Excluir esta cinemática da biblioteca?")) return; await api.delCinematic(id); S.cinematics = S.cinematics.filter(c => c.id !== id); renderPanel(); },
  kick: async id => { if (confirm("Remover esta pessoa da mesa?")) await api.kickMember(S.session.id, id); },
  "copy-link": async () => { await navigator.clipboard.writeText(location.origin + location.pathname + "#" + S.session.code).catch(() => {}); toast("Link copiado!"); }
};

/* ---------- diálogo de cena (mapa + grade + banner) ---------- */
function sceneDialog(sc) {
  const f = openDialog(sc ? "Editar cena" : "Nova cena", `
    <label class="f"><span class="lbl">Nome da cena</span><input class="inp" name="name" maxlength="60" required value="${esc(sc?.name || "")}"></label>
    ${uploadHtml("banner", "Banner da cena (aparece ao abrir a cena)", REC.banner, "image/*", sc?.banner_url)}
    ${uploadHtml("map", "Mapa", REC.map, "image/*", sc?.map_url)}
    <label class="f"><span class="lbl">Tamanho da grade (px)</span><input class="inp" name="grid" type="number" min="5" max="1000" step="any" value="${sc?.grid_size ?? 70}"></label>`,
    sc ? "Salvar" : "Criar cena", async form => {
      const banner_url = await maybeUpload(form, "banner", "banners", sc?.banner_url);
      const map_url = await maybeUpload(form, "map", "maps", sc?.map_url);
      const row = { name: form.elements.name.value.trim(), banner_url, map_url, grid_size: +form.elements.grid.value || 70 };
      if (sc) await api.patchScene(sc.id, row);
      else { const n = await api.addScene({ ...row, session_id: S.session.id, position: S.scenes.length }); if (!S.scenes.find(s => s.id === n.id)) S.scenes.push(n); }
      renderPanel();
    });
  bindUploads(f);
}

/** Acha a casa livre mais próxima (evita empilhar tokens novos uns sobre os outros). */
function freeSlot({ x, y }) {
  const gs = S.scene?.grid_size || 70, taken = new Set(S.tokens.map(t => `${Math.round(t.x)},${Math.round(t.y)}`));
  for (let r = 0; r < 15; r++)
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const px = x + dx * gs, py = y + dy * gs;
      if (!taken.has(`${Math.round(px)},${Math.round(py)}`)) return { x: px, y: py };
    }
  return { x, y };
}

/* ---------- diálogo de token ---------- */
function tokenDialog(t) {
  const players = S.members.filter(m => m.role === "player");
  const f = openDialog(t ? "Editar token" : "Novo token", `
    <label class="f"><span class="lbl">Nome</span><input class="inp" name="name" maxlength="40" value="${esc(t?.name || "")}"></label>
    ${uploadHtml("tokenimg", "Imagem do token", REC.token, "image/png,image/jpeg,image/webp,image/gif", t?.image_url)}
    <div class="editor">
      <label class="f"><span class="lbl">Cor de fundo</span><input type="color" name="color" value="${esc(t?.color || "#d3202d")}"></label>
      <label class="f"><span class="lbl">Dono (jogador que pode movê-lo)</span><select class="inp" name="owner"><option value="">— só o Mestre —</option>
        ${players.map(p => `<option value="${p.user_id}" ${t?.owner_id === p.user_id ? "selected" : ""}>${esc(p.display_name)}</option>`).join("")}</select></label>
      <label class="chk"><input type="checkbox" name="hidden" ${t?.hidden ? "checked" : ""}> Oculto para jogadores</label></div>`,
    t ? "Salvar" : "Criar token", async form => {
      const image_url = await maybeUpload(form, "tokenimg", "tokens", t?.image_url);
      const row = { name: form.elements.name.value.trim(), image_url, grid_w: t?.grid_w ?? 1, grid_h: t?.grid_h ?? 1,
        color: form.elements.color.value, owner_id: form.elements.owner.value || null, hidden: form.elements.hidden.checked };
      if (t) {
        await api.patchToken(t.id, row);
        if (row.hidden && !t.hidden) S.rt?.sendCtl("token:hide", { id: t.id });
        board.upsertToken({ ...t, ...row }); Object.assign(t, row);
      } else {
        const v = board.getView();
        const pos = freeSlot(board.snapPos(v.cx - 35, v.cy - 35));
        const n = await api.addToken({ ...row, session_id: S.session.id, scene_id: S.scene.id, x: pos.x, y: pos.y });
        if (!S.tokens.find(x => x.id === n.id)) { S.tokens.push(n); board.upsertToken(n); }
      }
      renderPanel();
    });
  bindUploads(f);
}

/* ---------- diálogo de cinemática ---------- */
function cineDialog() {
  const f = openDialog("Adicionar cinemática", `
    <label class="f"><span class="lbl">Título</span><input class="inp" name="title" maxlength="80" required></label>
    ${uploadHtml("video", "Vídeo (arquivo)", REC.video, "video/mp4,video/webm")}
    <label class="f"><span class="lbl">…ou link direto para um .mp4/.webm</span><input class="inp" name="url" type="url" placeholder="https://…/video.mp4"></label>
    <p class="hint">Links do YouTube não funcionam em janelas de vídeo diretas — envie o arquivo ou use um link .mp4/.webm.</p>`,
    "Salvar", async form => {
      let url = form.elements.url.value.trim();
      const file = form.elements.video.files[0];
      if (file) url = await maybeUpload(form, "video", "videos", null);
      if (!url) throw new Error("Envie um arquivo ou informe um link.");
      const c = await api.addCinematic({ session_id: S.session.id, title: form.elements.title.value.trim(), video_url: url });
      S.cinematics.push(c); renderPanel();
    });
  bindUploads(f);
}

boot();

// utilitário de depuração (abra a página com ?debug)
if (new URLSearchParams(location.search).has("debug")) window.__vtt = { S, board, cine };
