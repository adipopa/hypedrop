-- Brand campaign metadata is separate from the auction RPC contracts.
create table if not exists public.brand_campaign_creatives (
  bidder_id bigint primary key references public.bidders (id) on delete cascade,
  brand_id text not null check (brand_id in ('cocacola', 'emag', 'orange', 'takis', 'mastercard', 'oppo')),
  promo_code text not null check (promo_code ~ '^[A-Z0-9]{1,10}$'),
  screen_slot text not null check (screen_slot in ('Main Left', 'Main Right', 'Outer Wing')),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.brand_campaign_creatives enable row level security;
revoke all on public.brand_campaign_creatives from public, anon, authenticated;

create or replace function public.save_brand_campaign(
  p_token uuid,
  p_brand_id text,
  p_promo_code text,
  p_screen_slot text
) returns json
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  bidder bigint;
  brand text := lower(coalesce(p_brand_id, ''));
  promo text := upper(coalesce(p_promo_code, ''));
begin
  select bidder_id into bidder from public.bidder_secrets where token = p_token;
  if bidder is null then raise exception 'UNKNOWN_BIDDER'; end if;
  if brand not in ('cocacola', 'emag', 'orange', 'takis', 'mastercard', 'oppo') then
    raise exception 'BRAND_INVALID';
  end if;
  if promo !~ '^[A-Z0-9]{1,10}$' then raise exception 'PROMO_INVALID'; end if;
  if p_screen_slot not in ('Main Left', 'Main Right', 'Outer Wing') then raise exception 'SLOT_INVALID'; end if;
  insert into public.brand_campaign_creatives (bidder_id, brand_id, promo_code, screen_slot, updated_at)
  values (bidder, brand, promo, p_screen_slot, clock_timestamp())
  on conflict (bidder_id) do update
    set brand_id = excluded.brand_id, promo_code = excluded.promo_code,
        screen_slot = excluded.screen_slot, updated_at = excluded.updated_at;
  return json_build_object('ok', true);
end $$;

create or replace function public.get_winning_brand_campaign(p_bidder_id bigint) returns json
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select json_build_object(
    'brand_id', c.brand_id,
    'promo_code', c.promo_code,
    'screen_slot', c.screen_slot
  )
  from public.auction a
  join public.bids b on b.id = a.winner_bid_id
  join public.brand_campaign_creatives c on c.bidder_id = b.bidder_id
  where a.id = 1 and a.status = 'closed' and b.bidder_id = p_bidder_id;
$$;

revoke all on function public.save_brand_campaign(uuid, text, text, text) from public;
revoke all on function public.get_winning_brand_campaign(bigint) from public;
grant execute on function public.save_brand_campaign(uuid, text, text, text) to anon, authenticated;
grant execute on function public.get_winning_brand_campaign(bigint) to anon, authenticated;
