"""Live Campus Data + MMMUT Hostel Rules PDF RAG + Gemini API Assistant.

Works in two modes:
  1. Gemini AI mode (when GEMINI_API_KEY is configured):
     Sends a role-scoped snapshot of the logged-in user's LIVE campus data
     plus the top retrieved chunks from the official MMMUT hostel rules PDF
     to the Gemini REST API (via httpx, zero heavy SDK dependency).
  2. Live local fallback mode (when GEMINI_API_KEY is not set or API fails):
     Answers real questions directly from the user's live campus data
     (mess menu, pending dues, hostel/warden, complaints, applications,
     notices, events, contacts) and matching PDF rules excerpts.
"""

from __future__ import annotations

import math
import os
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

BASE_DIR = Path(__file__).resolve().parent
DOCS_DIR = BASE_DIR / "docs"
TMP_RULES_PDF = Path("/tmp/mmmut_hostel_rules.pdf")
DEFAULT_MODEL = "gemini-2.5-flash"
IST = timezone(timedelta(hours=5, minutes=30))

# In-memory cache keyed by (path, mtime, size)
_RULES_CACHE: dict[str, Any] = {
    "key": None,
    "path": None,
    "pages": 0,
    "chunks": [],
    "source_name": None,
}

STOPWORDS = {
    "the", "and", "for", "are", "but", "not", "you", "all", "can", "had",
    "her", "was", "one", "our", "out", "day", "get", "has", "him", "his",
    "how", "its", "may", "new", "now", "old", "see", "two", "who", "did",
    "from", "have", "that", "this", "what", "when", "with", "your", "will",
    "about", "any", "into", "more", "some", "tell", "them", "they", "there",
    "their", "would", "could", "should", "which", "where", "here", "does",
    "please", "give", "show", "know", "need", "help", "much", "many", "still",
    "hostel", "mmmut", "college", "university", "today", "todays",
}


def _gemini_key() -> str:
    return os.getenv("GEMINI_API_KEY", "").strip()


def _gemini_model() -> str:
    return os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL


def _tokenize(text: str) -> list[str]:
    return [
        tok
        for tok in re.findall(r"[a-z0-9]+", (text or "").lower())
        if len(tok) > 1 and tok not in STOPWORDS
    ]


def _find_rules_file() -> Path | None:
    """Locate the active MMMUT hostel rules PDF/TXT/MD file."""
    candidates: list[Path] = []
    # Uploaded override in /tmp on Vercel (if newer than bundled docs)
    if TMP_RULES_PDF.is_file():
        candidates.append(TMP_RULES_PDF)
    if DOCS_DIR.is_dir():
        for name in ("mmmut_hostel_rules.pdf", "hostel_rules.pdf", "rules.pdf"):
            p = DOCS_DIR / name
            if p.is_file():
                candidates.append(p)
        for p in sorted(DOCS_DIR.glob("*.pdf")):
            if p not in candidates:
                candidates.append(p)
        for name in ("mmmut_hostel_rules.md", "mmmut_hostel_rules.txt", "hostel_rules.md", "hostel_rules.txt"):
            p = DOCS_DIR / name
            if p.is_file():
                candidates.append(p)
    if not candidates:
        return None
    # Prefer the most recently modified file if both /tmp upload and bundled file exist
    return max(candidates, key=lambda p: p.stat().st_mtime)


def _chunk_text(text: str, page: int, chunk_size: int = 750, overlap: int = 120) -> list[dict[str, Any]]:
    cleaned = re.sub(r"[ \t]+", " ", text or "")
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    if not cleaned:
        return []
    chunks: list[dict[str, Any]] = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        if end < len(cleaned):
            # Prefer breaking at a newline or sentence end
            bp = max(cleaned.rfind("\n", start + 200, end), cleaned.rfind(". ", start + 200, end))
            if bp > start:
                end = bp + 1
        snippet = cleaned[start:end].strip()
        if snippet:
            chunks.append({
                "page": page,
                "text": snippet,
                "tokens": Counter(_tokenize(snippet)),
            })
        if end >= len(cleaned):
            break
        start = max(start + 1, end - overlap)
    return chunks


