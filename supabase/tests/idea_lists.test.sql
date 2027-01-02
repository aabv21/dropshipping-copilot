-- idea_lists: what a page had on a day, as the person copied it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

insert into public.invitations (email) values ('user-a@example.com'), ('user-b@example.com');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-a@example.com', '{}', '{}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'user-b@example.com', '{}', '{}');
insert into public.idea_lists (user_id, page, day, names) values ('22222222-2222-2222-2222-222222222222', 'tiktok', '2026-12-23', '{Theirs}'), ('22222222-2222-2222-2222-222222222222', 'mercadolibre', '2026-01-01', '{Theirs}');

set local role anon;
select throws_ok($$ select * from public.idea_lists $$, '42501', null, 'anon cannot read the lists');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

create function pg_temp.paste(p_names text[], p_day date default '2026-12-23', p_page text default 'mercadolibre') returns void language sql as $$
  insert into public.idea_lists (page, day, names) values (p_page, p_day, p_names) on conflict (user_id, page, day) do update set names = excluded.names;
$$;

-- What is accepted, and what isn't.
select lives_ok($$ select pg_temp.paste('{Lámpara de luna,Termo}') $$, 'a list is kept');
select lives_ok($$ select pg_temp.paste('{Lámpara de luna,Termo,Velas}') $$, 'pasting again on the same day takes its place');
select is((select names from public.idea_lists where page = 'mercadolibre'), '{Lámpara de luna,Termo,Velas}'::text[], 'with what was pasted last');
select lives_ok(format('select pg_temp.paste(%L, p_page => %L)', '{Termo}', page), page || ' is a page') from unnest(array['tiktok', 'amazon', 'trends', 'other']) page;
select throws_ok($$ select pg_temp.paste('{Termo}', p_page => 'weather') $$, '23514', null, 'and there are no others');
select throws_ok($$ select pg_temp.paste('{}') $$, '23514', null, 'an empty list is not a list');
select throws_ok($$ select pg_temp.paste(array['Termo', null]) $$, '23514', null, 'every name says something');
select throws_ok($$ select pg_temp.paste(array[array['Termo'], array['Velas']]) $$, '23514', null, 'it is one list, not a table');
select lives_ok($$ select pg_temp.paste(array_fill(repeat('x', 120), array[200])) $$, '200 names as long as those of a product are fine');
select throws_ok($$ select pg_temp.paste(array_fill('x'::text, array[201])) $$, '23514', null, 'and 201 are not');
select throws_ok($$ select pg_temp.paste(array[repeat('x', 24001)]) $$, '23514', null, 'nor a name that takes the room of all');
select throws_ok($$ select pg_temp.paste('{Termo}', '1999-12-31') $$, '23514', null, 'a day is one of now');

-- Whose they are.
select is((select count(*)::int from public.idea_lists), 5, 'A sees only their own');
select throws_ok($$ insert into public.idea_lists (user_id, page, day, names) values ('22222222-2222-2222-2222-222222222222', 'other', '2026-12-23', '{x}') $$, '42501', null, 'nobody writes a list for someone else');
select is_empty($$ update public.idea_lists set names = '{x}' where names = '{Theirs}' returning day $$, 'nor changes theirs');
select is_empty($$ delete from public.idea_lists where names = '{Theirs}' returning day $$, 'nor deletes it');
select isnt_empty($$ delete from public.idea_lists where page = 'other' returning day $$, 'their own goes away when they say so');

-- Not without end.
select lives_ok($$ select pg_temp.paste('{Termo}', date '2026-11-01' + n) from generate_series(1, 30) n $$, 'one list a day is fine');
select is((select count(*)::int from public.idea_lists where page = 'mercadolibre'), 26, 'the last 26 of each page stay');
select is((select min(day) from public.idea_lists where page = 'mercadolibre'), date '2026-11-07', 'and the oldest ones go');
select lives_ok($$ insert into public.idea_lists (page, day, names) select 'amazon', date '2026-01-01' + n, '{Termo}' from generate_series(1, 25) n $$, 'lists of another page fit too');
select lives_ok($$ update public.idea_lists set page = 'mercadolibre' where page = 'amazon' and day < '2026-02-01' $$, 'and can be said to be of this one');
select is((select count(*)::int from public.idea_lists where page = 'mercadolibre'), 26, 'but moving them leaves no more than the last 26');
reset role;
select is((select count(*)::int from public.idea_lists where page = 'tiktok'), 2, 'those of other pages are not touched');
select is((select count(*)::int from public.idea_lists where names = '{Theirs}'), 2, 'nor the old ones of other people');

select * from finish();
rollback;
