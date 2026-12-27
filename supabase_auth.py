"""Supabase authentication & live profile loader for Hostel Connect.

Uses the exact user Supabase schema:
  - public.admins   (id, username, name, password_hash, is_master, session_token)
  - public.students (id, admin_id, roll_no, name, mobile_no, room_no,
                     password_hash, password_salt, state, last_scan_at)

Password verification uses constant-time comparison and supports:
  - Students (password_hash + password_salt):
      * scrypt (utf-8 salt or hex salt; dynamic dklen 32/64; N=16384/32768)
      * pbkdf2_hmac sha256 (common iteration counts)
      * sha256(salt+pw), sha256(pw+salt), sha256(salt:pw)
      * Werkzeug scrypt:/pbkdf2: or bcrypt ($2a$/$2b$/$2y$)
  - Admins (password_hash):
      * scrypt$<salt>$<hex_hash> (recommended format created by hash_passwords.py)
      * Werkzeug scrypt:<N>:<r>:<p>$<salt>$<hex_hash>
      * Werkzeug pbkdf2:<method>[:<iterations>]$<salt>$<hex_hash>
      * bcrypt ($2a$/$2b$/$2y$)
      * sha256 hex digest (64 hex chars)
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


def describe_hash_format(stored_hash: str, stored_salt: str = "") -> str:
    """Return a non-sensitive label describing the format of a stored hash."""
    h = (stored_hash or "").strip()
    if not h:
        return "empty"
    if h.startswith("scrypt$"):
        return "scrypt-custom"
    if h.startswith("scrypt:"):
        return "werkzeug-scrypt"
    if h.startswith("pbkdf2:"):
        return "werkzeug-pbkdf2"
    if h.startswith(("$2a$", "$2b$", "$2y$")):
        return "bcrypt"
    is_hex = all(c in "0123456789abcdefABCDEF" for c in h)
    if is_hex and len(h) == 128:
        return "hex-128-salted" if stored_salt else "hex-128"
    if is_hex and len(h) == 64:
        return "hex-64-salted" if stored_salt else "hex-64"
    if ":" in h:
        return "colon-delimited"
    return f"other-len-{len(h)}"


def hash_scrypt(
    password: str,
    salt: str,
    n: int = SCRYPT_N,
    r: int = SCRYPT_R,
    p: int = SCRYPT_P,
    dklen: int = 64,
) -> str:
    """Compute a hex-encoded scrypt digest."""
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=n,
        r=r,
        p=p,
        dklen=dklen,
        maxmem=max(64 * 1024 * 1024, 128 * n * r * 2),
    ).hex()


def make_student_password(password: str) -> tuple[str, str]:
    """Return (password_hash, password_salt) for public.students."""
    salt = secrets.token_hex(16)
    return hash_scrypt(password, salt), salt


def make_admin_password(password: str) -> str:
    """Return 'scrypt$<salt>$<hex_hash>' for public.admins.password_hash."""
    salt = secrets.token_hex(16)
    return f"scrypt${salt}${hash_scrypt(password, salt)}"


def _verify_bcrypt(password: str, stored_hash: str) -> bool:
    try:
        import bcrypt

        return bcrypt.checkpw(password.encode("utf-8"), stored_hash.encode("utf-8"))
    except Exception:
        return False


def _verify_werkzeug_pbkdf2(password: str, stored_hash: str) -> bool:
    """Verify Werkzeug pbkdf2:<hash_name>[:<iterations>]$<salt>$<hex_hash>."""
    try:
        header, salt, expected = stored_hash.split("$", 2)
        parts = header.split(":")
        if len(parts) < 2:
            return False
        hash_name = parts[1]
        iterations = int(parts[2]) if len(parts) >= 3 else 260000
        expected_bytes = bytes.fromhex(expected)
        dk = hashlib.pbkdf2_hmac(
            hash_name,
            password.encode("utf-8"),
            salt.encode("utf-8"),
            iterations,
            dklen=len(expected_bytes),
        )
        return hmac.compare_digest(dk, expected_bytes)
    except Exception:
        return False


def _verify_werkzeug_scrypt(password: str, stored_hash: str) -> bool:
    """Verify Werkzeug scrypt:<n>:<r>:<p>$<salt>$<hex_hash>."""
    try:
        header, salt, expected = stored_hash.split("$", 2)
        _, n_s, r_s, p_s = header.split(":")
        n, r, p = int(n_s), int(r_s), int(p_s)
        dklen = len(bytes.fromhex(expected))
        dk = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt.encode("utf-8"),
            n=n,
            r=r,
            p=p,
            dklen=dklen,
            maxmem=max(64 * 1024 * 1024, 128 * n * r * 2),
        ).hex()
        return hmac.compare_digest(expected.lower(), dk.lower())
    except Exception:
        return False


def _verify_self_contained(password: str, stored_hash: str) -> bool | None:
    """Verify formats that embed their own salt. Returns None if not a self-contained format."""
    h = stored_hash.strip()
    if h.startswith("scrypt$"):
        parts = h.split("$", 2)
        if len(parts) != 3:
            return False
        _, salt, expected = parts
        try:
            dklen = len(bytes.fromhex(expected))
        except ValueError:
            return False
        return hmac.compare_digest(
            expected.lower(),
            hash_scrypt(password, salt, dklen=dklen).lower(),
        )
    if h.startswith("scrypt:"):
        return _verify_werkzeug_scrypt(password, h)
    if h.startswith("pbkdf2:"):
        return _verify_werkzeug_pbkdf2(password, h)
    if h.startswith(("$2a$", "$2b$", "$2y$")):
        return _verify_bcrypt(password, h)
    return None


def verify_student_password(password: str, stored_hash: str, stored_salt: str) -> bool:
    """Verify a student password against password_hash + password_salt."""
    h = (stored_hash or "").strip()
    s = (stored_salt or "").strip()
    if not h:
        return False

    # Self-contained formats (e.g. Werkzeug or bcrypt)
    sc_res = _verify_self_contained(password, h)
    if sc_res is not None:
        return sc_res

    if not s:
        return False

    # Hex digest checks with dynamic dklen matching stored_hash length
    try:
        expected_bytes = bytes.fromhex(h)
    except ValueError:
        expected_bytes = None

    if expected_bytes is not None:
        dklen = len(expected_bytes)
        salt_candidates = [s.encode("utf-8")]
        try:
            raw_s = bytes.fromhex(s)
            if raw_s and raw_s != salt_candidates[0]:
                salt_candidates.append(raw_s)
        except ValueError:
            pass

        # 1. scrypt (matches project default N=16384 and Werkzeug default N=32768, dynamic dklen)
        for salt_bytes in salt_candidates:
            for n in (16384, 32768):
                try:
                    dk = hashlib.scrypt(
                        password.encode("utf-8"),
                        salt=salt_bytes,
                        n=n,
                        r=8,
                        p=1,
                        dklen=dklen,
                        maxmem=max(64 * 1024 * 1024, 128 * n * 8 * 2),
                    )
                    if hmac.compare_digest(dk, expected_bytes):
                        return True
                except Exception:
                    pass

        # 2. pbkdf2_hmac sha256 (common Python salted hashes)
        for salt_bytes in salt_candidates:
            for iters in (100000, 260000, 600000, 10000, 1000):
                dk = hashlib.pbkdf2_hmac(
                    "sha256",
                    password.encode("utf-8"),
                    salt_bytes,
                    iters,
                    dklen=dklen,
                )
                if hmac.compare_digest(dk, expected_bytes):
                    return True

        # 3. SHA-256 salted legacy digests (64 hex chars = 32 bytes)
        if dklen == 32:
            for combo in (s + password, password + s, f"{s}:{password}", f"{password}:{s}"):
                cand = hashlib.sha256(combo.encode("utf-8")).digest()
                if hmac.compare_digest(cand, expected_bytes):
                    return True

    return False


def verify_admin_password(password: str, stored_hash: str) -> bool:
    """Verify an admin/warden password stored in public.admins.password_hash."""
    h = (stored_hash or "").strip()
    if not h:
        return False

    sc_res = _verify_self_contained(password, h)
    if sc_res is not None:
        return sc_res

    # Legacy plain SHA-256 hex digest (64 hex chars)
    if len(h) == 64 and all(c in "0123456789abcdefABCDEF" for c in h):
        cand = hashlib.sha256(password.encode("utf-8")).hexdigest()
        return hmac.compare_digest(h.lower(), cand.lower())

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
        "uid": str(row["username"]).strip(),
        "username": str(row["username"]).strip(),
        "name": row["name"],
        "role": "Administrator" if is_master else "Warden",
        "is_master": is_master,
        "managed_students": int(row.get("managed_students") or 0),
    }


def _student_row_to_profile(row: dict[str, Any]) -> dict[str, Any]:
    roll = str(row.get("roll_no") or row["id"]).strip()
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
            # 1. Check public.admins by username (trimmed, case-insensitive)
            cur.execute(
                """
                SELECT a.id, a.username, a.name, a.password_hash, a.is_master,
                       (SELECT COUNT(*) FROM public.students s WHERE s.admin_id = a.id) AS managed_students
                FROM public.admins a
                WHERE LOWER(TRIM(a.username)) = LOWER(%s)
                LIMIT 1
                """,
                (uid,),
            )
            admin_row = _fetchone_dict(cur)
            if admin_row:
                if verify_admin_password(password, admin_row.get("password_hash") or ""):
                    return _admin_row_to_profile(admin_row)
                print(
                    f"[auth] admin password mismatch; hash_format={describe_hash_format(admin_row.get('password_hash') or '')}"
                )
                return None

            # 2. Check public.students by roll_no (trimmed, case-insensitive)
            cur.execute(
                """
                SELECT s.id, s.admin_id, s.roll_no, s.name, s.mobile_no, s.room_no,
                       s.password_hash, s.password_salt, s.state, s.last_scan_at,
                       a.name AS warden_name, a.username AS warden_username
                FROM public.students s
                LEFT JOIN public.admins a ON a.id = s.admin_id
                WHERE LOWER(TRIM(COALESCE(s.roll_no, ''))) = LOWER(%s)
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
                print(
                    f"[auth] student password mismatch; hash_format={describe_hash_format(student_row.get('password_hash') or '', student_row.get('password_salt') or '')}"
                )
                return None

    print("[auth] no matching admin or student user found")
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
                    WHERE LOWER(TRIM(a.username)) = LOWER(%s)
                    LIMIT 1
                    """,
                    (uid.strip(),),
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
                    WHERE LOWER(TRIM(COALESCE(s.roll_no, ''))) = LOWER(%s)
                    LIMIT 1
                    """,
                    (uid.strip(),),
                )
                row = _fetchone_dict(cur)
                return _student_row_to_profile(row) if row else None

    return None
