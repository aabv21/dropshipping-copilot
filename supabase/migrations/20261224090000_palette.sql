-- The color a person picked for the app. Like the theme, it belongs to the device, and the account keeps a copy.

alter table public.profiles
  add column palette text not null default 'blue' check (palette in ('blue', 'orange', 'teal', 'violet', 'pink'));

grant update (palette) on public.profiles to authenticated;
