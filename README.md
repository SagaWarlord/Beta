# Hostel Connect • local beta

A Madan Mohan Malaviya University of Technology (MMMUT) hostel portal for testing. The two imported projects now run through one FastAPI server with a React interface and SQLite. Existing passwords, database records, QR images and Git history were deliberately excluded. No cloud accounts needed.

## Windows start

Install Python 3.12 with PATH enabled. Extract the complete ZIP to a writable folder. Double-click Start-Local.cmd and keep its terminal open. First launch downloads Python packages. Open http://localhost:8000 for the dashboard, /scan for student scanning or /admin for warden gate management. Only one server should run. Stop with Ctrl+C.

For VS Code or other systems, from this directory run these commands in a Python 3.12 virtual environment.

    python -m pip install -r requirements.txt
    python -m uvicorn main:app --port 8000 --no-access-log

The dist folder is prebuilt. To modify the frontend use Node 22 or 24, npm ci, npm run build, then refresh. The FastAPI server serves dist. Run python test_beta.py for an isolated workflow check. Student records and portal activity persist in beta.sqlite created on startup. Stop the server before backing up the database. To reseed, rename beta.sqlite while stopped. Never replace it with the old hostel.db because the schemas differ.

## Accounts

Select a role to prefill the username. The authenticated account determines permission. Use separate browser profiles or an incognito window for concurrent accounts.

| Role | ID | Password |
|---|---|---|
| Student | CS101, CS102, CS103 or CS104 | test123 |
| Warden | admin | admin123 |
| Administrator | masteradmin | master123 |
| Hostel Worker | worker | demo123 |
| Mess Staff | staff | demo123 |
| Security Guard | guard | demo123 |
| Event Coordinator | coordinator | demo123 |

## Walkthrough

1. Warden → Gate & attendance → Daily QR → Print QR. Daily QR reopens the active code. Close it and generate another to invalidate printed copies. All codes expire at midnight India time. A named IN or OUT session accepts one mark per student. Daily mode toggles the saved state with a 60-second duplicate window across sessions. Student CS101 starts outside. Archive keeps historical entries.
2. Student → Scan gate QR → allow camera → point at the printed sheet. The warden register refreshes every four seconds. Choose a session or date before exporting CSV. The CSV uses these filters, independent of the table's text search.
3. Try a home leave request, approve as warden and check the student's status. Assign a complaint, sign in as worker to start and resolve it, then verify as warden. Change the meal menu as mess staff. Add visitors as security. Publish events as coordinator. Add wardens as administrator under Gate & attendance. Newly added students start inside and unallocated. Assign a room in Hostel Management.
4. Use the header search, notification bell, personal profile and compact table setting. The shared browser data refreshes every eight seconds.

## Phone testing

Use Start-WiFi.cmd only on a trusted private network with fictional data. Open http://YOUR-PC-WIFI-IP:8000/admin on the PC using its actual Wi-Fi IPv4 address before displaying or printing the QR. A localhost QR points a phone back to itself. Use the phone's Camera or Lens to scan and open the link in its browser. Sign in as a student. Opening a valid QR link submits automatically. In-browser live camera requires localhost or trusted HTTPS. Plain LAN HTTP is unencrypted. If needed, allow private-network access in Windows Firewall. The phone and PC must be able to reach each other.

## Scope

This beta uses one shared hostel for all staff. It does not migrate or isolate different legacy hostel databases. Unique student names are required by the Connect demo. Payments and receipts are simulated, complaint photos retain filenames only, contacts and Roomfather profiles are fictional, and the help assistant uses local FAQ matching. Sample calendar data starts in December 2026. The server must be running for all updates. There is no offline queue. Same-day QR screenshots can be reused until closure or expiry. The dummy credentials are public to everyone with this package. Keep off the public internet. Production needs full authorization and input validation review, real account provisioning, TLS, backups and load testing.
