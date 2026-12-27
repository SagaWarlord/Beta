# Supabase Connection Setup (Standby Mode)

This project is pre-configured to connect to your **Supabase PostgreSQL** database via the **Transaction Pooler** (port `6543`).

For now, the website **does not read or write any hostel data from Supabase** — it continues using `beta.sqlite` locally while keeping the Supabase connection ready.

## Steps to Connect

1. Copy `.env.example` to `.env` in the `Beta/` folder:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Open `.env` and fill in your credentials from **Supabase Dashboard → Project Settings → Database → Connect → Transaction pooler**:
   - `SUPABASE_DB_URL` — your full transaction pooler URI (port `6543`). You can leave `[YOUR-PASSWORD]` in the URI if you put the plain password in `SUPABASE_DB_PASSWORD`, or embed the password directly.
   - `SUPABASE_DB_PASSWORD` — your database password (automatically URL-encoded if `[YOUR-PASSWORD]` is used).
   - Keep `SUPABASE_READ_DATA=false` for now.

3. Test the connection directly (runs only `SELECT 1`):
   ```powershell
   .venv\Scripts\python.exe supabase_db.py
   ```
   Expected output when connected:
   ```json
   {
     "configured": true,
     "connected": true,
     "mode": "standby",
     "data_source": "local_sqlite",
     "message": "Connected to Supabase transaction pooler (standby — no data read yet)."
   }
   ```

4. When the server is running, you can also check:
   - `http://localhost:8000/api/supabase/status`
   - Or open **Settings** in the top-right corner of the portal (Warden / Administrator login).

## Notes
- `.env` is listed in `.gitignore` so your password and pooler string are never committed.
- `prepare_threshold=None` is set automatically in `supabase_db.py` for PgBouncer transaction pooler compatibility.
- SSL (`sslmode=require`) is enabled automatically if omitted from the URL.

