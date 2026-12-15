// Overlays em tela: BANNER de cena e janela de CINEMÁTICA.
const wait = ms => new Promise(r => setTimeout(r, ms));
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/* =============== BANNER ===============
   show(url) mostra o banner assim que a cena abre; o retorno .hide() o dissolve
   quando o carregamento termina (respeitando um tempo mínimo na tela). */
export class Banner {
  constructor(el) { this.el = el; this.img = el.querySelector("img"); this.tok = 0; }
  async show(url) {
    const id = ++this.tok;
    this.el.hidden = false; this.el.classList.remove("in");
    this.img.removeAttribute("src");
    await new Promise(res => {                  // espera a imagem (no máx. 4 s) para não piscar
      const done = () => res(); this.img.onload = done; this.img.onerror = done; setTimeout(done, 4000);
      this.img.src = url;
    });
    if (id !== this.tok) return { hide: async () => {} };
    void this.el.offsetWidth; this.el.classList.add("in");
    const t0 = performance.now();
    return {
      hide: async (minMs = 1500) => {
        await wait(Math.max(0, minMs - (performance.now() - t0)));
        if (id !== this.tok) return;
        this.el.classList.remove("in");          // fade-out (CSS .9s)
        await wait(950);
        if (id === this.tok) this.el.hidden = true;
      }
    };
  }
  cancel() { this.tok++; this.el.classList.remove("in"); this.el.hidden = true; }
}

/* =============== CINEMÁTICA ===============
   Eventos (Broadcast do Mestre): cinematic:play | pause | seek | stop | sync
   payload: { id, title, url, position, playing, sentAt }  — sentAt no relógio do Mestre */
export class Cinematic {
  constructor(root, { isMaster, send, now, onState }) {
    this.root = root; this.isMaster = isMaster; this.send = send; this.now = now; this.onState = onState;
    const $ = s => root.querySelector(s);
    this.v = $("video"); this.title = $("[data-title]"); this.btnPlay = $("[data-play]");
    this.seek = $("[data-seek]"); this.time = $("[data-time]"); this.tap = $("[data-tap]");
    this.cur = null; this.hb = null; this.expect = 0; this.scrubbing = false;
    root.classList.toggle("is-master", isMaster());

    this.btnPlay.onclick = () => this.v.paused ? this.masterSeek(this.v.currentTime, true) : this.masterPause();
    $("[data-stop]").onclick = () => this.masterStop();
    $("[data-fs]").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.());
    const mute = $("[data-mute]"); mute.onclick = () => { this.v.muted = !this.v.muted; mute.classList.toggle("on", this.v.muted); };
    this.tap.onclick = () => { this.tap.hidden = true; this.v.muted = false; this.applyPlay(this.expectedPos()); };
    this.seek.oninput = () => { this.scrubbing = true; this.time.textContent = fmt(this.seek.value); };
    this.seek.onchange = () => { this.scrubbing = false; if (this.isMaster()) this.masterSeek(+this.seek.value, !this.v.paused); };
    this.v.addEventListener("timeupdate", () => {
      if (!this.scrubbing) { this.seek.value = this.v.currentTime; this.time.textContent = `${fmt(this.v.currentTime)} / ${fmt(this.v.duration)}`; }
    });
    this.v.addEventListener("loadedmetadata", () => { this.seek.max = this.v.duration || 0; });
    this.v.addEventListener("play", () => this.btnPlay.classList.add("on"));
    this.v.addEventListener("pause", () => this.btnPlay.classList.remove("on"));
    this.v.addEventListener("ended", () => {
      if (this.isMaster()) this.masterStop();
      else { this.endedId = this.cur?.id; setTimeout(() => this.close(), 1500); }
    });
  }

  /* ----- Mestre: dispara e transmite ----- */
  masterPlay(c) { this.open(c); this.applyPlay(0); this.emit("cinematic:play", c, 0, true); this.startHb(); }
  masterPause() { this.v.pause(); this.emit("cinematic:pause", this.cur, this.v.currentTime, false); }
  masterSeek(pos, playing) {
    this.v.currentTime = pos; if (playing) this.v.play().catch(() => {}); else this.v.pause();
    this.emit("cinematic:seek", this.cur, pos, playing);
  }
  masterStop() { this.send("cinematic:stop", { id: this.cur?.id }); this.close(); }
  emit(ev, c, position, playing) {
    if (!c) return;
    this.send(ev, { id: c.id, title: c.title, url: c.url, position, playing, sentAt: this.now() });
  }
  startHb() { // batimento: corrige deriva e permite entrar no meio da cinemática
    clearInterval(this.hb);
    this.hb = setInterval(() => this.cur && this.emit("cinematic:sync", this.cur, this.v.currentTime, !this.v.paused), 4000);
  }

  /* ----- Todos: recebem ----- */
  handle(ev, p) {
    if (this.isMaster()) return;
    if (ev === "cinematic:stop") return this.close();
    if (!p.url) return;
    if (ev === "cinematic:play") this.endedId = null;
    else if (!this.cur && p.id === this.endedId) return;     // já assisti até o fim
    const pos = p.position + (p.playing ? Math.max(0, (this.now() - p.sentAt) / 1000) : 0);
    this.expect = { pos, at: performance.now(), playing: p.playing };
    if (!this.cur || this.cur.id !== p.id) { this.open(p); this.applyPlay(pos, p.playing); return; }
    if (ev === "cinematic:pause") { this.v.pause(); this.v.currentTime = p.position; return; }
    if (Math.abs(this.v.currentTime - pos) > 0.7 && ev !== "cinematic:pause") this.v.currentTime = pos;
    if (p.playing && this.v.paused && this.tap.hidden) this.v.play().catch(() => {});
    if (!p.playing && !this.v.paused) this.v.pause();
  }
  expectedPos() { const e = this.expect; return e ? e.pos + (e.playing ? (performance.now() - e.at) / 1000 : 0) : 0; }

  open(c) {
    this.cur = { id: c.id, title: c.title, url: c.url };
    this.title.textContent = c.title || "Cinemática";
    this.v.src = c.url; this.v.muted = false; this.tap.hidden = true;
    this.root.hidden = false; void this.root.offsetWidth; this.root.classList.add("in");
    this.root.classList.toggle("is-master", this.isMaster());
    this.onState?.();
  }
  async applyPlay(pos, playing = true) {
    const go = () => { try { this.v.currentTime = pos; } catch {} };
    if (this.v.readyState < 1) await new Promise(r => this.v.addEventListener("loadedmetadata", r, { once: true }));
    go();
    if (!playing) { this.v.pause(); return; }
    try { await this.v.play(); }
    catch { // política de autoplay: pede um toque
      this.v.muted = true;
      try { await this.v.play(); this.tap.textContent = "🔊 Toque para ativar o som"; }
      catch { this.tap.textContent = "▶ Toque para assistir"; }
      this.tap.hidden = false;
    }
  }
  close() {
    clearInterval(this.hb); this.cur = null; this.onState?.();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.root.classList.remove("in");
    setTimeout(() => { if (!this.cur) { this.root.hidden = true; this.v.pause(); this.v.removeAttribute("src"); this.v.load(); } }, 400);
  }
  get open_() { return !!this.cur; }
}
