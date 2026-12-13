alter table public.brand_campaign_creatives
  add column if not exists offer_type text not null default 'flash_deal';

alter table public.brand_campaign_creatives
  drop constraint if exists brand_campaign_creatives_offer_type_check;

alter table public.brand_campaign_creatives
  add constraint brand_campaign_creatives_offer_type_check
    check (offer_type in ('flash_deal', 'stand_traffic', 'qr_activation'));

drop function if exists public.save_brand_campaign(uuid, text, text, text);

create or replace function public.save_brand_campaign(
  p_token uuid,
  p_brand_id text,
  p_promo_code text,
  p_screen_slot text,
  p_offer_type text default 'flash_deal'
) returns json
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  bidder bigint;
  brand_name_value text := regexp_replace(btrim(coalesce(p_brand_id, '')), '[[:space:]]+', ' ', 'g');
  brand_id_value text := lower(regexp_replace(btrim(coalesce(p_brand_id, '')), '[[:space:]]+', ' ', 'g'));
  promo text := upper(coalesce(p_promo_code, ''));
  slot text := case when p_screen_slot = 'Outer Wing' then 'Outer Right' else p_screen_slot end;
  offer text := coalesce(p_offer_type, 'flash_deal');
begin
  select bidder_id into bidder from public.bidder_secrets where token = p_token;
  if bidder is null then raise exception 'UNKNOWN_BIDDER'; end if;
  if length(brand_name_value) not between 1 and 40 or brand_name_value ~ '[[:cntrl:]]' then
    raise exception 'BRAND_NAME_INVALID';
  end if;
  if promo !~ '^[A-Z0-9]{1,10}$' then raise exception 'PROMO_INVALID'; end if;
  if slot not in ('Outer Left', 'Main Left', 'Center Stage', 'Main Right', 'Outer Right') then
    raise exception 'SLOT_INVALID';
  end if;
  if offer not in ('flash_deal', 'stand_traffic', 'qr_activation') then
    raise exception 'OFFER_TYPE_INVALID';
  end if;
  insert into public.brand_campaign_creatives (bidder_id, brand_id, brand_name, promo_code, screen_slot, offer_type, updated_at)
  values (bidder, brand_id_value, brand_name_value, promo, slot, offer, clock_timestamp())
  on conflict (bidder_id) do update
    set brand_id = excluded.brand_id, brand_name = excluded.brand_name,
        promo_code = excluded.promo_code, screen_slot = excluded.screen_slot,
        offer_type = excluded.offer_type, updated_at = excluded.updated_at;
  return json_build_object('ok', true);
end $$;

create or replace function public.get_winning_brand_campaign(p_bidder_id bigint) returns json
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select json_build_object(
    'brand_name', c.brand_name,
    'promo_code', c.promo_code,
    'screen_slot', c.screen_slot,
    'offer_type', c.offer_type
  )
  from public.auction a
  join public.bids b on b.id = a.winner_bid_id
  join public.brand_campaign_creatives c on c.bidder_id = b.bidder_id
  where a.id = 1 and a.status = 'closed' and b.bidder_id = p_bidder_id;
$$;

create or replace function public.get_live_top_campaign(p_bidder_id bigint) returns json
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select json_build_object('offer_type', c.offer_type)
  from public.auction a
  join public.bids b on b.id = (select id from public.bids order by amount desc, id asc limit 1)
  join public.brand_campaign_creatives c on c.bidder_id = b.bidder_id
  where a.id = 1 and a.status = 'open' and b.bidder_id = p_bidder_id;
$$;

revoke all on function public.save_brand_campaign(uuid, text, text, text, text) from public;
grant execute on function public.save_brand_campaign(uuid, text, text, text, text) to anon, authenticated;
revoke all on function public.get_live_top_campaign(bigint) from public;
grant execute on function public.get_live_top_campaign(bigint) to anon, authenticated;

create table if not exists public.ballad_guard_state (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  paused_at timestamptz
);
insert into public.ballad_guard_state (id) values (1) on conflict (id) do nothing;
alter table public.ballad_guard_state enable row level security;
revoke all on public.ballad_guard_state from public, anon, authenticated;

create or replace function public.get_ballad_guard() returns json
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select json_build_object('enabled', enabled, 'paused_at', paused_at)
  from public.ballad_guard_state where id = 1;
$$;

create or replace function public.set_ballad_guard(p_enabled boolean) returns json
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  guard public.ballad_guard_state;
  auction_row public.auction;
  now_ts timestamptz := clock_timestamp();
  pause_started timestamptz;
begin
  select * into auction_row from public.auction where id = 1 for update;
  select * into guard from public.ballad_guard_state where id = 1 for update;

  if coalesce(p_enabled, false) and not guard.enabled then
    update public.ballad_guard_state set enabled = true, paused_at = now_ts where id = 1;
    pause_started := now_ts;
  elsif not coalesce(p_enabled, false) and guard.enabled then
    if auction_row.status = 'open' and auction_row.ends_at is not null and guard.paused_at is not null then
      update public.auction
      set ends_at = ends_at + greatest(interval '0 seconds', now_ts - guard.paused_at)
      where id = 1;
    end if;
    update public.ballad_guard_state set enabled = false, paused_at = null where id = 1;
  else
    pause_started := guard.paused_at;
  end if;

  return json_build_object('enabled', coalesce(p_enabled, false), 'paused_at', pause_started);
end $$;

create or replace function public.enforce_ballad_guard()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name = 'bids' then
    if exists (select 1 from public.ballad_guard_state where id = 1 and enabled) then
      raise exception 'AD_PAUSED';
    end if;
    return new;
  end if;

  if old.status is distinct from new.status and new.status = 'lobby' then
    update public.ballad_guard_state set enabled = false, paused_at = null where id = 1;
  elsif old.status is distinct from new.status and new.status in ('open', 'closed')
      and exists (select 1 from public.ballad_guard_state where id = 1 and enabled) then
    raise exception 'AD_PAUSED';
  end if;
  return new;
end $$;

drop trigger if exists ballad_guard_bid_insert on public.bids;
create trigger ballad_guard_bid_insert before insert on public.bids
  for each row execute function public.enforce_ballad_guard();
drop trigger if exists ballad_guard_auction_transition on public.auction;
create trigger ballad_guard_auction_transition before update of status on public.auction
  for each row execute function public.enforce_ballad_guard();

revoke all on function public.get_ballad_guard(), public.set_ballad_guard(boolean), public.enforce_ballad_guard() from public;
grant execute on function public.get_ballad_guard() to anon, authenticated;
grant execute on function public.set_ballad_guard(boolean) to service_role;