def load_rules_index() -> dict[str, Any]:
    """Load and cache the MMMUT hostel rules PDF/text chunks."""
    path = _find_rules_file()
    if path is None:
        return {"loaded": False, "source_name": None, "pages": 0, "chunks": []}

    stat = path.stat()
    key = (str(path), stat.st_mtime_ns, stat.st_size)
    if _RULES_CACHE["key"] == key:
        return {
            "loaded": bool(_RULES_CACHE["chunks"]),
            "source_name": _RULES_CACHE["source_name"],
            "pages": _RULES_CACHE["pages"],
            "chunks": _RULES_CACHE["chunks"],
        }

    chunks: list[dict[str, Any]] = []
    pages = 0
    try:
        if path.suffix.lower() == ".pdf":
            from pypdf import PdfReader

            reader = PdfReader(str(path))
            pages = len(reader.pages)
            for idx, page in enumerate(reader.pages, start=1):
                txt = page.extract_text() or ""
                chunks.extend(_chunk_text(txt, page=idx))
        else:
            txt = path.read_text(encoding="utf-8", errors="ignore")
            pages = 1
            chunks.extend(_chunk_text(txt, page=1))
    except Exception as exc:
        print(f"[assistant] failed to read rules file {path.name}: {type(exc).__name__}")
        return {"loaded": False, "source_name": path.name, "pages": 0, "chunks": []}

    _RULES_CACHE.update(
        key=key,
        path=str(path),
        pages=pages,
        chunks=chunks,
        source_name=path.name,
    )
    return {
        "loaded": bool(chunks),
        "source_name": path.name,
        "pages": pages,
        "chunks": chunks,
    }


def save_rules_pdf(data: bytes, filename: str = "mmmut_hostel_rules.pdf") -> dict[str, Any]:
    """Save an uploaded official MMMUT hostel rules PDF and refresh the RAG index."""
    if not data.startswith(b"%PDF-"):
        raise ValueError("Uploaded file must be a valid PDF.")
    if len(data) > 10 * 1024 * 1024:
        raise ValueError("Rules PDF must be smaller than 10 MB.")

    target = TMP_RULES_PDF if os.getenv("VERCEL") else (DOCS_DIR / "mmmut_hostel_rules.pdf")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    _RULES_CACHE["key"] = None  # force re-index
    info = load_rules_index()
    if not info["loaded"]:
        raise ValueError("PDF saved, but no readable text could be extracted (it may be scanned images only).")
    return {
        "ok": True,
        "source_name": filename or target.name,
        "pages": info["pages"],
        "chunks": len(info["chunks"]),
    }


