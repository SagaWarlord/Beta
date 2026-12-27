"""Helper CLI to securely hash/set scrypt passwords in Supabase tables.

Never logs or prints raw passwords or stored hashes.

Usage examples (run from Beta/ after configuring .env):

  # Check which accounts currently have scrypt-formatted hashes
  .venv\\Scripts\\python.exe supabase\\hash_passwords.py --check

  # Set/reset a Warden/Admin password in public.admins (stores scrypt$<salt>$<hash>)
  .venv\\Scripts\\python.exe supabase\\hash_passwords.py --set-admin --username admin --password "YOUR_NEW_PASSWORD"

  # Set/reset a Student password in public.students (stores password_hash + password_salt)
  .venv\\Scripts\\python.exe supabase\\hash_passwords.py --set-student --roll NB23CS014 --password "YOUR_NEW_PASSWORD"

  # Create a new Warden in public.admins
  .venv\\Scripts\\python.exe supabase\\hash_passwords.py --create-admin --username warden1 --name "Dr. Meera Nair" --password "YOUR_NEW_PASSWORD"

  # Create a new Student in public.students
  .venv\\Scripts\\python.exe supabase\\hash_passwords.py --create-student --admin-id 1 --roll CS101 --name "Udit" --mobile 9810010101 --room F30 --password "YOUR_NEW_PASSWORD"
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import supabase_auth
import supabase_db


def cmd_check() -> None:
    with supabase_db.get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, username, name, is_master, password_hash FROM public.admins ORDER BY id")
            print("=== public.admins ===")
            for aid, username, name, is_master, pw_hash in cur.fetchall():
                pw_str = pw_hash or ""
                ok = pw_str.startswith("scrypt$") or pw_str.startswith("scrypt:")
                role = "Administrator" if is_master else "Warden"
                print(f"  #{aid} {username} ({name}) [{role}] -> {'scrypt OK' if ok else 'NEEDS SCRYPT RESET'}")

            cur.execute("SELECT id, roll_no, name, room_no, password_hash, password_salt FROM public.students ORDER BY id")
            print("\n=== public.students ===")
            for sid, roll_no, name, room_no, pw_hash, pw_salt in cur.fetchall():
                ok = bool(pw_hash and pw_salt and len(pw_hash) >= 64)
                print(f"  #{sid} {roll_no} ({name}, Room {room_no or '-'}) -> {'scrypt OK' if ok else 'NEEDS SCRYPT RESET'}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage scrypt password hashes in Supabase.")
    parser.add_argument("--check", action="store_true", help="Inspect hash status for admins & students")
    parser.add_argument("--set-admin", action="store_true", help="Update password for an existing admin/warden")
    parser.add_argument("--create-admin", action="store_true", help="Insert a new admin/warden")
    parser.add_argument("--set-student", action="store_true", help="Update password for an existing student")
    parser.add_argument("--create-student", action="store_true", help="Insert a new student")

    parser.add_argument("--username")
    parser.add_argument("--name")
    parser.add_argument("--is-master", action="store_true")
    parser.add_argument("--admin-id", type=int)
    parser.add_argument("--roll")
    parser.add_argument("--mobile", default="")
    parser.add_argument("--room", default="-")
    parser.add_argument("--state", default="IN")
    parser.add_argument("--password")
    args = parser.parse_args()

    if not supabase_db.is_configured():
        raise SystemExit("Supabase is not configured. Copy .env.example to .env first.")

    if args.check:
        cmd_check()
        return

    if args.set_admin:
        if not args.username or not args.password:
            raise SystemExit("--set-admin requires --username and --password")
        hashed = supabase_auth.make_admin_password(args.password)
        with supabase_db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE public.admins SET password_hash = %s WHERE LOWER(username) = LOWER(%s) RETURNING id, username",
                    (hashed, args.username),
                )
                row = cur.fetchone()
                if not row:
                    raise SystemExit(f"Admin '{args.username}' not found.")
                print(f"Updated scrypt password for admin #{row[0]} ({row[1]}).")
        return

    if args.create_admin:
        if not args.username or not args.name or not args.password:
            raise SystemExit("--create-admin requires --username, --name, and --password")
        hashed = supabase_auth.make_admin_password(args.password)
        with supabase_db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.admins (username, name, password_hash, is_master)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id, username
                    """,
                    (args.username, args.name, hashed, bool(args.is_master)),
                )
                row = cur.fetchone()
                print(f"Created admin #{row[0]} ({row[1]}) with scrypt password.")
        return

    if args.set_student:
        if not args.roll or not args.password:
            raise SystemExit("--set-student requires --roll and --password")
        pw_hash, pw_salt = supabase_auth.make_student_password(args.password)
        with supabase_db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.students
                    SET password_hash = %s, password_salt = %s
                    WHERE LOWER(COALESCE(roll_no, '')) = LOWER(%s)
                    RETURNING id, roll_no
                    """,
                    (pw_hash, pw_salt, args.roll),
                )
                row = cur.fetchone()
                if not row:
                    raise SystemExit(f"Student '{args.roll}' not found.")
                print(f"Updated scrypt password for student #{row[0]} ({row[1]}).")
        return

    if args.create_student:
        if not args.admin_id or not args.roll or not args.name or not args.password:
            raise SystemExit("--create-student requires --admin-id, --roll, --name, and --password")
        pw_hash, pw_salt = supabase_auth.make_student_password(args.password)
        with supabase_db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.students
                      (admin_id, roll_no, name, mobile_no, room_no, password_hash, password_salt, state)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, roll_no
                    """,
                    (args.admin_id, args.roll, args.name, args.mobile, args.room, pw_hash, pw_salt, args.state),
                )
                row = cur.fetchone()
                print(f"Created student #{row[0]} ({row[1]}) with scrypt password.")
        return

    parser.print_help()


if __name__ == "__main__":
    main()

