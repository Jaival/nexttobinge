# Review rules

NextToBinge is a Next.js 16 app with Clerk auth and Supabase Postgres through Drizzle. CI runs lint, typecheck, `bun test` and build, so do not repeat those. ROADMAP.md and DEVOPS_LESSONS.md hold the background.

## Important (always)
- Any route that lets a signed-in user read, change or delete another user's watchlist or progress. The database has no foreign key from the `user_id` column of `watchlists` (`lib/db/schema.ts:21`) to a user and no row-level rules, so the code is the only guard. Ownership must be in the query: `and(eq(watchlists.id, id), eq(watchlists.userId, userId))` (`app/api/watchlists/[id]/route.ts:36`, `app/api/watchlists/[id]/items/route.ts:51`, `app/api/watchlists/[id]/items/[itemId]/route.ts:21`). A route that looks up by `id` alone is a bug.
- A private list served to strangers. `loadPublicList` filters on `isPublic` in the query (`lib/public-lists.ts:46-47`), and a visibility change or delete must call `expirePublicList` (`:111`), not `refreshPublicList`. Both are called in `app/api/watchlists/[id]/route.ts:41-42`, `:60`.
- Account deletion that leaves data behind. The Clerk user-deleted webhook deletes lists, progress and the user in one transaction (`app/api/webhooks/clerk/route.ts:63-71`). A new table keyed by Clerk id must be added there.
- Pattern: checks done in code but only the database can enforce them. `app/api/watchlists/[id]/items/route.ts:60-81` does check-then-insert, so two requests can both pass and the unique index (`lib/db/schema.ts:47`) turns one into a 500, not a 409. New write routes should use upsert or `onConflictDoNothing` like `app/api/progress/[type]/[id]/route.ts:77-84`.

## Check these paths
- `proxy.ts`: its `matcher` is narrow on purpose (cost). A page or route that calls `auth()` but is not listed fails at run time (`proxy.ts:28-30`).
- `lib/route-access.ts`: pages are public by default, APIs private by default. A new public API route needs an entry in `isPublicApiRoute`.
- `lib/guest-watchlist-rules.ts` (`isPosterUrl`): the only guard on poster URLs that a server-side preview image fetches. Every route that stores a poster URL must use it.
- `lib/db/migrations/` and `lib/db/schema.ts`: a schema change needs a generated migration and its snapshot under `lib/db/migrations/meta/`. Do not edit shipped migrations.
- `app/api/watchlists/[id]/copy/route.ts`: it reads a public list across owners. Check it never copies a private one.

## Nits (at most five, one line each)
- Comments that restate the code.
- A new route without a test in `tests/`.
- Skip: `.agents/`, `bun.lock`, `components/ui/` (shadcn output).
