# Migrations

Forward-only SQL migrations named `<YYYYMMDDHHMMSS>_<step>_<slug>.sql` (design 09 §2.4; content owned by design 02). The baseline arrives in B03.

## Re-creating a function

A migration that re-creates a function copies its whole text, so a text copied from an older migration silently
drops what a newer one added. A migration that creates or comments on a function an earlier migration already
created, commented on, altered or dropped (also drop-then-create, and new arguments) therefore says which version
it copied, one line per function, anywhere in the file outside a routine body:

```sql
-- replaces: private.emit 20261217000500
```

The version must be the newest earlier one. Take that migration's text, re-apply only your change, and write its
version. If that migration only patches (a `do` block), comments on, alters or drops the function, it holds no text
to copy: start from the live definition after it (`pg_get_functiondef` on a reset local database). After an update from `main`, `pnpm migrations-order` turns red when a newer one has arrived: copy again,
do not only change the number. It cannot tell whether the text was really copied, so the review compares the two.
Migrations up to `20261225302000` are exempt.
