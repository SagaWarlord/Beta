"""Hostel Connect beta. Run from this folder with uvicorn main:app."""

import json, sqlite3, secrets, hashlib, hmac, base64, time, io, csv, os
from datetime import datetime, timezone, timedelta
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import supabase_db
import supabase_auth
import assistant_ai

BASE_DIR = Path(__file__).resolve().parent
DIST_DIR = BASE_DIR / "dist"
SEED_PATH = BASE_DIR / "seed.json"
_EPHEMERAL_SECRET = secrets.token_hex(32)


def _session_secret() -> bytes:
    raw = os.getenv("SESSION_SECRET", "").strip()
    if not raw:
        dsn = supabase_db.get_dsn()
        raw = hashlib.sha256(f"hc-session:{dsn}".encode()).hexdigest() if dsn else _EPHEMERAL_SECRET
    return raw.encode("utf-8")


def sign_session(payload: dict) -> str:
    data = base64.urlsafe_b64encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    ).decode("ascii").rstrip("=")
    sig = hmac.new(_session_secret(), data.encode("ascii"), hashlib.sha256).hexdigest()
    return f"v2.{data}.{sig}"


def read_session(token: str) -> dict | None:
    if not token or not token.startswith("v2."):
        return None
    parts = token.split(".")
    if len(parts) != 3:
        return None
    _, data, sig = parts
    expected = hmac.new(_session_secret(), data.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        padded = data + "=" * (-len(data) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None

app = FastAPI(docs_url=None, redoc_url=None)
IST = timezone(timedelta(hours=5, minutes=30))


def stamp():
    return datetime.now(IST).isoformat(timespec="seconds")


def require(ok, msg="Access denied"):
    if not ok:
        raise HTTPException(403, msg)


def digest(p, s):
    return hashlib.scrypt(p.encode(), salt=s.encode(), n=16384, r=8, p=1).hex()


def account(db, uid, name, role, pw):
    salt = secrets.token_hex(16)
    db.execute(
        "insert into accounts values(?,?,?,?,?,1)",
        (uid, name, role, salt, digest(pw, salt)),
    )


DB = os.getenv(
    "SQLITE_DB_PATH",
    "/tmp/beta.sqlite" if os.getenv("VERCEL") else str(BASE_DIR / "beta.sqlite"),
)


def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    return db


def initialize():
    with connect() as db:
        db.executescript("""
  create table if not exists accounts(uid text primary key collate nocase,name text,role text,salt text,pw text,active integer);
  create table if not exists auth(token text primary key,uid text,expires integer);
  create table if not exists campus(id integer primary key,body text);
  create table if not exists sessions(id integer primary key,label text,type text,date text,status text,token text unique,owner text);
  create table if not exists scan_logs(id integer primary key,student text,session integer,direction text,at text,ts real,request text,unique(student,request));
  create index if not exists recent on scan_logs(student,ts);
  """)
        if db.execute("select count(*) from campus").fetchone()[0]:
            return
        seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
        d = seed["SEED"]
        for i, r in enumerate(d["students"]):
            r.update(
                roll=f"CS{101+i}",
                mobile=r.get("mobile") or f"981001{1001+i}",
                branch=r.get("branch") or "CSE",
                presence="IN" if i % 2 else "OUT",
            )
            account(db, r["roll"], r["name"], "Student", "test123")
        for role, name in seed["ROLES"].items():
            if role == "Student":
                continue
            uid = {"Administrator": "masteradmin", "Warden": "admin"}.get(
                role, role.split()[-1].lower()
            )
            account(
                db,
                uid,
                name,
                role,
                {"admin": "admin123", "masteradmin": "master123"}.get(uid, "demo123"),
            )
        for n in d["notifications"]:
            if n["to"] == "Student":
                n["target"] = "Udit"
        db.execute("insert into campus values(1,?)", (json.dumps(d),))


initialize()


def visible(d, u):
    r, n = u["role"], u["name"]
    shared = "notices events contacts results notifications".split()
    allow = {
        "Student": "applications complaints fees attendance feedback students rooms menu signups",
        "Hostel Worker": "complaints tasks",
        "Mess Staff": "menu attendance feedback tasks complaints",
        "Security Guard": "visitors applications",
        "Event Coordinator": "",
    }
    out = {
        k: (
            [x.copy() for x in v]
            if r not in allow or k in shared + allow[r].split()
            else []
        )
        for k, v in d.items()
    }
    if r == "Student":
        for k in "applications complaints fees attendance feedback".split():
            out[k] = [x for x in out[k] if x["student"] == n]
        out["students"] = [x for x in out["students"] if x["roll"] == u["uid"]]
        out["signups"] = [x for x in out["signups"] if x["user"] == n]
        for x in out["rooms"]:
            x["total"] = sum(s["room"] == x["room"] for s in d["students"])
    if r == "Security Guard":
        out["applications"] = [
            x for x in out["applications"] if x["status"] == "Approved"
        ]
    if r in ("Mess Staff", "Hostel Worker"):
        out["tasks"] = [x for x in out["tasks"] if x["owner"] == n]
        out["complaints"] = [
            x
            for x in out["complaints"]
            if x["worker"] == n or (r == "Mess Staff" and x["category"] == "Mess")
        ]
    out["notifications"] = [
        x
        for x in out["notifications"]
        if x["to"] in ("All", r) and (not x.get("target") or x["target"] == n)
    ]
    return out


def change(db, d, u, b):
    r, n = u["role"], u["name"]
    staff = r in ("Administrator", "Warden")
    k, v, i = b["table"], b["value"], b.get("id")
    require(k in d and isinstance(v, dict))
    if i is not None:
        require(any(x["id"] == i for x in visible(d, u)[k]))
        row = next(x for x in d[k] if x["id"] == i)
        if k == "notifications":
            marker = "|" + u["uid"] + "|"
            if marker not in row["read"]:
                row["read"] += marker
            return
        allowed = {
            "applications": staff,
            "complaints": staff or r in ("Student", "Hostel Worker"),
            "students": staff,
            "menu": r == "Mess Staff" or staff,
            "fees": r == "Student" or staff,
            "tasks": r in ("Mess Staff", "Hostel Worker"),
            "visitors": staff or r == "Security Guard",
        }
        require(allowed.get(k))
        fields = {
            "students": "room status mobile branch",
            "applications": "status",
            "complaints": "worker status",
            "fees": "status paidOn method txId utr bank receiptNo",
            "menu": "breakfast lunch snacks dinner",
            "tasks": "status",
            "visitors": "out",
        }[k].split()
        if k == "students" and "name" in v and v["name"] != row["name"]:
            require(
                v["name"].strip() and not any(x["name"] == v["name"] for x in d[k]),
                "Name must be unique in this demo",
            )
            previous = row["name"]
            db.execute(
                "update accounts set name=? where uid=?", (v["name"], row["roll"])
            )
            for table in d.values():
                for x in table:
                    for field in ["student", "target", "user"]:
                        if x.get(field) == previous:
                            x[field] = v["name"]
            row["name"] = v["name"]
        if k == "students" and v.get("room", "-") != "-":
            room = next((x for x in d["rooms"] if x["room"] == v["room"]), None)
            require(
                room
                and sum(x["room"] == room["room"] and x["id"] != i for x in d[k])
                < int(room["beds"]),
                "Room unavailable",
            )
        row.update({a: v[a] for a in fields if a in v})
        return
    require(
        k == "notifications"
        or (
            r == "Student"
            and k in ("applications", "complaints", "feedback", "attendance", "signups")
        )
        or (k == "visitors" and (staff or r == "Security Guard"))
        or (
            k in ("notices", "events", "results")
            and (staff or r == "Event Coordinator")
        )
        or (k == "students" and staff)
    )
    if k == "students":
        require(
            v["roll"].strip() and not any(x["name"] == v["name"] for x in d[k]),
            "Use a unique name and roll number",
        )
        account(db, v["roll"], v["name"], "Student", v.pop("password"))
        v.setdefault("branch", "CSE")
        v.update(room="-", status="Unallocated", presence="IN")
    if r == "Student" and k != "notifications":
        v["student"] = n
        if k == "signups":
            v["user"] = n
            if any(
                x["event"] == v["event"] and x["kind"] == v["kind"] and x["user"] == n
                for x in d[k]
            ):
                return
            event = next(x for x in d["events"] if x["id"] == v["event"])
            col = "registered" if v["kind"] == "r" else "volunteers"
            event[col] = int(event[col]) + 1
        if k == "attendance":
            for x in d[k]:
                if (x["student"], x["meal"], x["date"]) == (n, v["meal"], v["date"]):
                    x.update(v)
                    return
    d[k].insert(0, dict(v, id=max([x["id"] for x in d[k]] + [0]) + 1))


def build_sqlite_profile(d: dict, u: dict) -> dict:
    r = u["role"]
    if r == "Student":
        s = next((x for x in d["students"] if x.get("roll") == u["uid"]), None)
        room_no = (s or {}).get("room", "-")
        rm = next((x for x in d["rooms"] if x.get("room") == room_no), None)
        return {
            "source": "local_sqlite",
            "db_id": (s or {}).get("id"),
            "uid": u["uid"],
            "roll_no": u["uid"],
            "name": u["name"],
            "role": r,
            "room_no": room_no,
            "block": (rm or {}).get("block"),
            "floor": (rm or {}).get("floor"),
            "mobile_no": (s or {}).get("mobile", "-"),
            "branch": (s or {}).get("branch", "-"),
            "state": (s or {}).get("presence", "IN"),
            "allocation_status": (s or {}).get("status", "Unallocated"),
            "last_scan_at": None,
            "hostel_name": "Tagore Bhawan",
            "warden_name": "Dr. Meera Nair",
            "warden_username": "admin",
        }
    return {
        "source": "local_sqlite",
        "uid": u["uid"],
        "username": u["uid"],
        "name": u["name"],
        "hostel_name": "Tagore Bhawan" if r in ("Warden", "Administrator") else u["name"],
        "role": r,
        "is_master": r == "Administrator",
        "managed_students": len(d["students"]) if r in ("Warden", "Administrator") else None,
    }


def supabase_students_to_rows(db_profiles: list[dict], local_students: list[dict]) -> list[dict]:
    """Map Supabase public.students profiles into the portal student row shape."""
    local_by_roll = {
        str(s.get("roll", "")).strip().lower(): s for s in local_students if s.get("roll")
    }
    rows_out = []
    for p in db_profiles:
        roll = p.get("roll_no") or str(p.get("db_id", ""))
        room_no = p.get("room_no") or "-"
        local_match = local_by_roll.get(roll.lower(), {})
        rows_out.append({
            "id": p["db_id"],
            "name": p["name"],
            "roll": roll,
            "room": room_no,
            "mobile": p.get("mobile_no") or "-",
            "branch": local_match.get("branch") or "-",
            "presence": p.get("state") or "IN",
            "status": "Allocated" if room_no and room_no != "-" else "Unallocated",
            "last_scan_at": p.get("last_scan_at"),
            "admin_id": p.get("admin_id"),
            "hostel_name": p.get("hostel_name") or "-",
        })
    return rows_out


def apply_supabase_student_profile(out: dict, d: dict, profile: dict) -> dict:
    room_no = profile.get("room_no") or "-"
    local_match = next(
        (x for x in d["students"] if str(x.get("roll", "")).lower() == profile["roll_no"].lower()),
        None,
    )
    rm = next((x for x in d["rooms"] if x.get("room") == room_no), None)
    if rm:
        profile["block"] = rm.get("block")
        profile["floor"] = rm.get("floor")
    if local_match and local_match.get("branch"):
        profile["branch"] = local_match.get("branch")
    profile["allocation_status"] = "Allocated" if room_no and room_no != "-" else "Unallocated"

    student_row = {
        "id": profile["db_id"],
        "name": profile["name"],
        "roll": profile["roll_no"],
        "room": room_no,
        "mobile": profile.get("mobile_no") or "-",
        "branch": profile.get("branch") or "-",
        "presence": profile.get("state") or "IN",
        "status": profile["allocation_status"],
        "last_scan_at": profile.get("last_scan_at"),
    }
    out["students"] = [student_row]
    for x in out.get("rooms", []):
        x["total"] = sum(s.get("room") == x.get("room") for s in d["students"])
    return out


@app.post("/api/{op}")
def api(op: str, b: dict, request: Request, response: Response):
    require(request.headers.get("x-portal") == "beta")
    token = request.cookies.get("hc", "")
    is_vercel = bool(os.getenv("VERCEL"))
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")

        def one(q, *args):
            return db.execute(q, args).fetchone()

        def rows(q, *args):
            return [dict(x) for x in db.execute(q, args)]

        if op == "login":
            login_id = str(b.get("id", "")).strip()
            password = str(b.get("password", ""))
            selected_role = str(b.get("role", "")).strip()
            require(login_id and password, "Enter your login ID and password")

            # Reject unsupported account types explicitly
            if selected_role and selected_role not in ("Student", "Warden", "Administrator"):
                raise HTTPException(403, "Login not created")

            # 1. Authenticate against Supabase (public.admins / public.students) when configured
            if supabase_auth.is_enabled():
                try:
                    profile = supabase_auth.authenticate(login_id, password, selected_role or None)
                except Exception as exc:
                    raise HTTPException(503, f"Database login error: {type(exc).__name__}")
                if profile:
                    sess_token = sign_session({
                        "uid": profile["uid"],
                        "role": profile["role"],
                        "source": "supabase",
                        "exp": int(time.time() + 43200),
                    })
                    response.set_cookie(
                        "hc", sess_token, max_age=43200, httponly=True, samesite="lax", secure=is_vercel
                    )
                    return {
                        "ok": True,
                        "source": "supabase",
                        "user": {
                            "uid": profile["uid"],
                            "name": profile["name"],
                            "role": profile["role"],
                        },
                        "profile": profile,
                    }
                if not supabase_auth.allow_local_fallback():
                    raise HTTPException(403, "Incorrect ID or password")

            # 2. Local SQLite auth fallback (when Supabase not configured or fallback enabled)
            db.execute(
                "delete from auth where token=? or expires<?", (token, time.time())
            )
            a = one("select * from accounts where uid=? and active=1", login_id)
            if selected_role == "Student":
                require(a and a["role"] == "Student", "Incorrect ID or password")
            elif selected_role in ("Warden", "Administrator"):
                require(a and a["role"] in ("Warden", "Administrator"), "Incorrect ID or password")
            require(
                a and secrets.compare_digest(a["pw"], digest(password, a["salt"])),
                "Incorrect ID or password",
            )
            new_token = secrets.token_urlsafe()
            db.execute(
                "insert into auth values(?,?,?)", (new_token, a["uid"], time.time() + 43200)
            )
            response.set_cookie(
                "hc", new_token, max_age=43200, httponly=True, samesite="lax", secure=is_vercel
            )
            return True
        if op == "logout":
            db.execute("delete from auth where token=?", (token,))
            response.delete_cookie("hc")
            return True

        # Resolve authenticated session (Supabase signed cookie OR local SQLite token)
        profile = None
        signed = read_session(token)
        if signed and signed.get("source") == "supabase":
            if not supabase_auth.is_enabled():
                raise HTTPException(401, "Sign in again")
            try:
                profile = supabase_auth.get_profile_by_identity(signed["uid"], signed["role"])
            except Exception as exc:
                raise HTTPException(503, f"Database unavailable: {type(exc).__name__}")
            if not profile:
                raise HTTPException(401, "Sign in again")
            u = {"uid": profile["uid"], "name": profile["name"], "role": profile["role"]}
        else:
            a = one(
                "select a.uid,a.name,a.role from accounts a join auth t on t.uid=a.uid where t.token=? and expires>? and active=1",
                token,
                time.time(),
            )
            if not a:
                raise HTTPException(401, "Sign in again")
            u = dict(a)

        r = u["role"]
        staff = r in ("Warden", "Administrator")
        d = json.loads(one("select body from campus")[0])
        if profile is None:
            profile = build_sqlite_profile(d, u)
        today = stamp()[:10]
        db.execute(
            "update sessions set status='Closed' where date<? and status='Active'",
            (today,),
        )

        def save():
            db.execute("update campus set body=?", (json.dumps(d),))

        if op == "state":
            out_db = visible(d, u)
            if profile.get("source") == "supabase":
                if r == "Student":
                    out_db = apply_supabase_student_profile(out_db, d, profile)
                elif staff:
                    try:
                        admin_scope = None if profile.get("is_master") else profile.get("db_id")
                        supa_students = supabase_auth.list_students_for_admin(admin_scope)
                    except Exception as exc:
                        raise HTTPException(503, f"Database unavailable: {type(exc).__name__}")
                    out_db["students"] = supabase_students_to_rows(supa_students, d["students"])
                    for x in out_db.get("rooms", []):
                        x["total"] = sum(s.get("room") == x.get("room") for s in out_db["students"])
            return dict(user=u, profile=profile, db=out_db, today=today)
        if op == "assistant_status":
            return assistant_ai.get_status()
        if op == "assistant_ask":
            question = str(b.get("question", "")).strip()
            history = b.get("history") if isinstance(b.get("history"), list) else []
            require(question, "Please enter a question.")
            out_db = visible(d, u)
            if profile.get("source") == "supabase":
                if r == "Student":
                    out_db = apply_supabase_student_profile(out_db, d, profile)
                elif staff:
                    try:
                        admin_scope = None if profile.get("is_master") else profile.get("db_id")
                        supa_students = supabase_auth.list_students_for_admin(admin_scope)
                        out_db["students"] = supabase_students_to_rows(supa_students, d["students"])
                    except Exception:
                        pass
            try:
                return assistant_ai.answer_question(question, history, out_db, u, profile)
            except ValueError as exc:
                raise HTTPException(400, str(exc))
        if op == "assistant_upload_rules":
            require(staff, "Only Wardens can upload the official rules PDF.")
            pdf_b64 = str(b.get("pdfBase64", "")).strip()
            filename = str(b.get("filename", "mmmut_hostel_rules.pdf")).strip()
            require(pdf_b64, "No PDF file received.")
            if "," in pdf_b64 and pdf_b64.startswith("data:"):
                pdf_b64 = pdf_b64.split(",", 1)[1]
            try:
                pdf_bytes = base64.b64decode(pdf_b64, validate=True)
                return assistant_ai.save_rules_pdf(pdf_bytes, filename)
            except ValueError as exc:
                raise HTTPException(400, str(exc))
            except Exception:
                raise HTTPException(400, "Invalid PDF upload.")
        if op == "supabase_status":
            require(staff)
            status = supabase_db.check_connection()
            status["auth_enabled"] = supabase_auth.is_enabled()
            status["active_source"] = profile.get("source")
            return status
        if op == "create_fee":
            require(staff)
            head = str(b.get("head", "")).strip()
            amount = str(b.get("amount", "")).strip()
            due = str(b.get("due", "")).strip()
            scope = str(b.get("scope", "all")).strip()
            target = str(b.get("target", "")).strip()
            note = str(b.get("note", "")).strip()
            payment_mode = str(b.get("paymentMode", "")).strip().lower()
            account_no = str(b.get("accountNo", "")).strip()
            ifsc = str(b.get("ifsc", "")).strip().upper()
            qr_data = str(b.get("qrData", "")).strip()
            qr_name = str(b.get("qrName", "")).strip()
            require(head and amount and due, "Fill in fee name, amount, and due date")
            try:
                require(float(amount) > 0, "Amount must be positive")
            except ValueError:
                raise HTTPException(400, "Invalid amount")
            if qr_data:
                require(
                    qr_data.startswith("data:image/") and len(qr_data) <= 2_500_000,
                    "Upload a valid UPI QR image (under 1.8 MB)",
                )
            if payment_mode == "bank":
                require(account_no and ifsc, "Enter both Account Number and IFSC code")
            elif payment_mode == "upi":
                require(bool(qr_data), "Upload a UPI QR code image")
            elif payment_mode == "both":
                require(
                    (account_no and ifsc) or bool(qr_data),
                    "Provide Account Number + IFSC or upload a UPI QR code",
                )

            if profile.get("source") == "supabase":
                try:
                    admin_scope = None if profile.get("is_master") else profile.get("db_id")
                    supa_students = supabase_auth.list_students_for_admin(admin_scope)
                    source_students = supabase_students_to_rows(supa_students, d["students"])
                except Exception as exc:
                    raise HTTPException(503, f"Database unavailable: {type(exc).__name__}")
            else:
                source_students = d["students"]

            active_students = [s for s in source_students if s.get("status") != "Inactive"]
            if scope == "student":
                recipients = [s for s in active_students if s["name"] == target]
            elif scope == "room":
                recipients = [s for s in active_students if s.get("room") == target]
            elif scope == "block":
                block_rooms = {rm["room"] for rm in d["rooms"] if rm.get("block") == target}
                recipients = [s for s in active_students if s.get("room") in block_rooms]
            else:
                recipients = active_students
            require(recipients, "No matching active students found")
            next_fee_id = max([x["id"] for x in d["fees"]] + [0]) + 1
            next_note_id = max([x["id"] for x in d["notifications"]] + [0]) + 1
            created = 0
            for s in recipients:
                entry = {
                    "id": next_fee_id,
                    "student": s["name"],
                    "head": head,
                    "amount": str(int(float(amount)) if float(amount).is_integer() else round(float(amount), 2)),
                    "due": due,
                    "status": "Due",
                }
                if note:
                    entry["note"] = note
                if payment_mode:
                    entry["paymentMode"] = payment_mode
                if account_no:
                    entry["accountNo"] = account_no
                if ifsc:
                    entry["ifsc"] = ifsc
                if qr_data:
                    entry["qrData"] = qr_data
                    entry["qrName"] = qr_name or "upi-qr.png"
                d["fees"].insert(0, entry)
                d["notifications"].insert(0, {
                    "id": next_note_id,
                    "to": "Student",
                    "target": s["name"],
                    "text": f"New fee added: {head} of ₹{entry['amount']} due on {due}",
                    "link": "fees",
                    "read": "",
                })
                next_fee_id += 1
                next_note_id += 1
                created += 1
            save()
            return dict(created=created, head=head)
        if op == "change":
            if (
                profile.get("source") == "supabase"
                and b.get("table") == "students"
                and b.get("id") is not None
                and staff
                and isinstance(b.get("value"), dict)
                and "room" in b["value"]
            ):
                admin_scope = None if profile.get("is_master") else profile.get("db_id")
                try:
                    updated = supabase_auth.update_student_room(
                        int(b["id"]),
                        b["value"].get("room"),
                        admin_scope,
                    )
                except Exception as exc:
                    raise HTTPException(503, f"Database unavailable: {type(exc).__name__}")
                require(updated is not None, "Student not found or access denied")
                return True
            try:
                change(db, d, u, b)
            except sqlite3.IntegrityError:
                raise HTTPException(409, "ID already exists")
            save()
            return True
        if op == "addadmin":
            require(r == "Administrator")
            try:
                account(db, b["id"].strip(), b["name"], "Warden", b["password"])
            except sqlite3.IntegrityError:
                raise HTTPException(409, "ID already exists")
            return True
        if op == "disable":
            require(
                staff
                and one(
                    "select uid from accounts where uid=? and role='Student'", b["roll"]
                )
            )
            db.execute("update accounts set active=0 where uid=?", (b["roll"],))
            for x in d["students"]:
                if x["roll"] == b["roll"]:
                    x.update(status="Inactive", room="-")
            save()
            return True
        if op == "gate":
            require(staff or r in ("Student", "Security Guard"))
            date = b.get("date", "")
            where = " where (?='' or date=?) and (? or student=?)"
            logs = rows(
                "select l.id,l.student roll,a.name,s.label,l.direction,l.at from scan_logs l join sessions s on s.id=l.session join accounts a on l.student=a.uid"
                + where
                + " order by l.id desc",
                date,
                date,
                r != "Student",
                u["uid"],
            )
            return dict(
                logs=logs,
                sessions=(
                    rows(
                        "select id,label,type,date,status,owner,(select count(*) from scan_logs where session=s.id) entries from sessions s order by id desc"
                    )
                    if staff
                    else []
                ),
                admins=(
                    rows(
                        "select uid,name,role from accounts where role in ('Warden','Administrator')"
                    )
                    if r == "Administrator"
                    else []
                ),
            )
        if op == "issue":
            require(staff and b["type"] in ["Auto", "IN", "OUT"])
            if b["type"] == "Auto":
                db.execute(
                    "update sessions set status='Closed' where date=? and type='Auto'",
                    (today,),
                )
            cur = db.execute(
                "insert into sessions(label,type,date,status,token,owner) values(?,?,?,'Active',?,?)",
                (b["label"], b["type"], today, secrets.token_urlsafe(), u["uid"]),
            )
            return cur.lastrowid
        if op in ("qr", "close", "archive"):
            require(staff)
            s = one("select * from sessions where id=?", b["id"])
            require(s)
            if op == "qr":
                require(
                    s["status"] == "Active" and s["date"] == today, "Session expired"
                )
                return s["token"]
            db.execute(
                "update sessions set status=? where id=?",
                ("Closed" if op == "close" else "Archived", s["id"]),
            )
            return True
        if op == "scan":
            require(r == "Student")
            uid = u["uid"]
            now = time.time()
            old = one(
                "select * from scan_logs where student=? and request=?",
                uid,
                b["request"],
            )
            if old:
                return dict(old)
            s = one(
                "select * from sessions where token=? and status='Active' and date=?",
                b["token"],
                today,
            )
            require(s, "Invalid, closed or expired QR")
            require(
                not one(
                    "select id from scan_logs where student=? and ts>?", uid, now - 60
                ),
                "Already recorded. Wait 60 seconds.",
            )
            if s["type"] != "Auto":
                require(
                    not one(
                        "select id from scan_logs where student=? and session=?",
                        uid,
                        s["id"],
                    ),
                    "Already marked for this session",
                )
            x = next(x for x in d["students"] if x["roll"] == uid)
            x["presence"] = (
                s["type"]
                if s["type"] != "Auto"
                else ("IN" if x["presence"] == "OUT" else "OUT")
            )
            save()
            cur = db.execute(
                "insert into scan_logs(student,session,direction,at,ts,request) values(?,?,?,?,?,?)",
                (uid, s["id"], x["presence"], stamp(), now, b["request"]),
            )
            return dict(one("select * from scan_logs where id=?", cur.lastrowid))
        raise HTTPException(404, "Unknown operation")


@app.get("/api/supabase/status")
def supabase_status():
    return supabase_db.check_connection()


if (DIST_DIR / "assets").is_dir():

    @app.get("/")
    @app.get("/scan")
    @app.get("/admin")
    def home():
        return FileResponse(DIST_DIR / "index.html")

    app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"))
