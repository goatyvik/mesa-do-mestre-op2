-- =====================================================================
--  Mesa do Mestre · VTT online  —  schema Supabase
--  Cole TUDO no SQL Editor do Supabase e execute (é idempotente).
--
--  ANTES: Authentication → Sign In / Providers → habilite
--         "Allow anonymous sign-ins" (os jogadores entram sem cadastro).
--
--  Modelo de segurança
--   • Toda escrita "de mesa" (cenas, tokens, cinemáticas, sessão) é do MESTRE,
--     validada por RLS + column grants — não só pela interface.
--   • Criar/entrar em sessão, mudar papéis e mover token próprio passam por
--     funções SECURITY DEFINER (RPC) que validam quem chama.
--   • Canais Realtime são PRIVADOS (policies em realtime.messages):
--       vtt:<sessão>:ctl  → todos os membros recebem, só o MESTRE envia
--       vtt:<sessão>:pres → membros enviam/recebem (presença, ping de relógio)
--   • Nenhuma service_role / secret key é usada no front.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------
create table if not exists public.sessions (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  name            text not null default 'Mesa sem nome' check (char_length(name) between 1 and 60),
  owner_id        uuid not null references auth.users(id) on delete cascade,
  active_scene_id uuid,
  -- última câmera do mestre (centro e área visível em coordenadas do mundo)
  camera          jsonb not null default '{"cx":800,"cy":450,"w":1600,"h":900}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.session_members (
  session_id   uuid not null references public.sessions(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 32),
  role         text not null check (role in ('master','player','spectator')),
  joined_at    timestamptz not null default now(),
  primary key (session_id, user_id)
);
create unique index if not exists one_master_per_session
  on public.session_members (session_id) where role = 'master';

create table if not exists public.scenes (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.sessions(id) on delete cascade,
  name          text not null default 'Nova cena' check (char_length(name) between 1 and 60),
  position      int  not null default 0,
  map_url       text,
  grid_enabled  boolean not null default true,
  grid_size     double precision not null default 70 check (grid_size between 5 and 1000),
  grid_offset_x double precision not null default 0,
  grid_offset_y double precision not null default 0,
  banner_url    text,                       -- banner exibido ao abrir a cena
  created_at    timestamptz not null default now()
);
create index if not exists scenes_session_idx on public.scenes (session_id, position);

do $$ begin
  alter table public.sessions
    add constraint sessions_active_scene_fk
    foreign key (active_scene_id) references public.scenes(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.tokens (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  scene_id   uuid not null references public.scenes(id) on delete cascade,
  name       text not null default '' check (char_length(name) <= 40),
  image_url  text,
  color      text not null default '#d3202d' check (color ~ '^#[0-9a-fA-F]{6}$'),
  x          double precision not null default 0,
  y          double precision not null default 0,
  grid_w     int not null default 1 check (grid_w between 1 and 12),
  grid_h     int not null default 1 check (grid_h between 1 and 12),
  hidden     boolean not null default false,   -- só o mestre enxerga
  owner_id   uuid references auth.users(id) on delete set null, -- jogador que pode movê-lo
  created_at timestamptz not null default now()
);
create index if not exists tokens_scene_idx on public.tokens (scene_id);
create index if not exists tokens_session_idx on public.tokens (session_id);

-- biblioteca de cinemáticas (só o mestre enxerga: evita spoiler)
create table if not exists public.cinematics (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 80),
  video_url  text not null,
  created_at timestamptz not null default now()
);
create index if not exists cinematics_session_idx on public.cinematics (session_id);

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES AUXILIARES (usadas pelas policies)
-- ---------------------------------------------------------------------
create or replace function public.is_member(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.session_members m
                 where m.session_id = p_session and m.user_id = (select auth.uid()));
$$;

create or replace function public.is_master(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.session_members m
                 where m.session_id = p_session and m.user_id = (select auth.uid())
                   and m.role = 'master');
$$;

create or replace function public.is_active_scene(p_scene uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sessions s where s.active_scene_id = p_scene);
$$;

-- caminho de storage "<session_uuid>/..." → o chamador é mestre dessa sessão?
create or replace function public.is_master_path(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f-]{36}$'
              then public.is_master(split_part(p_name, '/', 1)::uuid)
              else false end;
