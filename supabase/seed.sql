-- Local development only: `supabase db push` never runs this file on a hosted project.
insert into public.invitations (email, note) values ('invited@example.com', 'local tester'), ('invited-too@example.com', 'second local tester');
