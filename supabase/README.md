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


## Database Login & Full Profile (`public.admins` & `public.students`)

Once `.env` (or Vercel Environment Variables) are set with `SUPABASE_DB_URL` and `SUPABASE_DB_PASSWORD`, login and profile loading automatically use your Supabase tables:

- **`public.admins`** (Warden / Administrator): logs in via `username`, displays `name`, `role` (`is_master` → Administrator, else Warden), `managed_students` count, and DB `id`.
- **`public.students`** (Student): logs in via `roll_no`, displays `name`, `roll_no`, `room_no`, `mobile_no`, `state`, `last_scan_at`, assigned warden (`warden_name` / `warden_username` joined from `public.admins`), and DB `id`.

### Hash / Set Passwords with `scrypt`

Check which existing accounts already have `scrypt` hashes:
```powershell
.venv\Scripts\python.exe supabase\hash_passwords.py --check
```

Set a password for an existing Warden/Admin (`scrypt$<salt>$<hash>` stored in `public.admins.password_hash`):
```powershell
.venv\Scripts\python.exe supabase\hash_passwords.py --set-admin --username admin --password "YOUR_PASSWORD"
```

Set a password for an existing Student (`password_hash` + `password_salt` stored in `public.students`):
```powershell
.venv\Scripts\python.exe supabase\hash_passwords.py --set-student --roll NB23CS014 --password "YOUR_PASSWORD"
```

Also set a strong random `SESSION_SECRET` in Vercel Environment Variables so login cookies stay valid across serverless cold starts.
