// Mesa (canvas): mapa, grade, tokens, câmera (pan/zoom) e arrasto.
// Unidade do mundo = pixel da imagem do mapa. A câmera é {x,y} (pan em px de tela) + z (zoom).
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEF_W = 2800, DEF_H = 1800;               // área quando a cena não tem mapa
const MIN_Z = 0.05, MAX_Z = 6;

export class Board {
  constructor(canvas, cb = {}) {
    this.cv = canvas; this.ctx = canvas.getContext("2d");
    this.cb = cb;                                // onTokenMove, onTokenDrag, onTokenDragEnd, onCamera, onSelect
    this.role = "spectator"; this.userId = null;
    this.scene = null; this.tokens = new Map(); this.imgs = new Map();
    this.cam = { x: 0, y: 0, z: 1 }; this.target = null;
    this.follow = true; this.snap = true; this.selected = null;
    this.over = new Map();                       // arrastos ao vivo: id → {x,y}
    this.ptrs = new Map(); this.drag = null; this.pan = null; this.pinch = null;
    this.dirty = true; this.vw = 0; this.vh = 0;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.bind();
    const loop = () => { this.step(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /* ---------- estado ---------- */
  get isMaster() { return this.role === "master"; }
  get canCam() { return this.isMaster || !this.follow; }
  /** Proporção altura/largura: a da imagem do token (sem achatar em quadrado); sem imagem, a das casas. */
  aspect(t) { const im = this.img(t.image_url); return im ? im.naturalHeight / im.naturalWidth : t.grid_h / t.grid_w; }
  /** Tamanho em px do mundo: largura = casas × grade; altura segue a proporção. */
  dims(t) { const w = t.grid_w * (this.scene?.grid_size || 70); return { w, h: w * this.aspect(t) }; }
  gridH(t, gw) { return Math.max(1, Math.round(gw * this.aspect(t))); }
  /** Maior largura (em casas) que ainda cabe no mapa a partir da posição atual. */
  maxGridW(t) {
    const gs = this.scene?.grid_size || 70, o = this.pos(t), { w: mw, h: mh } = this.world;
    return Math.max(1, Math.floor(Math.min((mw - o.x) / gs, (mh - o.y) / (gs * this.aspect(t))) + 1e-6));
  }
  canMove(t) { return this.isMaster || (this.role === "player" && t.owner_id === this.userId && !t.hidden); }
  get world() { const i = this.mapImg; return { w: i?.naturalWidth || DEF_W, h: i?.naturalHeight || DEF_H }; }
  invalidate() { this.dirty = true; }

  loadImg(url) {
    if (!url) return Promise.resolve(null);
    if (this.imgs.has(url)) return this.imgs.get(url).p;
    const img = new Image(); img.decoding = "async";
    const p = new Promise(res => { img.onload = () => { this.invalidate(); res(img); }; img.onerror = () => res(null); });
    this.imgs.set(url, { img, p }); img.src = url;
    return p;
  }
  img(url) { const e = url && this.imgs.get(url); return e && e.img.complete && e.img.naturalWidth ? e.img : null; }

  /** Troca de cena. Resolve quando mapa e imagens dos tokens terminaram de carregar. */
  async setScene(scene, tokens, keepCamera = false) {
    this.scene = scene; this.selected = null; this.over.clear();
    this.tokens = new Map(tokens.map(t => [t.id, t]));
    const [map] = await Promise.all([this.loadImg(scene?.map_url), ...tokens.map(t => this.loadImg(t.image_url))]);
    if (this.scene !== scene) return;            // outra troca de cena passou na frente
    this.mapImg = map;
    if (!keepCamera) this.fit();
    this.invalidate();
  }
  patchScene(scene) { // edição de grade/mapa da mesma cena
    const mapChanged = scene.map_url !== this.scene?.map_url;
    this.scene = scene;
    if (mapChanged) this.loadImg(scene.map_url).then(i => { if (this.scene === scene) { this.mapImg = i; this.fit(); } });
    this.invalidate();
  }
  upsertToken(t) { this.tokens.set(t.id, t); this.loadImg(t.image_url); this.invalidate(); }
  removeToken(id) { this.tokens.delete(id); this.over.delete(id); if (this.selected === id) this.select(null); this.invalidate(); }
  select(id) { this.selected = id; this.cb.onSelect?.(id ? this.tokens.get(id) : null); this.invalidate(); }
  setRemoteDrag(id, x, y) { this.over.set(id, { x, y }); this.invalidate(); }
  clearRemoteDrag(id) { this.over.delete(id); this.invalidate(); }

  /* ---------- câmera ---------- */
  resize() {
    const p = this.cv.parentElement, dpr = window.devicePixelRatio || 1;
    this.vw = p.clientWidth; this.vh = p.clientHeight;
    this.cv.width = Math.round(this.vw * dpr); this.cv.height = Math.round(this.vh * dpr);
    this.cv.style.width = this.vw + "px"; this.cv.style.height = this.vh + "px";
    this.dpr = dpr; this.invalidate();
  }
  fit() {
    if (!this.vw) this.resize();
    const { w, h } = this.world, z = clamp(Math.min(this.vw / w, this.vh / h) * 0.96, MIN_Z, MAX_Z);
    this.cam = { z, x: (this.vw - w * z) / 2, y: (this.vh - h * z) / 2 }; this.target = null;
    this.invalidate(); this.cb.onCamera?.();
  }
  zoomBy(f, sx = this.vw / 2, sy = this.vh / 2) {
    const c = this.cam, nz = clamp(c.z * f, MIN_Z, MAX_Z), wx = (sx - c.x) / c.z, wy = (sy - c.y) / c.z;
    this.cam = { z: nz, x: sx - wx * nz, y: sy - wy * nz }; this.target = null;
    this.invalidate(); this.cb.onCamera?.();
  }
  /** Câmera do Mestre em coordenadas do mundo (independe do tamanho da tela). */
  getView() {
    const { x, y, z } = this.cam;
    return { cx: (this.vw / 2 - x) / z, cy: (this.vh / 2 - y) / z, w: this.vw / z, h: this.vh / z };
  }
  /** Aplica a câmera do Mestre: garante que a área que ele vê caiba na minha tela. */
  applyView(v, instant = false) {
    if (!v || !this.vw || !(v.w > 0) || !(v.h > 0)) return;
    const z = clamp(Math.min(this.vw / v.w, this.vh / v.h), MIN_Z, MAX_Z);
    const t = { z, x: this.vw / 2 - v.cx * z, y: this.vh / 2 - v.cy * z };
    if (instant) { this.cam = t; this.target = null; } else this.target = t;
    this.invalidate();
  }

  /* ---------- entrada ---------- */
  bind() {
    const cv = this.cv;
    cv.addEventListener("contextmenu", e => e.preventDefault());
    cv.addEventListener("wheel", e => {
      e.preventDefault(); if (!this.canCam) return;
      const r = cv.getBoundingClientRect();
      this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    cv.addEventListener("pointerdown", e => this.down(e));
    cv.addEventListener("pointermove", e => this.move(e));
    for (const t of ["pointerup", "pointercancel"]) cv.addEventListener(t, e => this.up(e));
  }
  pt(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  toWorld(p) { return { x: (p.x - this.cam.x) / this.cam.z, y: (p.y - this.cam.y) / this.cam.z }; }
  pos(t) { return this.over.get(t.id) || t; }
  hit(w) {
    const arr = [...this.tokens.values()];
    for (let i = arr.length - 1; i >= 0; i--) {
      const t = arr[i], p = this.pos(t), d = this.dims(t);
      if (w.x >= p.x && w.x <= p.x + d.w && w.y >= p.y && w.y <= p.y + d.h) return t;
    }
    return null;
  }
  /** Alça no canto inferior direito do token selecionado (só Mestre). */
  handleSize() { return Math.min(16 / this.cam.z, (this.scene?.grid_size || 70) * 0.4); }
  handleHit(w) {
    const t = this.isMaster && this.selected && this.tokens.get(this.selected);
    if (!t) return null;
    const p = this.pos(t), d = this.dims(t), hs = Math.max(this.handleSize(), 22 / this.cam.z);
    const ex = p.x + d.w, ey = p.y + d.h;
    return w.x >= ex - hs && w.x <= ex + hs * 0.4 && w.y >= ey - hs && w.y <= ey + hs * 0.4 ? t : null;
  }
  cancelResize() { if (this.resize_) { this.tokens.set(this.resize_.id, this.resize_.old); this.resize_ = null; this.invalidate(); } }
  down(e) {
    this.cv.setPointerCapture(e.pointerId);
    const p = this.pt(e); this.ptrs.set(e.pointerId, p);
    if (this.ptrs.size === 2) { this.drag = null; this.pan = null; this.cancelResize(); this.startPinch(); return; }
    const w = this.toWorld(p), t = e.button === 0 ? this.hit(w) : null;
    const rt = e.button === 0 && this.handleHit(w);
    if (rt) {                                    // alça de redimensionar (só Mestre)
      this.resize_ = { id: rt.id, old: rt, gw: rt.grid_w, gh: rt.grid_h };
      return;
    }
    if (t) {
      this.select(t.id);
      if (this.canMove(t)) {
        const o = this.pos(t);
        this.drag = { id: t.id, dx: w.x - o.x, dy: w.y - o.y, moved: false, sx: p.x, sy: p.y };
        return;
      }
    } else if (e.button === 0) this.select(null);
    if (this.canCam) this.pan = { sx: p.x, sy: p.y, cx: this.cam.x, cy: this.cam.y };
  }
  move(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    const p = this.pt(e); this.ptrs.set(e.pointerId, p);
    if (this.pinch && this.ptrs.size >= 2) return this.doPinch();
    if (this.resize_) {
      const r = this.resize_, t = this.tokens.get(r.id), w = this.toWorld(p);
      if (!t) return;
      const gs = this.scene?.grid_size || 70, o = this.pos(t);
      // largura em casas inteiras (mín. 1), limitada pelo tamanho do mapa; a altura segue a proporção da imagem
      r.gw = clamp(Math.round((w.x - o.x) / gs), 1, this.maxGridW(t)); r.gh = this.gridH(t, r.gw);
      if (r.gw !== t.grid_w || r.gh !== t.grid_h) { this.tokens.set(r.id, { ...t, grid_w: r.gw, grid_h: r.gh }); this.invalidate(); }
      return;
    }
    if (this.drag) {
      const d = this.drag, w = this.toWorld(p);
      if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) < 4) return;
      d.moved = true;
      const x = w.x - d.dx, y = w.y - d.dy;
      this.over.set(d.id, { x, y }); this.invalidate();
      this.cb.onTokenDrag?.(d.id, x, y);
    } else if (this.pan) {
      this.cam.x = this.pan.cx + (p.x - this.pan.sx); this.cam.y = this.pan.cy + (p.y - this.pan.sy);
      this.target = null; this.invalidate(); this.cb.onCamera?.();
    }
  }
  up(e) {
    this.ptrs.delete(e.pointerId);
    if (this.ptrs.size < 2) this.pinch = null;
    if (this.resize_ && !this.ptrs.size) {
      const r = this.resize_; this.resize_ = null;
      if (r.gw !== r.old.grid_w || r.gh !== r.old.grid_h) this.cb.onTokenResize?.(r.id, r.gw, r.gh, r.old);
      else this.tokens.set(r.id, r.old);
      this.invalidate();
    }
    if (this.drag && !this.ptrs.size) {
      const d = this.drag; this.drag = null;
      const t = this.tokens.get(d.id), o = this.over.get(d.id);
      if (d.moved && t && o) {
        let { x, y } = o;
        if (this.snap !== !!e.altKey) ({ x, y } = this.snapPos(x, y));
        this.over.set(d.id, { x, y });            // fica no lugar até o servidor confirmar
        this.cb.onTokenMove?.(d.id, x, y, t);
      } else this.over.delete(d.id);
      this.cb.onTokenDragEnd?.(d.id); this.invalidate();
    }
    if (!this.ptrs.size) this.pan = null;
  }
  startPinch() {
    const [a, b] = [...this.ptrs.values()];
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.cam.z };
  }
  doPinch() {
    if (!this.canCam) return;
    const [a, b] = [...this.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    this.zoomBy(clamp(this.pinch.z * d / this.pinch.d, MIN_Z, MAX_Z) / this.cam.z, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  snapPos(x, y) {
    const s = this.scene, gs = s?.grid_size || 70, ox = s?.grid_offset_x || 0, oy = s?.grid_offset_y || 0;
    return { x: Math.round((x - ox) / gs) * gs + ox, y: Math.round((y - oy) / gs) * gs + oy };
  }

  /* ---------- desenho ---------- */
  step() {
    if (this.target) {
      const c = this.cam, t = this.target, k = 0.3;
      c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; c.z += (t.z - c.z) * k;
      if (Math.abs(t.x - c.x) < 0.3 && Math.abs(t.y - c.y) < 0.3 && Math.abs(t.z - c.z) < 0.0005) { this.cam = { ...t }; this.target = null; }
      this.dirty = true;
    }
    if (this.dirty && this.vw) { this.dirty = false; this.draw(); }
  }
  draw() {
    const { ctx, cam, scene } = this, dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#050508"; ctx.fillRect(0, 0, this.vw, this.vh);
    if (!scene) return;
    ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * cam.x, dpr * cam.y);
    const { w, h } = this.world;
    if (this.mapImg) ctx.drawImage(this.mapImg, 0, 0);
    else { ctx.fillStyle = "#0c0c12"; ctx.fillRect(0, 0, w, h); }

    const gs = scene.grid_size || 70;
    if (scene.grid_enabled) {
      const ox = ((scene.grid_offset_x || 0) % gs + gs) % gs, oy = ((scene.grid_offset_y || 0) % gs + gs) % gs;
      ctx.beginPath();
      for (let x = ox; x <= w; x += gs) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let y = oy; y <= h; y += gs) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.lineWidth = 1 / cam.z; ctx.strokeStyle = "rgba(255,255,255,.2)"; ctx.stroke();
    }
    ctx.lineWidth = 2 / cam.z; ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.strokeRect(0, 0, w, h);

    for (const t of this.tokens.values()) this.drawToken(t, gs);
  }
  drawToken(t, gs) {
    const { ctx, cam } = this, p = this.pos(t), { w, h } = this.dims(t);
    const x = p.x, y = p.y, tw = w, th = h;       // largura = casas da grade; altura mantém a proporção original da imagem
    ctx.save();
    if (t.hidden) ctx.globalAlpha = 0.45;
    const im = this.img(t.image_url);
    if (im) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(im, x, y, tw, th); }
    else {
      ctx.fillStyle = t.color || "#d3202d"; ctx.fillRect(x, y, tw, th);
      ctx.fillStyle = "#fff"; ctx.font = `700 ${Math.min(tw, th) * 0.45}px Optima, "Segoe UI", sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText((t.name || "?").trim().slice(0, 2).toUpperCase(), x + tw / 2, y + th / 2 + th * 0.03);
    }
    ctx.restore();
    if (this.isMaster && this.selected === t.id) {   // alça de redimensionar
      const hs = this.handleSize();
      ctx.save(); ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.lineWidth = 1.5 / cam.z;
      ctx.fillRect(x + tw - hs, y + th - hs, hs, hs); ctx.strokeRect(x + tw - hs, y + th - hs, hs, hs);
      ctx.restore();
    }
    if (t.name && cam.z > 0.25) {
      ctx.save(); ctx.font = `700 ${Math.max(12 / cam.z, gs * 0.2)}px Optima, "Segoe UI", sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.lineWidth = 3 / cam.z; ctx.strokeStyle = "#000"; ctx.fillStyle = "#fff"; ctx.lineJoin = "round";
      ctx.strokeText(t.name, p.x + w / 2, p.y + h + 2 / cam.z); ctx.fillText(t.name, p.x + w / 2, p.y + h + 2 / cam.z);
      ctx.restore();
    }
  }
}
