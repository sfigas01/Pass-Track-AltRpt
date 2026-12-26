# Changing the database safely

The database structure is recorded as numbered SQL files in `migrations/`. Nothing runs on deploy: applying a change to the live database is always a deliberate step.

## Make a change

1. Edit `shared/schema.ts`.
2. Run `npm run db:generate -- --name what-changed`, then read the SQL file it creates.
3. Run `npm test`. The tests build an empty database from the migration files.
4. Commit the schema and the migration together.

## Apply it to the live database

1. **Export the live database** and restore the export into a scratch database. The export holds personal data, so keep it out of the repo.
   ```bash
   pg_dump "$LIVE_DB" -Fc --no-owner --no-acl -f passtrack.dump
   pg_restore --no-owner --no-acl -d "$SCRATCH_DB" passtrack.dump
   ```
2. **Rehearse on the scratch copy**: `DATABASE_URL="$SCRATCH_DB" npm run db:migrate`. Check that the pass counts and totals match the live app.
3. **Apply it for real**: `DATABASE_URL="$LIVE_DB" npm run db:migrate`.
4. Merge the code that needs the change, then check the app.

If step 4 happens before step 3, the new version fails its `/health` check and Railway keeps the previous version running. Apply the migration, then redeploy.

Migrations should only add to the database, or remove what the running version doesn't use, so the version of the app that is already running keeps working between steps 3 and 4.

## The payments migration

`0001_payments.sql` adds the `payments` table and gives each existing pass one payment for its full cost, on its purchase date in Toronto. Past extensions were never dated, so they are included in that first payment.

Don't add or extend passes between steps 3 and 4 this time: the old version of the app doesn't record payments. Afterwards, this should return no rows:

```sql
select id from class_passes c
where cost <> (select coalesce(sum(amount), 0) from payments where pass_id = c.id);
```

## The first migration

`0000_baseline.sql` describes the tables as they were when migrations were introduced. The live database already has them, so the file skips anything that exists. Running it there only records that the baseline is in place.

If the live structure ever drifted from `shared/schema.ts`, the baseline won't fix or report it. Compare the scratch copy with a fresh database the first time:

```bash
diff <(pg_dump "$SCRATCH_DB" --schema-only --no-owner --no-acl -n public) \
     <(pg_dump "$FRESH_DB" --schema-only --no-owner --no-acl -n public)
```