$$;

-- tópico "vtt:<uuid>:ctl|pres" → uuid da sessão (ou null)
create or replace function public.topic_session(p_topic text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_topic ~ '^vtt:[0-9a-f-]{36}:(ctl|pres)$'
              then substring(p_topic from 5 for 36)::uuid else null end;
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGERS DE INTEGRIDADE
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists sessions_touch on public.sessions;
create trigger sessions_touch before update on public.sessions
  for each row execute function public.touch_updated_at();

-- a cena ativa precisa pertencer à própria sessão
create or replace function public.check_active_scene()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.active_scene_id is not null and not exists (
       select 1 from public.scenes sc where sc.id = new.active_scene_id and sc.session_id = new.id) then
    raise exception 'Cena não pertence a esta sessão';
  end if;
  return new;
end $$;
drop trigger if exists sessions_check_scene on public.sessions;
create trigger sessions_check_scene before insert or update of active_scene_id on public.sessions
  for each row execute function public.check_active_scene();

-- token: cena da mesma sessão; dono (se houver) precisa ser membro
create or replace function public.check_token()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.scenes sc where sc.id = new.scene_id and sc.session_id = new.session_id) then
    raise exception 'Cena não pertence a esta sessão';
  end if;
  if new.owner_id is not null and not exists (
       select 1 from public.session_members m where m.session_id = new.session_id and m.user_id = new.owner_id) then
    raise exception 'Dono do token não participa da sessão';
  end if;
  return new;
end $$;
drop trigger if exists tokens_check on public.tokens;
create trigger tokens_check before insert or update on public.tokens
  for each row execute function public.check_token();

-- ---------------------------------------------------------------------
-- 4. PRIVILÉGIOS + RLS
--    Começa sem nada e libera só o necessário (column grants impedem, por
--    exemplo, o mestre de trocar session_id/código/dono via API).
-- ---------------------------------------------------------------------
revoke all on public.sessions, public.session_members, public.scenes,
              public.tokens, public.cinematics from anon, authenticated;

grant select on public.sessions, public.session_members, public.scenes,
                public.tokens, public.cinematics to authenticated;
grant update (name, active_scene_id, camera) on public.sessions to authenticated;
grant insert (session_id, name, position, map_url, grid_enabled, grid_size,
              grid_offset_x, grid_offset_y, banner_url) on public.scenes to authenticated;
grant update (name, position, map_url, grid_enabled, grid_size,
              grid_offset_x, grid_offset_y, banner_url) on public.scenes to authenticated;
grant delete on public.scenes to authenticated;
grant insert (session_id, scene_id, name, image_url, color, x, y, grid_w, grid_h, hidden, owner_id)
  on public.tokens to authenticated;
grant update (scene_id, name, image_url, color, x, y, grid_w, grid_h, hidden, owner_id)
  on public.tokens to authenticated;
grant delete on public.tokens to authenticated;
grant insert (session_id, title, video_url) on public.cinematics to authenticated;
grant delete on public.cinematics to authenticated;

alter table public.sessions        enable row level security;
alter table public.session_members enable row level security;
alter table public.scenes          enable row level security;
alter table public.tokens          enable row level security;
alter table public.cinematics      enable row level security;

-- sessions
drop policy if exists sessions_select on public.sessions;
create policy sessions_select on public.sessions for select to authenticated
  using (public.is_member(id));
drop policy if exists sessions_update on public.sessions;
create policy sessions_update on public.sessions for update to authenticated
  using (public.is_master(id)) with check (public.is_master(id));
-- (sem policy de INSERT/DELETE: criar sessão só via create_session())

-- session_members (somente leitura direta; mudanças via RPC)
drop policy if exists members_select on public.session_members;
create policy members_select on public.session_members for select to authenticated
  using (public.is_member(session_id));

-- scenes: mestre vê todas; os demais só a cena ativa (sem spoiler de cenas futuras)
drop policy if exists scenes_select on public.scenes;
create policy scenes_select on public.scenes for select to authenticated
  using (public.is_master(session_id)
         or (public.is_member(session_id) and public.is_active_scene(id)));
drop policy if exists scenes_insert on public.scenes;
create policy scenes_insert on public.scenes for insert to authenticated
  with check (public.is_master(session_id));
