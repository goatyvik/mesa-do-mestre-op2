// Realtime do VTT
//  • Postgres Changes → estado persistente (cena ativa, tokens, cenas, membros)
//  • Broadcast privado  vtt:<id>:ctl  → efêmero, SÓ o Mestre envia (câmera, arrasto, cinemática)
//  • Broadcast+Presence vtt:<id>:pres → todos os membros (presença, ping de relógio)
import { sb } from "./api.js";

export function connectRealtime(sessionId, me, h) {
  const uniq = Math.random().toString(36).slice(2, 7);
  let dbReady = false, ctlReady = false, presReady = false;
  const report = () => h.onStatus?.(dbReady && ctlReady && presReady ? "online" : "conectando");

  /* ---------- Postgres Changes ---------- */
  const db = sb.channel(`vtt-db:${sessionId}:${uniq}`);
  const ch = (event, table, filtered, cb) => db.on("postgres_changes",
    { event, schema: "public", table, ...(filtered ? { filter: filtered } : {}) }, cb);

  ch("UPDATE", "sessions", `id=eq.${sessionId}`, p => h.onSession?.(p.new));
  for (const [table, key] of [["session_members", "onMember"], ["scenes", "onScene"], ["tokens", "onToken"]]) {
    const f = `session_id=eq.${sessionId}`;
    ch("INSERT", table, f, p => h[key]?.("INSERT", p.new, null));
    ch("UPDATE", table, f, p => h[key]?.("UPDATE", p.new, p.old));
    ch("DELETE", table, null, p => h[key]?.("DELETE", null, p.old)); // DELETE não aceita filtro
  }
  db.subscribe(status => {
    dbReady = status === "SUBSCRIBED"; report();
    if (dbReady) h.onResync?.();           // (re)conectou: recarrega o estado completo
  });

  /* ---------- Broadcast do Mestre (canal privado, só o Mestre envia) ---------- */
  const ctl = sb.channel(`vtt:${sessionId}:ctl`, { config: { private: true, broadcast: { self: false, ack: false } } });
  ctl.on("broadcast", { event: "*" }, m => h.onCtl?.(m.event, m.payload || {}));
  ctl.subscribe(s => { ctlReady = s === "SUBSCRIBED"; report(); });

  /* ---------- Presença + ping de relógio (qualquer membro) ---------- */
  const pres = sb.channel(`vtt:${sessionId}:pres`, {
    config: { private: true, broadcast: { self: false }, presence: { key: me.id } }
  });
  pres.on("presence", { event: "sync" }, () => {
    const st = pres.presenceState();
    h.onPresence?.(Object.keys(st));           // ids online; nome/papel vêm de session_members
  });
  pres.on("broadcast", { event: "*" }, m => h.onPres?.(m.event, m.payload || {}));
  pres.subscribe(async s => {
    presReady = s === "SUBSCRIBED"; report();
    if (presReady) await pres.track({ t: Date.now() });
  });

  return {
    sendCtl: (event, payload = {}) => ctl.send({ type: "broadcast", event, payload }),
    sendPres: (event, payload = {}) => pres.send({ type: "broadcast", event, payload }),
    leave() { [db, ctl, pres].forEach(c => sb.removeChannel(c)); }
  };
}
