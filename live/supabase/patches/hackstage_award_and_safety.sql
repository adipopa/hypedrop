-- Apply in Supabase SQL Editor before launch.
alter table public.auction add column if not exists snipe_extensions int not null default 0;
alter table public.auction add column if not exists snipe_extension_total_s int not null default 0;

create or replace function public.nickname_blocked(p text) returns boolean
language sql immutable set search_path = public as $$
  with normalized as (
    select regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(lower(coalesce(p, '')), '0', 'o', 'g'),
                  '1', 'i', 'g'),
                '3', 'e', 'g'),
              '4', 'a', 'g'),
            '5', 's', 'g'),
          '7', 't', 'g'),
        '@', 'a', 'g'),
      '[^a-z]', '', 'g'
    ) as s
  )
  select exists (
    select 1
    from normalized n
    cross join unnest(array[
      'fuck','shit','cunt','bitch','pussy','whore','slut','nigg','nazi','hitler','porn','penis','vagina',
      'pula','pizda','muie','cacat','futu','curva','labagiu','bulangiu','coaie'
    ]) w
    where n.s like w || '%' or n.s like '%' || w
  );
$$;

create or replace function public.place_bid(p_token uuid, p_amount int) returns json
language plpgsql security definer set search_path = public as $$
declare
  a auction; s bidder_secrets; top bids; min_ok int; now_ts timestamptz; new_id bigint;
  extension_s int;
begin
  select * into a from auction where id = 1 for update;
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
  if a.ends_at - now_ts < make_interval(secs => a.snipe_s)
     and a.snipe_extensions < 3
     and a.snipe_extension_total_s < 20 then
    extension_s := least(a.snipe_s, 20 - a.snipe_extension_total_s);
    update auction
      set ends_at = greatest(ends_at, now_ts + make_interval(secs => extension_s)),
          snipe_extensions = snipe_extensions + 1,
          snipe_extension_total_s = snipe_extension_total_s + extension_s
      where id = 1;
  end if;
  return json_build_object('bid_id', new_id);
end $$;

drop function if exists public.close_auction();
create or replace function public.close_auction(p_force boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare a auction;
begin
  select * into a from auction where id = 1 for update;
  if a.status <> 'open' then return; end if;
  if not p_force and clock_timestamp() < a.ends_at then raise exception 'AUCTION_NOT_ENDED'; end if;
  update auction set status = 'closed',
    winner_bid_id = (select id from bids order by amount desc, id asc limit 1)
  where id = 1;
end $$;

grant execute on function public.close_auction(boolean) to anon, authenticated;
