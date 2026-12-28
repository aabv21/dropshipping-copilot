-- exchange_rates: public facts for signed-in users, written only by the server, read from the official source.
-- Every day here is in 2001, so the rates already in the local database don't matter.
begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

insert into public.exchange_rates (day, base, quote, rate, source) values ('2001-12-23', 'USD', 'COP', 3472.70, 'test');

select throws_ok($$ insert into public.exchange_rates (day, base, quote, rate, source) values ('2001-12-23', 'USD', 'COP', 1, 'x') $$, '23505', null, 'one rate per day and pair');
select throws_ok($$ insert into public.exchange_rates (day, base, quote, rate, source) values ('2001-12-24', 'USD', 'COP', 0, 'x') $$, '23514', null, 'a rate of 0 is refused');
select throws_ok($$ insert into public.exchange_rates (day, base, quote, rate, source) values ('2001-12-24', 'USD', 'EUR', 1, 'x') $$, '23514', null, 'an unknown pair is refused');

set local role anon;
select throws_ok($$ select * from public.exchange_rates $$, '42501', null, 'anon cannot read rates');
reset role;

set local role authenticated;
select is((select rate from public.exchange_rates where day = '2001-12-23'), 3472.700000, 'a signed-in user reads the rate');
select throws_ok($$ insert into public.exchange_rates (day, base, quote, rate, source) values ('2001-12-24', 'USD', 'COP', 1, 'x') $$, '42501', null, 'insert is refused');
select throws_ok($$ update public.exchange_rates set rate = 1 $$, '42501', null, 'update is refused');
select throws_ok($$ delete from public.exchange_rates $$, '42501', null, 'delete is refused');
select throws_ok($$ select private.store_trm('[]') $$, '42501', null, 'a client cannot store rates');
select throws_ok($$ select private.sync_exchange_rates() $$, '42501', null, 'nor start a download');
reset role;

-- A weekend or holiday comes as one row that covers several days.
select is(
  private.store_trm('[{"valor": "3445.69", "unidad": "COP", "vigenciadesde": "2001-06-02T00:00:00.000", "vigenciahasta": "2001-06-04T00:00:00.000"}]'),
  3, 'one row for a weekend becomes three days'
);
select results_eq(
  $$ select day, rate, source from public.exchange_rates where day between '2001-06-01' and '2001-06-05' order by day $$,
  $$ values ('2001-06-02'::date, 3445.69::numeric(18, 6), 'TRM datos.gov.co'), ('2001-06-03', 3445.69, 'TRM datos.gov.co'), ('2001-06-04', 3445.69, 'TRM datos.gov.co') $$,
  'each day with that rate and its source'
);
select private.store_trm('[{"valor": "3446", "unidad": "COP", "vigenciadesde": "2001-06-04T00:00:00.000", "vigenciahasta": "2001-06-04T00:00:00.000"}]');
select results_eq(
  $$ select rate from public.exchange_rates where day between '2001-06-02' and '2001-06-04' order by day $$,
  $$ values (3445.69::numeric(18, 6)), (3445.69), (3446) $$,
  'storing again corrects a day and repeats none'
);

select is(private.store_trm('[
  null, 7, {}, {"valor": "x"},
  {"valor": "0", "unidad": "COP", "vigenciadesde": "2001-07-01T00:00:00.000", "vigenciahasta": "2001-07-01T00:00:00.000"},
  {"valor": "-3400", "unidad": "COP", "vigenciadesde": "2001-07-01T00:00:00.000", "vigenciahasta": "2001-07-01T00:00:00.000"},
  {"valor": "NaN", "unidad": "COP", "vigenciadesde": "2001-07-01T00:00:00.000", "vigenciahasta": "2001-07-01T00:00:00.000"},
  {"valor": "3.400,50", "unidad": "COP", "vigenciadesde": "2001-07-01T00:00:00.000", "vigenciahasta": "2001-07-01T00:00:00.000"},
  {"valor": "3400", "unidad": "EUR", "vigenciadesde": "2001-07-01T00:00:00.000", "vigenciahasta": "2001-07-01T00:00:00.000"},
  {"valor": "3400", "unidad": "COP", "vigenciadesde": "2001-02-30T00:00:00.000", "vigenciahasta": "2001-03-01T00:00:00.000"},
  {"valor": "3400", "unidad": "COP", "vigenciadesde": "2001-07-01T00:00:00.000", "vigenciahasta": "2009-07-01T00:00:00.000"},
  {"valor": "3400", "unidad": "COP", "vigenciadesde": "2001-07-02T00:00:00.000", "vigenciahasta": "2001-07-01T00:00:00.000"}
]'), 0, 'a malformed, impossible or non-positive rate is dropped');
select is((select count(*)::int from public.exchange_rates where day between '2001-02-01' and '2001-03-31' or day between '2001-07-01' and '2009-12-31' and day <> '2001-12-23'), 0, 'and nothing of it is stored');
select is(private.store_trm('{"error": true}'), 0, 'an answer that is not a list stores nothing');

select is((select count(*)::int from cron.job where jobname = 'exchange-rates' and active), 1, 'the download is scheduled');

set local role service_role;
select lives_ok($$ insert into public.exchange_rates (day, base, quote, rate, source) values ('2001-12-24', 'USD', 'COP', 3480, 'test') $$, 'the server writes');
reset role;

select * from finish();
rollback;
