# Local database

`pnpm db:start` runs Supabase in Docker. No account or key is needed. The only outside request is the public dollar rate, every six hours; everything works without it.

| What | Where |
|---|---|
| API | `http://127.0.0.1:54621` |
| Postgres | port 54622 |
| Emails sent by the app | `http://127.0.0.1:54624` |
| The app | `http://127.0.0.1:5273` |

- `pnpm env:local` writes `.env.local` (readable only by you, never committed) with the local addresses and keys.
- `pnpm db:reset` rebuilds the database and **deletes local accounts**. It then invites `invited@example.com` and `invited-too@example.com`.
- To sign in locally, use one of those emails and read the code in the local mailbox.
- `pnpm invite` and `pnpm premium` act on the project named in `.env.local`, or in the shell if set there. They print the target first: read it.
- Google sign-in is off locally.
