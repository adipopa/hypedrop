-- Use a 30-second timer for all newly started auctions.
alter table public.auction
  alter column duration_s set default 30;

update public.auction
set duration_s = 30
where id = 1;
