-- The hook that refuses uninvited emails is a setting of the hosted project, and one that is easy to forget.
-- This refuses them in the database too, so a forgotten switch can't open the door to everyone.

create trigger refuse_uninvited_account
  before insert on auth.users
  for each row execute function public.refuse_uninvited_email();