drop policy if exists scenes_update on public.scenes;
create policy scenes_update on public.scenes for update to authenticated
  using (public.is_master(session_id)) with check (public.is_master(session_id));
drop policy if exists scenes_delete on public.scenes;
create policy scenes_delete on public.scenes for delete to authenticated
  using (public.is_master(session_id));

-- tokens: mestre vê tudo; demais só tokens visíveis da cena ativa
drop policy if exists tokens_select on public.tokens;
create policy tokens_select on public.tokens for select to authenticated
  using (public.is_master(session_id)
         or (public.is_member(session_id) and not hidden and public.is_active_scene(scene_id)));
drop policy if exists tokens_insert on public.tokens;
create policy tokens_insert on public.tokens for insert to authenticated
  with check (public.is_master(session_id));
drop policy if exists tokens_update on public.tokens;
create policy tokens_update on public.tokens for update to authenticated
  using (public.is_master(session_id)) with check (public.is_master(session_id));
drop policy if exists tokens_delete on public.tokens;
create policy tokens_delete on public.tokens for delete to authenticated
  using (public.is_master(session_id));

-- cinematics: só o mestre lê/escreve
drop policy if exists cine_select on public.cinematics;
create policy cine_select on public.cinematics for select to authenticated
  using (public.is_master(session_id));
drop policy if exists cine_insert on public.cinematics;
create policy cine_insert on public.cinematics for insert to authenticated
  with check (public.is_master(session_id));
drop policy if exists cine_delete on public.cinematics;
create policy cine_delete on public.cinematics for delete to authenticated
  using (public.is_master(session_id));

-- ---------------------------------------------------------------------
-- 5. RPCs (SECURITY DEFINER) — a "porta de entrada" das ações sensíveis
-- ---------------------------------------------------------------------
create or replace function public.create_session(p_name text, p_display_name text)
returns public.sessions language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- sem 0/O/1/I
  v_code text; v_session public.sessions; v_scene uuid; i int;
begin
  if uid is null then raise exception 'Não autenticado'; end if;
  if char_length(trim(coalesce(p_display_name,''))) = 0 then raise exception 'Informe seu nome'; end if;
  if (select count(*) from public.sessions where owner_id = uid) >= 10 then
    raise exception 'Limite de 10 mesas por conta atingido';
  end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.sessions where code = v_code);
  end loop;

  insert into public.sessions (code, name, owner_id)
    values (v_code, left(coalesce(nullif(trim(p_name), ''), 'Mesa sem nome'), 60), uid)
    returning * into v_session;
  insert into public.session_members (session_id, user_id, display_name, role)
    values (v_session.id, uid, left(trim(p_display_name), 32), 'master');
  insert into public.scenes (session_id, name, position)
    values (v_session.id, 'Cena 1', 0) returning id into v_scene;
  update public.sessions set active_scene_id = v_scene where id = v_session.id
    returning * into v_session;
  return v_session;
end $$;

create or replace function public.join_session(p_code text, p_display_name text)
returns public.sessions language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_session public.sessions;
begin
  if uid is null then raise exception 'Não autenticado'; end if;
  if char_length(trim(coalesce(p_display_name,''))) = 0 then raise exception 'Informe seu nome'; end if;
  select * into v_session from public.sessions where code = upper(trim(p_code));
  if not found then raise exception 'Mesa não encontrada. Confira o código.'; end if;
  if not exists (select 1 from public.session_members where session_id = v_session.id and user_id = uid)
     and (select count(*) from public.session_members where session_id = v_session.id) >= 50 then
    raise exception 'Mesa lotada';
  end if;
  insert into public.session_members (session_id, user_id, display_name, role)
    values (v_session.id, uid, left(trim(p_display_name), 32), 'spectator')
    on conflict (session_id, user_id) do update set display_name = excluded.display_name;
  return v_session;
end $$;

