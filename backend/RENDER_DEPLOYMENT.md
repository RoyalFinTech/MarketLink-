# MarketLink Backend Render Deployment

## Render Service

- Service type: Web Service
- Root Directory: `backend`
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/health`

Do not run migrations from the start command. Run them manually after the database is ready.

## Environment Variables

Set these in Render:

- `NODE_ENV=production`
- `PORT` is provided by Render; the server also falls back to `4000` locally
- `DATABASE_URL`
- `DB_SSL=true` for most managed PostgreSQL/Supabase connections
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `CORS_ORIGIN` set to your frontend origin, for example your GitHub Pages origin
- `RATE_LIMIT_WINDOW_MS=900000`
- `RATE_LIMIT_MAX=300`
- `LOG_LEVEL=info`

Use long, different JWT secrets. Do not commit real secrets to `.env` or `.env.example`.

## PostgreSQL Or Supabase

1. Create or select the managed PostgreSQL database.
2. Copy the provider connection string into `DATABASE_URL`.
3. Use `DB_SSL=true` unless your provider explicitly says SSL is not required.
4. Deploy the Render service only after the database schema is prepared.

**Important migration safety rule:** MarketLink's Supabase production database has a Supabase-managed migration history. Do not run `npm run migrate` against that database. The backend's legacy runner uses a separate `public.schema_migrations` ledger and can otherwise attempt to replay SQL already applied by Supabase. The runner now detects a populated `supabase_migrations.schema_migrations` ledger and exits without applying files.

For an existing Supabase database, apply new schema changes only through the project's tracked Supabase migration workflow after checking the canonical migration history and SQL. Do not try to reconcile the two ledgers by inserting rows manually. The legacy `npm run migrate` command is reserved for a fresh standalone PostgreSQL database that is not managed by Supabase migrations.

## Test The Backend

After deployment, open:

```text
https://YOUR_RENDER_BACKEND_URL/health
```

Expected response:

```json
{"status":"ok"}
```

The response also includes a timestamp.

## Connect GitHub Pages Frontend

After Render gives you the real backend URL:

1. Open `frontend/MarketLink.html`.
2. Find `MARKETLINK_CONFIG`.
3. Replace the empty API URL with your real Render URL:

```js
API_URL: 'YOUR_RENDER_BACKEND_URL'
```

4. In the Content Security Policy meta tag near the top of the file, add the same Render origin to `connect-src`.
5. In Render, set `CORS_ORIGIN` to your GitHub Pages origin.

Do not leave `YOUR_RENDER_BACKEND_URL` in production. Replace it with the real HTTPS Render service URL.