def retrieve_rules(query: str, top_k: int = 4) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Retrieve the top-k most relevant chunks using lightweight TF-IDF scoring."""
    index = load_rules_index()
    chunks = index["chunks"]
    meta = {
        "loaded": index["loaded"],
        "source_name": index["source_name"],
        "pages": index["pages"],
        "chunks_count": len(chunks),
    }
    if not chunks:
        return [], meta

    q_tokens = _tokenize(query)
    if not q_tokens:
        return [], meta

    n_docs = len(chunks)
    df: Counter[str] = Counter()
    for ch in chunks:
        for t in ch["tokens"]:
            df[t] += 1

    scored: list[tuple[float, dict[str, Any]]] = []
    for ch in chunks:
        score = 0.0
        toks = ch["tokens"]
        if not toks:
            continue
        doc_len = sum(toks.values()) or 1
        for qt in set(q_tokens):
            tf = toks.get(qt, 0)
            if tf:
                idf = math.log(1 + (n_docs - df[qt] + 0.5) / (df[qt] + 0.5))
                score += (tf / (tf + 1.2 * (0.25 + 0.75 * (doc_len / 90.0)))) * idf
        if score > 0:
            scored.append((score, ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [c for _, c in scored[:top_k]], meta


def get_status() -> dict[str, Any]:
    """Return non-sensitive AI Help Assistant status for the UI badge."""
    index = load_rules_index()
    gemini_ready = bool(_gemini_key())
    return {
        "mode": "gemini" if gemini_ready else "live_local",
        "gemini_configured": gemini_ready,
        "model": _gemini_model() if gemini_ready else None,
        "rules_loaded": index["loaded"],
        "rules_file": index["source_name"],
        "rules_pages": index["pages"],
        "rules_chunks": len(index["chunks"]),
    }


def _today_ist() -> tuple[str, str]:
    now = datetime.now(IST)
    return now.strftime("%Y-%m-%d"), now.strftime("%A")


def build_campus_context(out_db: dict[str, Any], user: dict[str, Any], profile: dict[str, Any]) -> str:
    """Build a concise, strictly role-scoped live campus snapshot for the assistant."""
    role = user.get("role", "Student")
    name = user.get("name", "User")
    uid = user.get("uid", "")
    today_str, weekday = _today_ist()
    lines: list[str] = [
        "College: Madan Mohan Malaviya University of Technology (MMMUT)",
        f"Today (IST): {weekday}, {today_str}",
        f"Logged-in user: {name} | Role: {role} | Login ID: {uid}",
    ]

    # Profile summary
    if role == "Student":
        me = (out_db.get("students") or [{}])[0]
        hostel = profile.get("hostel_name") or profile.get("warden_name") or "-"
        lines += [
            f"Room: {profile.get('room_no') or me.get('room', '-')} (Block {profile.get('block', '-')}, Floor {profile.get('floor', '-')})",
            f"Hostel / Assigned Warden: {hostel}"
            + (f" ({profile.get('warden_username')})" if profile.get("warden_username") not in (None, "-") else ""),
            f"Mobile: {profile.get('mobile_no') or me.get('mobile', '-')} | Branch: {profile.get('branch') or me.get('branch', '-')}",
            f"Gate presence state: {profile.get('state') or me.get('presence', 'IN')} | Last scan: {profile.get('last_scan_at') or 'No scans yet'}",
        ]
    elif role in ("Warden", "Administrator"):
        hostel = profile.get("hostel_name") or name
        lines.append(f"Managing Hostel: {hostel} | Master Admin: {'Yes' if profile.get('is_master') else 'No'}")

    # Today's & weekly mess menu
    menu = out_db.get("menu") or []
    today_menu = next((m for m in menu if str(m.get("day", "")).lower() == weekday.lower()), None)
    if today_menu:
        lines += [
            "",
            f"=== TODAY'S MESS MENU ({weekday}) ===",
            f"Breakfast (7:30-9:00 am): {today_menu.get('breakfast', '-')}",
            f"Lunch (12:30-2:00 pm): {today_menu.get('lunch', '-')}",
            f"Snacks: {today_menu.get('snacks', '-')}",
            f"Dinner (7:30-9:00 pm): {today_menu.get('dinner', '-')}",
        ]
    if menu:
        lines.append("Weekly menu summary:")
        for m in menu:
            lines.append(
                f"  - {m.get('day')}: B={m.get('breakfast')} | L={m.get('lunch')} | S={m.get('snacks')} | D={m.get('dinner')}"
            )

    # Role-specific operational records
    fees = out_db.get("fees") or []
    due_fees = [f for f in fees if f.get("status") == "Due"]
    paid_fees = [f for f in fees if f.get("status") == "Paid"]
    if role == "Student":
        total_due = sum(float(f.get("amount", 0) or 0) for f in due_fees)
        total_paid = sum(float(f.get("amount", 0) or 0) for f in paid_fees)
        lines += ["", f"=== YOUR FEES (Due: ₹{total_due:,.0f} | Paid: ₹{total_paid:,.0f}) ==="]
        for f in due_fees[:10]:
            extra = ""
            if f.get("accountNo"):
                extra = f" [Bank Acc: {f['accountNo']}, IFSC: {f.get('ifsc', '')}]"
            elif f.get("qrData"):
                extra = " [UPI QR available]"
            lines.append(f"  - DUE: {f.get('head')} — ₹{f.get('amount')} (due {f.get('due')}){extra}")
        for f in paid_fees[:8]:
            lines.append(f"  - PAID: {f.get('head')} — ₹{f.get('amount')} ({f.get('paidOn') or f.get('due')})")
    elif role in ("Warden", "Administrator"):
        students = out_db.get("students") or []
        out_count = sum(1 for s in students if s.get("presence") == "OUT")
        in_count = sum(1 for s in students if s.get("presence") == "IN")
        unalloc = sum(1 for s in students if s.get("status") == "Unallocated" or s.get("room") == "-")
        total_due = sum(float(f.get("amount", 0) or 0) for f in due_fees)
        total_paid = sum(float(f.get("amount", 0) or 0) for f in paid_fees)
        lines += [
            "",
            "=== HOSTEL SUMMARY (WARDEN) ===",
            f"Total students: {len(students)} | IN: {in_count} | OUT: {out_count} | Unallocated: {unalloc}",
            f"Fees Collected: ₹{total_paid:,.0f} ({len(paid_fees)} records) | Fees Pending: ₹{total_due:,.0f} ({len(due_fees)} due items)",
        ]

    # Complaints
    comps = out_db.get("complaints") or []
    if comps:
        lines += ["", "=== COMPLAINTS ==="]
        if role in ("Warden", "Administrator"):
            by_status = Counter(c.get("status", "Open") for c in comps)
            lines.append("Status counts: " + ", ".join(f"{k}={v}" for k, v in by_status.items()))
        for c in comps[:15]:
            who = f" [{c.get('student')}]" if role != "Student" else ""
            lines.append(
                f"  - #{c.get('id')}{who} {c.get('title')} ({c.get('category')}, {c.get('priority')} priority) — Status: {c.get('status')} | Worker: {c.get('worker', '-')}"
            )
    elif role == "Student":
        lines += ["", "=== COMPLAINTS ===", "You have no complaints submitted."]

    # Applications
    apps = out_db.get("applications") or []
    if apps:
        lines += ["", "=== APPLICATIONS ==="]
        for a in apps[:12]:
            who = f" [{a.get('student')}]" if role != "Student" else ""
            lines.append(
                f"  - #{a.get('id')}{who} {a.get('type')} ({a.get('from')} to {a.get('to')}) — {a.get('reason')} | Status: {a.get('status')}"
            )
    elif role == "Student":
        lines += ["", "=== APPLICATIONS ===", "You have no leave/room applications."]

    # Staff tasks (for staff/warden)
    tasks = out_db.get("tasks") or []
    if tasks and role in ("Warden", "Administrator", "Mess Staff", "Hostel Worker"):
        lines += ["", "=== STAFF TASKS ==="]
        for t in tasks[:10]:
            lines.append(f"  - {t.get('task')} (Owner: {t.get('owner')}, Due: {t.get('due')}) — {t.get('status')}")

    # Notices & Events
    notices = out_db.get("notices") or []
    if notices:
        lines += ["", "=== RECENT NOTICES ==="]
        for n in notices[:8]:
            lines.append(f"  - [{n.get('type')}] {n.get('title')} ({n.get('date')}): {n.get('details')}")

    events = out_db.get("events") or []
    if events:
        lines += ["", "=== UPCOMING EVENTS ==="]
        for e in events[:6]:
            lines.append(f"  - {e.get('name')} on {e.get('date')} at {e.get('venue')} ({e.get('registered')} registered)")

    # Contacts
    contacts = out_db.get("contacts") or []
    if contacts:
        lines += ["", "=== CAMPUS CONTACTS ==="]
        for c in contacts[:12]:
            lines.append(f"  - {c.get('name')} ({c.get('role')}): {c.get('phone')}")

    return "\n".join(lines)


def _local_live_answer(
    question: str,
    out_db: dict[str, Any],
    user: dict[str, Any],
    profile: dict[str, Any],
    rule_chunks: list[dict[str, Any]],
    rules_meta: dict[str, Any],
) -> tuple[str, list[str]]:
    """Smart live-data fallback answerer when GEMINI_API_KEY is not configured."""
    ql = question.lower()
    role = user.get("role", "Student")
    today_str, weekday = _today_ist()
    sources: list[str] = []
    parts: list[str] = []

    menu = out_db.get("menu") or []
    days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    target_day = next((d for d in days if d in ql), weekday.lower())
    day_menu = next((m for m in menu if str(m.get("day", "")).lower() == target_day), None)

    # 1. Mess / meals
    if re.search(r"breakfast|lunch|snack|dinner|menu|mess|food|meal|eat", ql) and day_menu:
        sources.append("Live Mess Menu")
        label = day_menu.get("day")
        if "dinner" in ql:
            parts.append(f"**{label}'s Dinner** (7:30–9:00 pm): {day_menu.get('dinner')}")
        elif "lunch" in ql:
            parts.append(f"**{label}'s Lunch** (12:30–2:00 pm): {day_menu.get('lunch')}")
        elif "breakfast" in ql:
            parts.append(f"**{label}'s Breakfast** (7:30–9:00 am): {day_menu.get('breakfast')}")
        elif "snack" in ql:
            parts.append(f"**{label}'s Snacks**: {day_menu.get('snacks')}")
        else:
            parts.append(
                f"**{label}'s Mess Menu ({today_str}):**\n"
                f"• Breakfast (7:30–9:00 am): {day_menu.get('breakfast')}\n"
                f"• Lunch (12:30–2:00 pm): {day_menu.get('lunch')}\n"
                f"• Snacks: {day_menu.get('snacks')}\n"
                f"• Dinner (7:30–9:00 pm): {day_menu.get('dinner')}"
            )

    # 2. Fees & dues
    if re.search(r"fee|due|pay|payment|paid|pending amount|receipt|balance", ql):
        sources.append("Live Fees")
        fees = out_db.get("fees") or []
        due_fees = [f for f in fees if f.get("status") == "Due"]
        paid_fees = [f for f in fees if f.get("status") == "Paid"]
        total_due = sum(float(f.get("amount", 0) or 0) for f in due_fees)
        total_paid = sum(float(f.get("amount", 0) or 0) for f in paid_fees)
        if role == "Student":
            if due_fees:
                items = "\n".join(f"• {f.get('head')}: ₹{float(f.get('amount', 0)):,.0f} (due {f.get('due')})" for f in due_fees[:8])
                parts.append(f"You have **₹{total_due:,.0f}** pending across {len(due_fees)} fee(s):\n{items}\nTotal already paid: ₹{total_paid:,.0f}.")
            else:
                parts.append(f"You have **no pending dues**! Total paid on record: ₹{total_paid:,.0f}.")
        else:
            parts.append(
                f"**Fee Summary:**\n• Pending: **₹{total_due:,.0f}** ({len(due_fees)} due items)\n• Collected: **₹{total_paid:,.0f}** ({len(paid_fees)} paid records)"
            )

    # 3. Warden / room / hostel / profile
    if re.search(r"warden|hostel|my room|room no|block|profile|who am i|presence|inside|outside", ql):
        sources.append("Live Profile")
        if role == "Student":
            me = (out_db.get("students") or [{}])[0]
            hostel = profile.get("hostel_name") or profile.get("warden_name") or "-"
            parts.append(
                f"**Your Details:**\n• Hostel / Warden: **{hostel}**\n• Room: **{profile.get('room_no') or me.get('room', '-')}**\n"
                f"• Roll No: {profile.get('roll_no') or user.get('uid')}\n• Status: **{profile.get('state') or me.get('presence', 'IN')}**"
            )
        else:
            students = out_db.get("students") or []
            out_c = sum(1 for s in students if s.get("presence") == "OUT")
            in_c = sum(1 for s in students if s.get("presence") == "IN")
            parts.append(
                f"**{profile.get('hostel_name') or user.get('name')}** has **{len(students)}** students (**{in_c} IN**, **{out_c} OUT**)."
            )

    # 4. Complaints (specific keyword matching like "fan complaint")
    if re.search(r"complain|repair|issue|fan|tap|leak|wifi|wi-fi|light|status|ticket|plumb|electr|carpent", ql):
        comps = out_db.get("complaints") or []
        q_words = [w for w in _tokenize(ql) if w not in {"complaint", "complaints", "status", "repair", "issue"}]
        matched = [
            c for c in comps
            if any(w in (c.get("title", "") + " " + c.get("category", "")).lower() for w in q_words)
        ] if q_words else comps
        if matched or "complain" in ql or "repair" in ql:
            sources.append("Live Complaints")
            if matched:
                lines = [
                    f"• {c.get('title')} ({c.get('category')}) — **{c.get('status')}**"
                    + (f" [Worker: {c.get('worker')}]" if c.get("worker") not in (None, "-") else "")
                    for c in matched[:6]
                ]
                parts.append("**Matching Complaints:**\n" + "\n".join(lines))
            elif role == "Student":
                parts.append("You currently have no complaints matching that.")
            else:
                by_status = Counter(c.get("status", "Open") for c in comps)
                parts.append("**Complaint Summary:** " + ", ".join(f"{k}: {v}" for k, v in by_status.items()))

    # 5. Applications / leave
    if re.search(r"leave|application|apply|room change|home leave|approval", ql):
        sources.append("Live Applications")
        apps = out_db.get("applications") or []
        if role == "Student":
            if apps:
                items = "\n".join(f"• {a.get('type')} ({a.get('from')} → {a.get('to')}) — **{a.get('status')}**" for a in apps[:6])
                parts.append(f"**Your Applications:**\n{items}\n\nTo submit a new one, open **Applications → New application**.")
            else:
                parts.append("You have no applications yet. Open **Applications → New application** to apply.")
        else:
            pending = [a for a in apps if a.get("status") == "Pending"]
            items = "\n".join(f"• {a.get('student')}: {a.get('type')} ({a.get('from')} → {a.get('to')})" for a in pending[:6])
            parts.append(f"There are **{len(pending)} pending application(s)**." + (f"\n{items}" if items else ""))

    # 6. Notices & events
    if re.search(r"notice|event|announce|cricket|cultural|festival|upcoming", ql):
        sources.append("Live Notices & Events")
        notices = out_db.get("notices") or []
        events = out_db.get("events") or []
        lines = []
        if notices:
            lines.append("**Recent Notices:**\n" + "\n".join(f"• {n.get('title')} ({n.get('date')}) — {n.get('details')}" for n in notices[:4]))
        if events:
            lines.append("**Upcoming Events:**\n" + "\n".join(f"• {e.get('name')} ({e.get('date')}, {e.get('venue')})" for e in events[:4]))
        if lines:
            parts.append("\n\n".join(lines))

    # 7. Contacts
    if re.search(r"contact|phone|number|emergency|ambulance|medical|call", ql):
        sources.append("Campus Directory")
        contacts = out_db.get("contacts") or []
        if contacts:
            parts.append("**Contacts (Demo Directory):**\n" + "\n".join(f"• {c.get('name')} ({c.get('role')}): {c.get('phone')}" for c in contacts[:8]))

    # 8. Students IN/OUT count for warden
    if role != "Student" and re.search(r"student|resident|out|in\b|unallocat", ql) and "Live Profile" not in sources:
        sources.append("Live Students")
        students = out_db.get("students") or []
        out_c = sum(1 for s in students if s.get("presence") == "OUT")
        in_c = sum(1 for s in students if s.get("presence") == "IN")
        unalloc = sum(1 for s in students if s.get("status") == "Unallocated" or s.get("room") == "-")
        parts.append(f"**Students Summary:** Total **{len(students)}** · **{in_c} IN** · **{out_c} OUT** · **{unalloc} Unallocated**.")

    # 9. Rules PDF excerpts
    if rule_chunks and (re.search(r"rule|curfew|timing|policy|fine|ragging|guest|visitor|discipline|electricity|allow|ban", ql) or not parts):
        sources.append(f"{rules_meta.get('source_name') or 'MMMUT Rules PDF'}")
        excerpts = "\n\n".join(f"(Page {c['page']}) {c['text']}" for c in rule_chunks[:2])
        parts.append(f"**From Official Rules ({rules_meta.get('source_name')}):**\n{excerpts}")

    if not parts:
        if not rules_meta["loaded"] and re.search(r"rule|curfew|policy|fine|ragging", ql):
            return (
                "No official MMMUT hostel rules PDF has been uploaded yet. Ask a Warden to upload `mmmut_hostel_rules.pdf` right here on the Help Assistant page (or place it in `docs/mmmut_hostel_rules.pdf`).",
                ["Live Campus Data"],
            )
        return (
            "I couldn't find an exact match in your live campus data. Try asking:\n"
            "• \"What is today's dinner?\"\n"
            "• \"Do I have any pending dues?\"\n"
            "• \"Who is my warden?\"\n"
            "• \"What is the status of my fan complaint?\"\n"
            "• \"Any recent notices?\"",
            ["Live Campus Data"],
        )

    return "\n\n".join(parts), sources


def answer_question(
    question: str,
    history: list[dict[str, str]],
    out_db: dict[str, Any],
    user: dict[str, Any],
    profile: dict[str, Any],
) -> dict[str, Any]:
    """Answer a user question using Gemini + live campus data + MMMUT rules PDF RAG."""
    q = (question or "").strip()
    if not q:
        raise ValueError("Please enter a question.")

    rule_chunks, rules_meta = retrieve_rules(q, top_k=4)
    context = build_campus_context(out_db, user, profile)
    sources: list[str] = ["Live Campus Data"]
    if rule_chunks:
        pages_cited = sorted({f"p.{c['page']}" for c in rule_chunks})
        sources.append(f"{rules_meta['source_name']} ({', '.join(pages_cited)})")

    api_key = _gemini_key()
    if api_key:
        model = _gemini_model()
        rules_block = (
            "\n\n".join(
                f"[Excerpt from {rules_meta['source_name']}, Page {c['page']}]\n{c['text']}"
                for c in rule_chunks
            )
            if rule_chunks
            else "No official MMMUT hostel rules PDF is loaded yet. If asked about official policy/curfew/fines not in the live data, clearly say the official rules PDF hasn't been uploaded yet."
        )
        system_prompt = (
            "You are Hostel Connect AI, the helpful campus assistant for "
            "Madan Mohan Malaviya University of Technology (MMMUT).\n"
            "Answer the user's question accurately, concisely, and warmly using ONLY "
            "the LIVE CAMPUS DATA and OFFICIAL HOSTEL RULES excerpts below.\n"
            "Rules:\n"
            "- Never invent fees, rules, phone numbers, statuses, or menu items not present in the context.\n"
            "- When citing a hostel rule from the PDF excerpts, mention the page number (e.g., 'per Page 4').\n"
            "- If a fee/complaint/application is not in the live data, say so clearly.\n"
            "- Keep answers clear and easy to scan with short bullets when helpful.\n"
            "- For Student users, only discuss their own personal data shown below.\n\n"
            f"--- LIVE CAMPUS DATA ---\n{context}\n\n"
            f"--- OFFICIAL MMMUT HOSTEL RULES EXCERPTS ---\n{rules_block}"
        )

        # Build multi-turn contents (last 6 messages)
        contents: list[dict[str, Any]] = []
        for msg in (history or [])[-6:]:
            role = "model" if msg.get("role") in ("bot", "model", "assistant") else "user"
            text = str(msg.get("text", "")).strip()
            if text:
                contents.append({"role": role, "parts": [{"text": text}]})
        contents.append({"role": "user", "parts": [{"text": q}]})

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(
                    url,
                    params={"key": api_key},
                    json={
                        "system_instruction": {"parts": [{"text": system_prompt}]},
                        "contents": contents,
                        "generationConfig": {
                            "temperature": 0.25,
                            "maxOutputTokens": 600,
                        },
                    },
                )
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates") or []
                reply_parts = (
                    candidates[0].get("content", {}).get("parts", [])
                    if candidates
                    else []
                )
                reply = "".join(p.get("text", "") for p in reply_parts).strip()
                if reply:
                    return {
                        "reply": reply,
                        "mode": "gemini",
                        "model": model,
                        "sources": [f"Gemini ({model})", *sources],
                        "rules_loaded": rules_meta["loaded"],
                    }
            else:
                print(f"[assistant] Gemini API HTTP {resp.status_code}")
        except Exception as exc:
            print(f"[assistant] Gemini API error: {type(exc).__name__}")

    # Seamless live-data fallback (if no key yet or Gemini call failed)
    reply, local_sources = _local_live_answer(q, out_db, user, profile, rule_chunks, rules_meta)
    return {
        "reply": reply,
        "mode": "live_local",
        "model": None,
        "sources": local_sources,
        "rules_loaded": rules_meta["loaded"],
    }

