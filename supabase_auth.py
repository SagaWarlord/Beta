"""Supabase authentication & live profile loader for Hostel Connect.

Uses the exact user Supabase schema:
  - public.admins   (id, username, name, password_hash, is_master, session_token)
  - public.students (id, admin_id, roll_no, name, mobile_no, room_no,
                     password_hash, password_salt, state, last_scan_at)

Password verification uses scrypt (constant-time compare_digest):
  - Students: checks public.students.password_hash with password_salt.
  - Admins:   checks public.admins.password_hash supporting:
                1. "scrypt$<salt>$<hex_hash>" (recommended format for admins)
                2. Werkzeug "scrypt:<N>:<r>:<p>$<salt>$<hex_hash>"
"""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from typing import Any

import supabase_db

SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1


def is_enabled() -> bool:
    """Return True when Supabase auth should be used for Student/Warden logins."""
    flag = os.getenv("SUPABASE_AUTH_ENABLED", "auto").strip().lower()
    if flag in ("0", "false", "no", "off"):
        return False
    return supabase_db.is_configured()


def allow_local_fallback() -> bool:
    """Whether local SQLite login is allowed when Supabase auth is enabled."""
    return os.getenv("SUPABASE_ALLOW_LOCAL_FALLBACK", "false").strip().lower() in (
        "1",
        "true",
        "yes",
        "on",
    )


def hash_scrypt(password: str, salt: str, n: int = SCRYPT_N, r: int = SCRYPT_R, p: int = SCRYPT_P) -> str:
    """Compute a hex-encoded scrypt digest."""
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=n,
        r=r,
        p=p,
    ).hex()


def make_student_password(password: str) -> tuple[str, str]:
    """Return (password_hash, password_salt) for public.students."""
    salt = secrets.token_hex(16)
    return hash_scrypt(password, salt), salt


def make_admin_password(password: str) -> str:
    """Return 'scrypt$<salt>$<hex_hash>' for public.admins.password_hash."""
    salt = secrets.token_hex(16)
    return f"scrypt${salt}${hash_scrypt(password, salt)}"


def verify_student_password(password: str, stored_hash: str, stored_salt: str) -> bool:
    """Verify a student password against password_hash + password_salt using scrypt."""
    if not stored_hash or not stored_salt:
        return False

    # Format 1: standard project format scrypt(utf8 password, utf8 salt, 16384, 8, 1).hex()
    candidate = hash_scrypt(password, stored_salt)
    if hmac.compare_digest(stored_hash.lower(), candidate.lower()):
        return True

    # Format 2: salt stored as hex-encoded raw bytes
    try:
        raw_salt = bytes.fromhex(stored_salt)
        if raw_salt:
            cand_raw = hashlib.scrypt(
                password.encode("utf-8"),
                salt=raw_salt,
                n=SCRYPT_N,
                r=SCRYPT_R,
                p=SCRYPT_P,
            ).hex()
            if hmac.compare_digest(stored_hash.lower(), cand_raw.lower()):
                return True
    except ValueError:
        pass

    return False


def verify_admin_password(password: str, stored_hash: str) -> bool:
    """Verify an admin/warden password stored in public.admins.password_hash."""
    if not stored_hash:
        return False

    # Format 1: scrypt$<salt>$<hex_hash>
    if stored_hash.startswith("scrypt$"):
        parts = stored_hash.split("$", 2)
        if len(parts) != 3:
            return False
        _, salt, expected = parts
        return hmac.compare_digest(expected.lower(), hash_scrypt(password, salt).lower())

    # Format 2: Werkzeug scrypt:<n>:<r>:<p>$<salt>$<hex_hash>
    if stored_hash.startswith("scrypt:"):
        try:
            header, salt, expected = stored_hash.split("$", 2)
            _, n_s, r_s, p_s = header.split(":")
            n, r, p = int(n_s), int(r_s), int(p_s)
            dk = hashlib.scrypt(
                password.encode("utf-8"),
                salt=salt.encode("utf-8"),
                n=n,
                r=r,
                p=p,
                dklen=len(bytes.fromhex(expected)),
                maxmem=max(64 * 1024 * 1024, 128 * n * r * 2),
            ).hex()
            return hmac.compare_digest(expected.lower(), dk.lower())
        except (ValueError, OverflowError):
            return False

    return False


