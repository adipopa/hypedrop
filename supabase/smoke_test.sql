-- HypeDrop smoke test. Paste into Supabase → SQL Editor → Run, AFTER the migration.
-- It plays one full round with two fake bidders, checks every rule, then resets the auction.
-- Success: the output says "SMOKE TEST PASSED". Any failure stops with the rule that broke.
-- Note: it resets the auction, so don't run it during a live round.
do $$
declare
  k text := 'smoke-test-key';
  a json; b json; st json;
  ta uuid; tb uuid;
begin
  insert into presenter_key values (k) on conflict do nothing;
  perform reset_auction(k);

  -- joining
  a := join_auction('Alice');
  b := join_auction('alice');
  assert b->>'nickname' = 'alice 2', 'duplicate nickname should get a " 2" suffix, got ' || (b->>'nickname');
  ta := (a->>'token')::uuid; tb := (b->>'token')::uuid;
  assert (join_auction('ignored', ta))->>'bidder_id' = a->>'bidder_id', 'rejoin with token should return the same bidder';
  begin perform join_auction('   '); raise exception 'expected NICK_INVALID'; exception when others then assert sqlerrm = 'NICK_INVALID', sqlerrm; end;
  begin perform join_auction('pizda123'); raise exception 'expected NICK_BLOCKED'; exception when others then assert sqlerrm = 'NICK_BLOCKED', sqlerrm; end;

  -- give both a known budget so the test is deterministic
  update bidder_secrets set budget = 3000 where token in (ta, tb);

  -- lifecycle guards
  begin perform place_bid(ta, 500); raise exception 'expected AUCTION_NOT_OPEN'; exception when others then assert sqlerrm = 'AUCTION_NOT_OPEN', sqlerrm; end;
  begin perform start_auction('wrong-key'); raise exception 'expected BAD_KEY'; exception when others then assert sqlerrm = 'BAD_KEY', sqlerrm; end;
  perform start_auction(k);
  assert (select duration_s = 30 from auction where id = 1), 'auction duration should be 30 seconds';
  assert (select ends_at = started_at + interval '30 seconds' from auction where id = 1), 'auction should end 30 seconds after it starts';
  begin perform start_auction(k); raise exception 'expected AUCTION_NOT_LOBBY'; exception when others then assert sqlerrm = 'AUCTION_NOT_LOBBY', sqlerrm; end;

  -- bidding rules
  begin perform place_bid(ta, 490); raise exception 'expected BID_TOO_LOW'; exception when others then assert sqlerrm = 'BID_TOO_LOW', sqlerrm; end;
  perform place_bid(ta, 500);
  begin perform place_bid(ta, 510); raise exception 'expected ALREADY_TOP'; exception when others then assert sqlerrm = 'ALREADY_TOP', sqlerrm; end;
  begin perform place_bid(tb, 505); raise exception 'expected BID_NOT_STEP'; exception when others then assert sqlerrm = 'BID_NOT_STEP', sqlerrm; end;
  begin perform place_bid(tb, 500); raise exception 'expected BID_TOO_LOW'; exception when others then assert sqlerrm = 'BID_TOO_LOW', sqlerrm; end;
  perform place_bid(tb, 510);
  begin perform place_bid(ta, 510); raise exception 'expected BID_TOO_LOW (same amount twice)'; exception when others then assert sqlerrm = 'BID_TOO_LOW', sqlerrm; end;
  begin perform place_bid(ta, 9000); raise exception 'expected OVER_BUDGET'; exception when others then assert sqlerrm = 'OVER_BUDGET', sqlerrm; end;
  begin perform place_bid('00000000-0000-0000-0000-000000000000', 600); raise exception 'expected UNKNOWN_BIDDER'; exception when others then assert sqlerrm = 'UNKNOWN_BIDDER', sqlerrm; end;

  -- anti-snipe: a bid with 3 s left pushes the end to about 10 s from now
  update auction set ends_at = clock_timestamp() + interval '3 seconds' where id = 1;
  perform place_bid(ta, 520);
  assert (select ends_at from auction) > clock_timestamp() + interval '9 seconds', 'late bid should extend the timer';

  -- closing
  begin perform close_auction(); raise exception 'expected AUCTION_NOT_ENDED'; exception when others then assert sqlerrm = 'AUCTION_NOT_ENDED', sqlerrm; end;
  update auction set ends_at = clock_timestamp() - interval '1 second' where id = 1;
  begin perform place_bid(tb, 530); raise exception 'expected AUCTION_ENDED'; exception when others then assert sqlerrm = 'AUCTION_ENDED', sqlerrm; end;
  perform close_auction();
  perform close_auction();   -- second call is a no-op
  st := get_state();
  assert st->'auction'->>'status' = 'closed', 'auction should be closed';
  assert (select amount from bids where id = (st->'auction'->>'winner_bid_id')::bigint) = 520, 'winner should be the 520 € bid';
  assert json_array_length(st->'bids') = 3, 'should have 3 accepted bids';
  begin perform join_auction('Late'); raise exception 'expected AUCTION_CLOSED'; exception when others then assert sqlerrm = 'AUCTION_CLOSED', sqlerrm; end;

  -- reset
  perform reset_auction(k);
  st := get_state();
  assert st->'auction'->>'status' = 'lobby' and json_array_length(st->'bidders') = 0 and json_array_length(st->'bids') = 0, 'reset should empty everything';

  delete from presenter_key where key = k;
  raise notice 'SMOKE TEST PASSED';
end $$;

-- Should list the 3 tables. If it returns nothing, realtime updates won't arrive:
select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1;
