// Substitui o backend Flask: guarda as fichas no localStorage do navegador.
const KEY = "opmestre.op1.v1";
const LISTS = ["poderes", "inventario", "rituais", "dados"];
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));

function read() {
  try { const r = JSON.parse(localStorage.getItem(KEY) || "null"); if (r && r.chars) return r; } catch (e) { /* vazio */ }
  return { chars: {} };
}
function write(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { alert("Não foi possível salvar: armazenamento do navegador cheio. Remova imagens grandes (retrato / itens) ou exporte um backup."); throw e; }
}
const ensureIds = d => { LISTS.forEach(l => Array.isArray(d[l]) && d[l].forEach(i => { if (i && typeof i === "object" && !i.id) i.id = uuid(); })); return d; };

// garante que seções que as abas esperam existam (a ficha nova do editor é mínima)
const DEF_STATUS = {
  vida: 0, vidaMax: 0, sanidade: 0, sanidadeMax: 0, esforco: 0, esforcoMax: 0,
  defesas: { passiva: 10, bonusReflexos: 0, bonusFortitude: 0 },
  resistencias: {
    elementos: { Mental: 0, Morte: 0, Conhecimento: 0, Sangue: 0, Energia: 0 },
    outras: { Dano: 0, Fisica: 0, Balistica: 0, Corte: 0, Impacto: 0, Perfuracao: 0, Eletricidade: 0, Fogo: 0, Frio: 0, Quimica: 0 },
  },
};
const isObj = v => v && typeof v === "object" && !Array.isArray(v);
const deepDefaults = (d, def) => {
  for (const k of Object.keys(def)) {
    if (isObj(def[k])) { d[k] = deepDefaults(isObj(d[k]) ? d[k] : {}, def[k]); }
    else if (d[k] === undefined || d[k] === null) d[k] = def[k];
  }
  return d;
};
function normalize(d) {
  d.infos = d.infos || {};
  d.atributos = Object.assign({ forca: 1, agilidade: 1, intelecto: 1, presenca: 1, vigor: 1 }, d.atributos || {});
  d.pericias = d.pericias || {};
  d.status = deepDefaults(d.status || {}, DEF_STATUS);
  LISTS.forEach(l => { if (!Array.isArray(d[l])) d[l] = []; });
  return d;
}
const slug = nome => {
  const base = String(nome || "novo").trim().split(/\s+/)[0].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "") || "novo";
  return base;
};
const clone = o => JSON.parse(JSON.stringify(o));
const delay = v => Promise.resolve(v);

export const CharacterService = {
  async listSummary() {
    return Object.values(read().chars).map(c => ({ id: c.id, nome: (c.infos && c.infos.nome) || "Sem Nome" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },
  async getById(id) {
    const c = read().chars[id];
    if (!c) throw new Error("Personagem não encontrado");
    const data = normalize(clone(c));
    return { id, data };
  },
  async create(data) {
    const db = read();
    ensureIds(data);
    let id = slug(data.infos && data.infos.nome), n = 1, base = id;
    while (db.chars[id]) id = base + n++;
    db.chars[id] = Object.assign(clone(data), { id });
    write(db);
    return db.chars[id];
  },
  async update(id, data) {
    const db = read(), cur = db.chars[id];
    if (!cur) throw new Error("Personagem não encontrado");
    ensureIds(data);
    ["infos", "atributos", "pericias", "status", ...LISTS].forEach(sec => {
      if (!(sec in data)) return;
      if (Array.isArray(data[sec])) cur[sec] = clone(data[sec]);
      else if (data[sec] && typeof data[sec] === "object" && cur[sec] && typeof cur[sec] === "object") Object.assign(cur[sec], clone(data[sec]));
      else cur[sec] = clone(data[sec]);
    });
    write(db);
    return cur;
  },
  async updatePart(id, part, partData) {
    const db = read(), cur = db.chars[id];
    if (!cur) throw new Error("Personagem não encontrado");
    if (LISTS.includes(part) && Array.isArray(partData)) cur[part] = ensureIds({ [part]: clone(partData) })[part];
    else if (cur[part] && typeof cur[part] === "object" && !Array.isArray(cur[part]) && typeof partData === "object") Object.assign(cur[part], partData);
    else cur[part] = partData;
    write(db);
    return cur;
  },
  updateInventory(id, list) { return this.updatePart(id, "inventario", list); },
  updateStatus(id, st) { return this.updatePart(id, "status", st); },
  async remove(id) { const db = read(); delete db.chars[id]; write(db); return { success: true }; },

  // backup
  exportAll() { return JSON.stringify(read(), null, 2); },
  importAll(text) {
    const r = JSON.parse(text);
    if (!r || !r.chars || typeof r.chars !== "object") throw new Error("Arquivo inválido");
    const db = read();
    Object.entries(r.chars).forEach(([id, c]) => { let k = id, n = 1; while (db.chars[k]) k = id + "-" + n++; db.chars[k] = Object.assign(c, { id: k }); });
    write(db);
    return Object.keys(r.chars).length;
  },
};
