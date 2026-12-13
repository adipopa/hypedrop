alter table public.brand_campaign_creatives
  add column if not exists brand_name text;

update public.brand_campaign_creatives
set brand_name = case brand_id
  when 'cocacola' then 'Coca-Cola'
  when 'emag' then 'eMAG'
  when 'orange' then 'Orange'
  when 'takis' then 'Takis'
  when 'mastercard' then 'Mastercard'
  when 'oppo' then 'OPPO'
  else brand_id
end
where brand_name is null;

alter table public.brand_campaign_creatives
  alter column brand_name set not null;

alter table public.brand_campaign_creatives
  drop constraint if exists brand_campaign_creatives_brand_id_check,
  drop constraint if exists brand_campaign_creatives_screen_slot_check;

update public.brand_campaign_creatives
set screen_slot = 'Outer Right'
where screen_slot = 'Outer Wing';

alter table public.brand_campaign_creatives
  add constraint brand_campaign_creatives_brand_id_check
    check (length(btrim(brand_id)) between 1 and 40),
  add constraint brand_campaign_creatives_screen_slot_check
    check (screen_slot in ('Outer Left', 'Main Left', 'Center Stage', 'Main Right', 'Outer Right')),
  add constraint brand_campaign_creatives_brand_name_check
    check (length(btrim(brand_name)) between 1 and 40);

create or replace function public.save_brand_campaign(
  p_token uuid,
  p_brand_id text,
  p_promo_code text,
  p_screen_slot text
) returns json
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  bidder bigint;
  brand_name_value text := regexp_replace(btrim(coalesce(p_brand_id, '')), '[[:space:]]+', ' ', 'g');
  brand_id_value text := lower(regexp_replace(btrim(coalesce(p_brand_id, '')), '[[:space:]]+', ' ', 'g'));
  promo text := upper(coalesce(p_promo_code, ''));
  slot text := case when p_screen_slot = 'Outer Wing' then 'Outer Right' else p_screen_slot end;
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
  insert into public.brand_campaign_creatives (bidder_id, brand_id, brand_name, promo_code, screen_slot, updated_at)
  values (bidder, brand_id_value, brand_name_value, promo, slot, clock_timestamp())
  on conflict (bidder_id) do update
    set brand_id = excluded.brand_id, brand_name = excluded.brand_name,
        promo_code = excluded.promo_code, screen_slot = excluded.screen_slot,
        updated_at = excluded.updated_at;
  return json_build_object('ok', true);
end $$;

create or replace function public.get_winning_brand_campaign(p_bidder_id bigint) returns json
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select json_build_object(
    'brand_name', c.brand_name,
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