def _format_ts(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat(sep=" ", timespec="seconds")
    return str(value)


def _admin_row_to_profile(row: dict[str, Any]) -> dict[str, Any]:
    is_master = bool(row.get("is_master"))
    return {
        "source": "supabase",
        "db_id": row["id"],
        "uid": row["username"],
        "username": row["username"],
        "name": row["name"],
        "role": "Administrator" if is_master else "Warden",
        "is_master": is_master,
        "managed_students": int(row.get("managed_students") or 0),
    }


def _student_row_to_profile(row: dict[str, Any]) -> dict[str, Any]:
    roll = row.get("roll_no") or str(row["id"])
    return {
        "source": "supabase",
        "db_id": row["id"],
        "uid": roll,
        "roll_no": roll,
        "name": row["name"],
        "role": "Student",
        "room_no": row.get("room_no") or "-",
        "mobile_no": row.get("mobile_no") or "-",
        "state": row.get("state") or "IN",
        "last_scan_at": _format_ts(row.get("last_scan_at")),
        "admin_id": row.get("admin_id"),
        "warden_name": row.get("warden_name") or "-",
        "warden_username": row.get("warden_username") or "-",
    }


def _fetchone_dict(cur) -> dict[str, Any] | None:
    row = cur.fetchone()
    if row is None:
        return None
    cols = [d.name for d in cur.description]
    return dict(zip(cols, row))


def authenticate(login_id: str, password: str) -> dict[str, Any] | None:
    """Authenticate a Warden/Admin (public.admins) or Student (public.students)."""
    uid = (login_id or "").strip()
    if not uid or not password:
        return None

    with supabase_db.get_connection() as conn:
        with conn.cursor() as cur:
            # 1. Check public.admins by username
            cur.execute(
                """
                SELECT a.id, a.username, a.name, a.password_hash, a.is_master,
                       (SELECT COUNT(*) FROM public.students s WHERE s.admin_id = a.id) AS managed_students
                FROM public.admins a
                WHERE LOWER(a.username) = LOWER(%s)
                LIMIT 1
                """,
                (uid,),
            )
            admin_row = _fetchone_dict(cur)
            if admin_row:
                if verify_admin_password(password, admin_row.get("password_hash") or ""):
                    return _admin_row_to_profile(admin_row)
                return None

            # 2. Check public.students by roll_no
            cur.execute(
                """
                SELECT s.id, s.admin_id, s.roll_no, s.name, s.mobile_no, s.room_no,
                       s.password_hash, s.password_salt, s.state, s.last_scan_at,
                       a.name AS warden_name, a.username AS warden_username
                FROM public.students s
                LEFT JOIN public.admins a ON a.id = s.admin_id
                WHERE LOWER(COALESCE(s.roll_no, '')) = LOWER(%s)
                LIMIT 1
                """,
                (uid,),
            )
            student_row = _fetchone_dict(cur)
            if student_row:
                if verify_student_password(
                    password,
                    student_row.get("password_hash") or "",
                    student_row.get("password_salt") or "",
                ):
                    return _student_row_to_profile(student_row)
                return None

    return None


def get_profile_by_identity(uid: str, role: str) -> dict[str, Any] | None:
    """Re-fetch live profile fields from Supabase for an authenticated session."""
    if not uid:
        return None

    with supabase_db.get_connection() as conn:
        with conn.cursor() as cur:
            if role in ("Warden", "Administrator"):
                cur.execute(
                    """
                    SELECT a.id, a.username, a.name, a.is_master,
                           (SELECT COUNT(*) FROM public.students s WHERE s.admin_id = a.id) AS managed_students
                    FROM public.admins a
                    WHERE LOWER(a.username) = LOWER(%s)
                    LIMIT 1
                    """,
                    (uid,),
                )
                row = _fetchone_dict(cur)
                return _admin_row_to_profile(row) if row else None

            if role == "Student":
                cur.execute(
                    """
                    SELECT s.id, s.admin_id, s.roll_no, s.name, s.mobile_no, s.room_no,
                           s.state, s.last_scan_at,
                           a.name AS warden_name, a.username AS warden_username
                    FROM public.students s
                    LEFT JOIN public.admins a ON a.id = s.admin_id
                    WHERE LOWER(COALESCE(s.roll_no, '')) = LOWER(%s)
                    LIMIT 1
                    """,
                    (uid,),
                )
                row = _fetchone_dict(cur)
                return _student_row_to_profile(row) if row else None

    return None


def list_students_summary() -> list[dict[str, Any]]:
    """Fetch public student rows (without password columns) from Supabase."""
    with supabase_db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT s.id, s.admin_id, s.roll_no, s.name, s.mobile_no, s.room_no,
                       s.state, s.last_scan_at,
                       a.name AS warden_name, a.username AS warden_username
                FROM public.students s
                LEFT JOIN public.admins a ON a.id = s.admin_id
                ORDER BY s.id ASC
                """
            )
            cols = [d.name for d in cur.description]
            return [_student_row_to_profile(dict(zip(cols, r))) for r in cur.fetchall()]

