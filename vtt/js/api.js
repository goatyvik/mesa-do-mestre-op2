import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, MEDIA_BUCKET } from "../config.js";

export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "opmestre.vtt.auth" },
  realtime: { params: { eventsPerSecond: 30 } }
});

const ok = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };

/* ---------- auth: login anônimo (a identidade fica neste navegador) ---------- */
export async function ensureAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (session?.user) return session.user;
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw new Error(error.message + " — habilite 'Anonymous sign-ins' em Authentication › Providers.");
  return data.user;
}

/* ---------- sessões / membros (RPC) ---------- */
export const createSession = (name, displayName) =>
  sb.rpc("create_session", { p_name: name, p_display_name: displayName }).then(ok);
export const joinSession = (code, displayName) =>
  sb.rpc("join_session", { p_code: code, p_display_name: displayName }).then(ok);
export const setMemberRole = (session, user, role) =>
  sb.rpc("set_member_role", { p_session: session, p_user: user, p_role: role }).then(ok);
export const kickMember = (session, user) =>
  sb.rpc("kick_member", { p_session: session, p_user: user }).then(ok);
export const moveTokenRpc = (id, x, y) =>
  sb.rpc("move_token", { p_token: id, p_x: x, p_y: y }).then(ok);

export async function mySessions() {
  const uid = (await sb.auth.getUser()).data.user?.id;
  const rows = await sb.from("session_members").select("role, sessions(id, code, name, updated_at)")
    .eq("user_id", uid).then(ok);
  return rows.filter(r => r.sessions).map(r => ({ ...r.sessions, role: r.role }))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

/* ---------- carga de estado ---------- */
export const getSession = id => sb.from("sessions").select("*").eq("id", id).single().then(ok);
export const getMembers = id => sb.from("session_members").select("*").eq("session_id", id).then(ok);
export const getScenes = id => sb.from("scenes").select("*").eq("session_id", id).order("position").then(ok);
export const getScene = id => sb.from("scenes").select("*").eq("id", id).maybeSingle().then(ok);
export const getTokens = scene => sb.from("tokens").select("*").eq("scene_id", scene).order("created_at").then(ok);
export const getCinematics = id => sb.from("cinematics").select("*").eq("session_id", id).order("created_at").then(ok);

/* ---------- escrita (o RLS só deixa o Mestre passar) ---------- */
export const patchSession = (id, patch) => sb.from("sessions").update(patch).eq("id", id).then(ok);
export const addScene = row => sb.from("scenes").insert(row).select().single().then(ok);
export const patchScene = (id, patch) => sb.from("scenes").update(patch).eq("id", id).then(ok);
export const delScene = id => sb.from("scenes").delete().eq("id", id).then(ok);
export const addToken = row => sb.from("tokens").insert(row).select().single().then(ok);
export const patchToken = (id, patch) => sb.from("tokens").update(patch).eq("id", id).then(ok);
export const delToken = id => sb.from("tokens").delete().eq("id", id).then(ok);
export const addCinematic = row => sb.from("cinematics").insert(row).select().single().then(ok);
export const delCinematic = id => sb.from("cinematics").delete().eq("id", id).then(ok);

/* ---------- storage ---------- */
export async function uploadMedia(sessionId, kind, file) {
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const path = `${sessionId}/${kind}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, file, {
    cacheControl: "31536000", contentType: file.type || undefined, upsert: false
  });
  if (error) throw new Error(error.message);
  return sb.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}