create or replace function public.rename_member(p_session uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if char_length(trim(coalesce(p_name,''))) = 0 then raise exception 'Nome inválido'; end if;
  update public.session_members set display_name = left(trim(p_name), 32)
   where session_id = p_session and user_id = (select auth.uid());
end $$;

create or replace function public.set_member_role(p_session uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_master(p_session) then raise exception 'Apenas o Mestre pode fazer isso'; end if;
  if p_role not in ('player','spectator') then raise exception 'Papel inválido'; end if;
  update public.session_members set role = p_role
   where session_id = p_session and user_id = p_user and role <> 'master';
  if p_role = 'spectator' then   -- espectador não é dono de token
    update public.tokens set owner_id = null where session_id = p_session and owner_id = p_user;
  end if;
end $$;

create or replace function public.kick_member(p_session uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_master(p_session) then raise exception 'Apenas o Mestre pode fazer isso'; end if;
  delete from public.session_members where session_id = p_session and user_id = p_user and role <> 'master';
end $$;

-- jogador move APENAS token que o mestre atribuiu a ele (na cena ativa)
create or replace function public.move_token(p_token uuid, p_x double precision, p_y double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.tokens; uid uuid := (select auth.uid());
begin
  select * into t from public.tokens where id = p_token;
  if not found then raise exception 'Token não encontrado'; end if;
  if public.is_master(t.session_id) then
    update public.tokens set x = p_x, y = p_y where id = p_token;
  elsif t.owner_id = uid and not t.hidden and public.is_active_scene(t.scene_id)
        and exists (select 1 from public.session_members m
                    where m.session_id = t.session_id and m.user_id = uid and m.role = 'player') then
    update public.tokens set x = p_x, y = p_y where id = p_token;
  else
    raise exception 'Sem permissão para mover este token';
  end if;
end $$;

revoke all on function public.create_session(text,text), public.join_session(text,text),
  public.rename_member(uuid,text), public.set_member_role(uuid,uuid,text),
  public.kick_member(uuid,uuid), public.move_token(uuid,double precision,double precision)
  from public, anon;
grant execute on function public.create_session(text,text), public.join_session(text,text),
  public.rename_member(uuid,text), public.set_member_role(uuid,uuid,text),
  public.kick_member(uuid,uuid), public.move_token(uuid,double precision,double precision)
  to authenticated;

revoke all on function public.is_member(uuid), public.is_master(uuid), public.is_active_scene(uuid),
  public.is_master_path(text), public.topic_session(text) from public, anon;
grant execute on function public.is_member(uuid), public.is_master(uuid), public.is_active_scene(uuid),
  public.is_master_path(text), public.topic_session(text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. REALTIME
-- ---------------------------------------------------------------------
-- 6a. Postgres Changes: estado persistente (cena ativa, tokens, cenas, membros)
do $$ begin
  begin alter publication supabase_realtime add table public.sessions;        exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.session_members; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.scenes;          exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.tokens;          exception when duplicate_object then null; end;
end $$;

-- 6b. Broadcast/Presence em canais PRIVADOS: autorização por RLS
alter table realtime.messages enable row level security;

drop policy if exists vtt_receive on realtime.messages;
create policy vtt_receive on realtime.messages for select to authenticated
  using (realtime.messages.extension in ('broadcast','presence')
         and public.is_member(public.topic_session((select realtime.topic()))));

drop policy if exists vtt_send_pres on realtime.messages;
create policy vtt_send_pres on realtime.messages for insert to authenticated
  with check (realtime.messages.extension in ('broadcast','presence')
              and (select realtime.topic()) like '%:pres'
              and public.is_member(public.topic_session((select realtime.topic()))));

drop policy if exists vtt_send_ctl on realtime.messages;
create policy vtt_send_ctl on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'broadcast'
              and (select realtime.topic()) like '%:ctl'
              and public.is_master(public.topic_session((select realtime.topic()))));

-- ---------------------------------------------------------------------
-- 7. STORAGE (mapas, banners, tokens, vídeos) — bucket público p/ leitura,
--    escrita apenas pelo mestre, na pasta "<id-da-sessão>/..."
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vtt-media', 'vtt-media', true, 52428800,
        array['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update
  set public = true, file_size_limit = 52428800,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists vtt_media_insert on storage.objects;
create policy vtt_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'vtt-media' and public.is_master_path(name));
drop policy if exists vtt_media_update on storage.objects;
create policy vtt_media_update on storage.objects for update to authenticated
  using (bucket_id = 'vtt-media' and public.is_master_path(name));
drop policy if exists vtt_media_delete on storage.objects;
create policy vtt_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'vtt-media' and public.is_master_path(name));
