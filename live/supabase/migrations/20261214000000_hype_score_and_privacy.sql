-- Hype Score: store short-lived per-device scores privately and expose only a
-- sanitized aggregate. Presenter-only operations are proxied by the Vercel API.

create table if not exists public.hype_device_scores (
  device_hash text primary key,
  score numeric(5,4) not null check (score between 0 and 1),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.hype_public_state (
  id int primary key default 1 check (id = 1),
  source_mode text not null default 'simulation'
    check (source_mode in ('mobile', 'foh', 'simulation', 'external_feed')),
  hype_score numeric(5,4) not null default 0 check (hype_score between 0 and 1),
  active_devices int not null default 0 check (active_devices >= 0),
  score_trend numeric(7,4) not null default 0,
  peak_eta_seconds numeric(6,2),
  window_active boolean not null default false,
  auto_open boolean not null default false,
  updated_at timestamptz not null default clock_timestamp()
);
insert into public.hype_public_state (id) values (1) on conflict (id) do nothing;

-- A safe Realtime signal: it contains no bidder, nickname, or bid information.
create table if not exists public.auction_public_marker (
  id int primary key default 1 check (id = 1),
  updated_at timestamptz not null default clock_timestamp()
);
insert into public.auction_public_marker (id) values (1) on conflict (id) do nothing;

alter table public.hype_device_scores enable row level security;
alter table public.hype_public_state enable row level security;
alter table public.auction_public_marker enable row level security;

drop policy if exists "public read hype state" on public.hype_public_state;
create policy "public read hype state" on public.hype_public_state
  for select to anon, authenticated using (true);
drop policy if exists "public read auction marker" on public.auction_public_marker;
create policy "public read auction marker" on public.auction_public_marker
  for select to anon, authenticated using (true);

revoke all on public.hype_device_scores, public.hype_public_state, public.auction_public_marker
  from public, anon, authenticated;
grant select on public.hype_public_state, public.auction_public_marker to anon, authenticated;

-- Raw auction rows are no longer directly readable. The public RPC below returns
-- a masked, reduced projection required by the demo UI.
drop policy if exists "public read" on public.auction;
drop policy if exists "public read" on public.bidders;
drop policy if exists "public read" on public.bids;
revoke all on public.auction, public.bidders, public.bids from anon, authenticated;

create or replace function public.touch_auction_public_marker()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.auction_public_marker set updated_at = clock_timestamp() where id = 1;
  return null;
end $$;

drop trigger if exists auction_public_marker_auction on public.auction;
create trigger auction_public_marker_auction after insert or update or delete on public.auction
  for each statement execute function public.touch_auction_public_marker();
drop trigger if exists auction_public_marker_bidders on public.bidders;
create trigger auction_public_marker_bidders after insert or update or delete on public.bidders
  for each statement execute function public.touch_auction_public_marker();
drop trigger if exists auction_public_marker_bids on public.bids;
create trigger auction_public_marker_bids after insert or update or delete on public.bids
  for each statement execute function public.touch_auction_public_marker();

create or replace function public.get_state() returns json
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select json_build_object(
    'server_now', clock_timestamp(),
    'auction', (
      select json_build_object(
        'status', a.status, 'opening_bid', a.opening_bid, 'min_raise', a.min_raise,
        'duration_s', a.duration_s, 'snipe_s', a.snipe_s, 'started_at', a.started_at,
        'ends_at', a.ends_at, 'winner_bid_id', a.winner_bid_id
      ) from public.auction a where a.id = 1
    ),
    'bidders', coalesce((
      select json_agg(json_build_object(
        'id', ranked.id,
        'nickname', 'Participant ' || lpad(ranked.position::text, 3, '0'),
        'joined_at', ranked.joined_at
      ) order by ranked.id)
      from (
        select b.id, b.joined_at, row_number() over (order by b.id) as position
        from public.bidders b
      ) ranked
    ), '[]'::json),
    'bids', coalesce((
      select json_agg(json_build_object(
        'id', best.id, 'bidder_id', best.bidder_id,
        'amount', best.amount, 'created_at', best.created_at
      ) order by best.amount desc, best.id)
      from (
        select distinct on (b.bidder_id) b.id, b.bidder_id, b.amount, b.created_at
        from public.bids b
        order by b.bidder_id, b.amount desc, b.id
      ) best
    ), '[]'::json)
  );
$$;

create or replace function public.set_hype_mode(p_source text, p_auto_open boolean)
returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_source is null or p_source not in ('mobile', 'foh', 'simulation', 'external_feed') then
    raise exception 'INVALID_HYPE_SOURCE';
  end if;
  delete from public.hype_device_scores;
  update public.hype_public_state set
    source_mode = p_source, auto_open = coalesce(p_auto_open, false),
    hype_score = 0, active_devices = 0, score_trend = 0,
    peak_eta_seconds = null, window_active = false,
    updated_at = clock_timestamp()
  where id = 1;
end $$;

create or replace function public.get_hype_state()
returns json
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  state public.hype_public_state;
  devices int;
  score numeric(5,4);
begin
  select * into state from public.hype_public_state where id = 1 for update;
  if state.source_mode = 'mobile' then
    delete from public.hype_device_scores
      where updated_at < clock_timestamp() - interval '12 seconds';
    select count(*), coalesce(avg(h.score), 0)
      into devices, score from public.hype_device_scores h;
    if devices <> state.active_devices or score <> state.hype_score then
      update public.hype_public_state set
        hype_score = score,
        active_devices = devices,
        score_trend = 0,
        peak_eta_seconds = null,
        window_active = false,
        updated_at = clock_timestamp()
      where id = 1 returning * into state;
    end if;
  elsif state.updated_at < clock_timestamp() - interval '12 seconds' and
      (state.hype_score <> 0 or state.active_devices <> 0 or state.window_active) then
    update public.hype_public_state set
      hype_score = 0, active_devices = 0, score_trend = 0,
      peak_eta_seconds = null, window_active = false,
      updated_at = clock_timestamp()
    where id = 1 returning * into state;
  end if;
  return to_json(state);
end $$;

create or replace function public.submit_hype_score(
  p_source text, p_score numeric, p_device_hash text, p_timestamp timestamptz
) returns json
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  current_state public.hype_public_state;
  next_score numeric(5,4);
  next_trend numeric(7,4);
  eta numeric(6,2);
  device_count int;
  sample_age numeric;
  window_now boolean;
begin
  if p_source is null or p_source not in ('mobile', 'foh', 'simulation', 'external_feed') then
    raise exception 'INVALID_HYPE_SOURCE';
  end if;
  if p_score is null or p_score < 0 or p_score > 1 then
    raise exception 'INVALID_HYPE_SCORE';
  end if;
  if p_timestamp is null or abs(extract(epoch from (clock_timestamp() - p_timestamp))) > 30 then
    raise exception 'STALE_HYPE_SCORE';
  end if;

  select * into current_state from public.hype_public_state where id = 1 for update;
  if current_state.source_mode <> p_source then raise exception 'HYPE_SOURCE_MISMATCH'; end if;

  if p_source = 'mobile' then
    if p_device_hash is null or p_device_hash !~ '^[a-f0-9]{64}$' then
      raise exception 'INVALID_HYPE_DEVICE';
    end if;
    if exists (
      select 1 from public.hype_device_scores
      where device_hash = p_device_hash and updated_at > clock_timestamp() - interval '1 second'
    ) then
      raise exception 'HYPE_RATE_LIMITED';
    end if;
    delete from public.hype_device_scores
      where updated_at < clock_timestamp() - interval '12 seconds';
    insert into public.hype_device_scores (device_hash, score, updated_at)
      values (p_device_hash, p_score, clock_timestamp())
      on conflict (device_hash) do update
        set score = excluded.score, updated_at = excluded.updated_at;
    select count(*), coalesce(avg(score), 0)
      into device_count, next_score
      from public.hype_device_scores
      where updated_at >= clock_timestamp() - interval '12 seconds';
  else
    if p_source not in ('foh', 'simulation', 'external_feed') then
      raise exception 'INVALID_HYPE_SOURCE';
    end if;
    device_count := 1;
    next_score := p_score;
  end if;

  sample_age := greatest(.5, extract(epoch from (clock_timestamp() - current_state.updated_at)));
  next_trend := greatest(-1, least(1,
    current_state.score_trend * .6 +
    ((next_score - current_state.hype_score) / sample_age) * .4
  ));
  eta := case
    when next_trend > .005 and next_score >= .55
      then greatest(0, least(60, (.95 - next_score) / next_trend))
    else null
  end;
  window_now := coalesce(eta between 0 and 6, false) and
    (p_source <> 'mobile' or device_count >= 3);

  update public.hype_public_state set
    hype_score = next_score,
    active_devices = device_count,
    score_trend = next_trend,
    peak_eta_seconds = eta,
    window_active = window_now,
    updated_at = clock_timestamp()
  where id = 1
  returning * into current_state;

  -- The public mobile feed is advisory by default. If an operator explicitly
  -- enables auto-open, only a rising aggregate from at least three phones can
  -- open the one demo auction.
  if window_now and current_state.auto_open then
    update public.auction set
      status = 'open',
      started_at = clock_timestamp(),
      ends_at = clock_timestamp() + make_interval(secs => duration_s),
      winner_bid_id = null
    where id = 1 and status = 'lobby';
  end if;
  return to_json(current_state);
end $$;

revoke all on function public.touch_auction_public_marker(),
  public.set_hype_mode(text, boolean),
  public.submit_hype_score(text, numeric, text, timestamptz),
  public.get_hype_state()
  from public, anon, authenticated;
grant execute on function public.set_hype_mode(text, boolean),
  public.submit_hype_score(text, numeric, text, timestamptz) to service_role;
grant execute on function public.get_hype_state() to anon, authenticated;

alter function public.nickname_blocked(text) set search_path = pg_catalog, public, pg_temp;
alter function public.check_presenter(text) set search_path = pg_catalog, public, pg_temp;
alter function public.join_auction(text, uuid) set search_path = pg_catalog, public, pg_temp;
alter function public.place_bid(uuid, integer) set search_path = pg_catalog, public, pg_temp;
alter function public.start_auction(text) set search_path = pg_catalog, public, pg_temp;
alter function public.close_auction() set search_path = pg_catalog, public, pg_temp;
alter function public.reset_auction(text) set search_path = pg_catalog, public, pg_temp;

-- Presenters authenticate through the server-side session API. Anon clients can
-- no longer call these privileged RPCs directly, even if they discover the key.
revoke execute on function public.start_auction(text), public.reset_auction(text)
  from public, anon, authenticated;
grant execute on function public.start_auction(text), public.reset_auction(text) to service_role;

alter table public.hype_public_state replica identity full;
alter table public.auction_public_marker replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.hype_public_state; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.auction_public_marker; exception when duplicate_object then null; end;
end $$;
