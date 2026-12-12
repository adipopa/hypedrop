-- HypeDrop live auction: one auction, one round, many phones.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run once on a fresh project.
-- Every write goes through a SECURITY DEFINER function that checks the rules under a row lock.
-- Error codes are raised as the exception message (e.g. 'BID_TOO_LOW') and mapped to copy in the browser.

-- ---------- tables ----------
create table if not exists public.auction (
  id            int primary key default 1 check (id = 1),
  status        text not null default 'lobby' check (status in ('lobby', 'open', 'closed')),
  opening_bid   int  not null default 500,
  min_raise     int  not null default 10,
  duration_s    int  not null default 45,
  snipe_s       int  not null default 10,
  started_at    timestamptz,
  ends_at       timestamptz,
  winner_bid_id bigint
);
insert into public.auction (id) values (1) on conflict (id) do nothing;

create table if not exists public.bidders (
  id        bigint generated always as identity primary key,
  nickname  text not null,
  joined_at timestamptz not null default now()
);

-- Private per-bidder data: never readable by the public key.
create table if not exists public.bidder_secrets (
  bidder_id bigint primary key references public.bidders (id) on delete cascade,
  token     uuid not null unique default gen_random_uuid(),
  budget    int  not null
);

create table if not exists public.bids (
  id         bigint generated always as identity primary key,
  bidder_id  bigint not null references public.bidders (id) on delete cascade,
  amount     int not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists bids_amount_idx on public.bids (amount desc);

-- The presenter key unlocks start and reset. Insert it yourself after running this file:
--   insert into presenter_key values ('some-long-random-string');
create table if not exists public.presenter_key (key text primary key);

-- ---------- access: read-only public tables, everything else via functions ----------
alter table public.auction        enable row level security;
alter table public.bidders        enable row level security;
alter table public.bidder_secrets enable row level security;
alter table public.bids           enable row level security;
alter table public.presenter_key  enable row level security;

drop policy if exists "public read" on public.auction;
drop policy if exists "public read" on public.bidders;
drop policy if exists "public read" on public.bids;
create policy "public read" on public.auction for select to anon, authenticated using (true);
create policy "public read" on public.bidders for select to anon, authenticated using (true);
create policy "public read" on public.bids    for select to anon, authenticated using (true);

revoke insert, update, delete, truncate on public.auction, public.bidders, public.bids from anon, authenticated;
revoke all on public.bidder_secrets, public.presenter_key from anon, authenticated;

-- ---------- helpers ----------
create or replace function public.nickname_blocked(p text) returns boolean
language sql immutable set search_path = public as $$
  select exists (
    select 1 from unnest(array[
      'fuck','shit','cunt','bitch','pussy','whore','slut','nigg','nazi','hitler','porn','penis','vagina',
      'pula','pizda','muie','cacat','futu','curva','labagiu','bulangiu','coaie','handicapat'
    ]) w
    where regexp_replace(lower(p), '[^a-z]', '', 'g') like '%' || w || '%'
  );
$$;

create or replace function public.check_presenter(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_key is null or not exists (select 1 from presenter_key where key = p_key) then
    raise exception 'BAD_KEY';
  end if;
end $$;

-- ---------- snapshot ----------
create or replace function public.get_state() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'server_now', clock_timestamp(),
    'auction', (select row_to_json(a) from auction a where id = 1),
    'bidders', coalesce((select json_agg(json_build_object('id', id, 'nickname', nickname, 'joined_at', joined_at) order by id) from bidders), '[]'::json),
    'bids',    coalesce((select json_agg(json_build_object('id', id, 'bidder_id', bidder_id, 'amount', amount, 'created_at', created_at) order by id) from bids), '[]'::json)
  );
$$;

-- ---------- join ----------
create or replace function public.join_auction(p_nickname text, p_token uuid default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  a auction;
  nick text := btrim(coalesce(p_nickname, ''));
  base text;
  n int := 2;
  new_id bigint;
  s bidder_secrets;
begin
  -- Rejoin with a known token (page reload): hand back the same bidder.
  if p_token is not null then
    select * into s from bidder_secrets where token = p_token;
    if found then
      return json_build_object('token', s.token, 'bidder_id', s.bidder_id, 'budget', s.budget,
        'nickname', (select nickname from bidders where id = s.bidder_id));
    end if;
  end if;

  if char_length(nick) < 1 or char_length(nick) > 16 then raise exception 'NICK_INVALID'; end if;
  if nickname_blocked(nick) then raise exception 'NICK_BLOCKED'; end if;

  select * into a from auction where id = 1 for update;   -- serialises joins so names stay unique
  if a.status = 'closed' then raise exception 'AUCTION_CLOSED'; end if;

  base := nick;
  while exists (select 1 from bidders where lower(nickname) = lower(nick)) loop
    nick := left(base, 16 - char_length(' ' || n)) || ' ' || n;
    n := n + 1;
  end loop;

  insert into bidders (nickname) values (nick) returning id into new_id;
  insert into bidder_secrets (bidder_id, budget)
    values (new_id, 1000 + floor(random() * 41)::int * 100)
    returning * into s;

  return json_build_object('token', s.token, 'bidder_id', new_id, 'nickname', nick, 'budget', s.budget);
end $$;

-- ---------- bid ----------
create or replace function public.place_bid(p_token uuid, p_amount int) returns json
language plpgsql security definer set search_path = public as $$
declare
  a auction;
  s bidder_secrets;
  top bids;
  min_ok int;
  now_ts timestamptz;
  new_id bigint;
begin
  select * into a from auction where id = 1 for update;   -- one bid at a time: the second identical bid sees the first
  now_ts := clock_timestamp();

  select * into s from bidder_secrets where token = p_token;
  if not found then raise exception 'UNKNOWN_BIDDER'; end if;
  if a.status <> 'open' then raise exception 'AUCTION_NOT_OPEN'; end if;
  if now_ts >= a.ends_at then raise exception 'AUCTION_ENDED'; end if;
  if p_amount is null or p_amount % 10 <> 0 then raise exception 'BID_NOT_STEP'; end if;

  select * into top from bids order by amount desc, id asc limit 1;
  if found and top.bidder_id = s.bidder_id then raise exception 'ALREADY_TOP'; end if;
  min_ok := case when top.id is null then a.opening_bid else top.amount + a.min_raise end;
  if p_amount < min_ok then raise exception 'BID_TOO_LOW'; end if;
  if p_amount > s.budget then raise exception 'OVER_BUDGET'; end if;

  insert into bids (bidder_id, amount, created_at) values (s.bidder_id, p_amount, now_ts) returning id into new_id;

  -- Anti-snipe: a bid in the last snipe_s seconds pushes the end out to now + snipe_s.
  if a.ends_at - now_ts < make_interval(secs => a.snipe_s) then
    update auction set ends_at = now_ts + make_interval(secs => a.snipe_s) where id = 1;
  end if;

  return json_build_object('bid_id', new_id);
end $$;

-- ---------- lifecycle ----------
create or replace function public.start_auction(p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare a auction; now_ts timestamptz := clock_timestamp();
begin
  perform check_presenter(p_key);
  select * into a from auction where id = 1 for update;
  if a.status <> 'lobby' then raise exception 'AUCTION_NOT_LOBBY'; end if;
  update auction set status = 'open', started_at = now_ts,
    ends_at = now_ts + make_interval(secs => a.duration_s), winner_bid_id = null
  where id = 1;
end $$;

-- No key needed: it only closes an auction whose timer has already run out,
-- so the projector and every phone can all call it at zero and the first one wins.
create or replace function public.close_auction() returns void
language plpgsql security definer set search_path = public as $$
declare a auction;
begin
  select * into a from auction where id = 1 for update;
  if a.status <> 'open' then return; end if;
  if clock_timestamp() < a.ends_at then raise exception 'AUCTION_NOT_ENDED'; end if;
  update auction set status = 'closed',
    winner_bid_id = (select id from bids order by amount desc, id asc limit 1)
  where id = 1;
end $$;

create or replace function public.reset_auction(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_presenter(p_key);
  perform 1 from auction where id = 1 for update;
  delete from bids where true;
  delete from bidders where true;   -- cascades to bidder_secrets
  update auction set status = 'lobby', started_at = null, ends_at = null, winner_bid_id = null where id = 1;
end $$;

-- ---------- function grants ----------
revoke all on function public.nickname_blocked(text), public.check_presenter(text) from public, anon, authenticated;
revoke all on function public.get_state(), public.join_auction(text, uuid), public.place_bid(uuid, int),
  public.start_auction(text), public.close_auction(), public.reset_auction(text) from public;
grant execute on function public.get_state(), public.join_auction(text, uuid), public.place_bid(uuid, int),
  public.start_auction(text), public.close_auction(), public.reset_auction(text) to anon, authenticated;

-- ---------- realtime ----------
alter table public.auction replica identity full;
alter table public.bids    replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.auction; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.bidders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.bids;    exception when duplicate_object then null; end;
end $$;
