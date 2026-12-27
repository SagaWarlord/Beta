"""Supabase PostgreSQL connection helper (Transaction Pooler mode).

For now this module only establishes and verifies connectivity to Supabase.
It intentionally does NOT read, migrate, or write any hostel application data.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus

try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass


def _is_placeholder(value: str) -> bool:
    upper = value.upper()
    return (
        not value.strip()
        or "YOUR_PROJECT_REF" in upper
        or "YOUR_DATABASE_PASSWORD" in upper
        or "YOUR_REGION" in upper
        or "[YOUR-PASSWORD]" in upper
    )


def get_dsn() -> str | None:
    """Build the PostgreSQL DSN from SUPABASE_DB_URL and optional SUPABASE_DB_PASSWORD."""
    raw_url = os.getenv("SUPABASE_DB_URL", "").strip()
    password = os.getenv("SUPABASE_DB_PASSWORD", "").strip()

    if not raw_url:
        return None

    # Substitute [YOUR-PASSWORD] if the user kept the placeholder in the pooler string
    if "[YOUR-PASSWORD]" in raw_url and password and not _is_placeholder(password):
        raw_url = raw_url.replace("[YOUR-PASSWORD]", quote_plus(password))

    # Reject obvious unedited templates
    if _is_placeholder(raw_url):
        return None

    # Ensure SSL is required for Supabase pooler connections
    if "sslmode=" not in raw_url:
        sep = "&" if "?" in raw_url else "?"
        raw_url = f"{raw_url}{sep}sslmode=require"

    return raw_url


def is_configured() -> bool:
    """Return True if a non-placeholder Supabase pooler URL is configured."""
    return get_dsn() is not None


def get_connection(connect_timeout: int = 8):
    """Open a connection to Supabase using the Transaction Pooler (port 6543).

    Uses prepare_threshold=None as required by PgBouncer transaction pooling.
    """
    dsn = get_dsn()
    if not dsn:
        raise RuntimeError(
            "Supabase is not configured. Copy .env.example to .env and add your "
            "transaction pooler string and password."
        )

    import psycopg

    return psycopg.connect(
        dsn,
        connect_timeout=connect_timeout,
        prepare_threshold=None,
        autocommit=True,
    )


def check_connection() -> dict[str, Any]:
    """Ping Supabase with SELECT 1 without reading any application tables."""
    configured = is_configured()
    if not configured:
        return {
            "configured": False,
            "connected": False,
            "mode": "standby",
            "data_source": "local_sqlite",
            "message": "Copy .env.example to .env and enter your Supabase pooler URL and password.",
        }

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                ok = cur.fetchone() == (1,)
        return {
            "configured": True,
            "connected": ok,
            "mode": "standby",
            "data_source": "local_sqlite",
            "message": "Connected to Supabase transaction pooler (standby — no data read yet)."
            if ok
            else "Unexpected response from Supabase ping.",
        }
    except Exception as exc:
        # Never expose DSN or password in errors
        return {
            "configured": True,
            "connected": False,
            "mode": "standby",
            "data_source": "local_sqlite",
            "message": f"Connection failed: {type(exc).__name__}",
        }


if __name__ == "__main__":
    import json

    print(json.dumps(check_connection(), indent=2))

