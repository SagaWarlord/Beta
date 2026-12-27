import { useEffect, useState } from "react";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Bell,
  Bot,
  Building2,
  BedDouble,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Phone,
  Search,
  Settings,
  User,
  Users,
  Utensils,
  Wrench,
} from "lucide-react";
import { ACCESS, COLLEGE, MODULES } from "./data";
import { Modal, ThemeButton } from "./ui";
import { PAGES, Notifications } from "./pages";

const ICONS = [
  LayoutDashboard,
  ScanLine,
  ScanLine,
  Users,
  FileText,
  BedDouble,
  Utensils,
  IndianRupee,
  Wrench,
  Megaphone,
  Phone,
  Bot,
];
import { Gate, api, pending } from "./Gate";
import { ScanLine, ArrowUpRight } from "lucide-react";
import mmmutImg from "./MMMUT.webp";
const gateRoles = ["Security Guard"];
const choices = {
  Student: "CS101",
  Warden: "admin",
  "Hostel Worker": "worker",
  "Mess Staff": "staff",
  "Security Guard": "guard",
};
const entry = location.pathname !== "/";
function Login({ done }) {
  const [role, pick] = useState(
      location.pathname === "/admin" ? "Warden" : "Student",
    ),
    [error, set] = useState("");
  return (
    <main className="welcome">
      <ThemeButton className="corner" />
      <div className="loginbox">
        <div
          className="intro login-intro"
          style={{ "--login-bg": `url(${mmmutImg})` }}
        >
          <strong className="login-brand">
            <Building2 /> Hostel Connect
          </strong>
          <div className="login-caption">
            <h1>MMMUT</h1>
            <p>{COLLEGE}</p>
          </div>
        </div>
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            set("");
            try {
              const form = Object.fromEntries(new FormData(e.target));
              await api("login", { ...form, role });
              done();
            } catch (e) {
              set(e.message);
            }
          }}
        >
          <div>
            <h1>Welcome back</h1>
            <p>Sign in with your database login ID and password.</p>
          </div>
          <label>
            Account type
            <select
              className="inp"
              value={role}
              onChange={(e) => {
                pick(e.target.value);
                set("");
              }}
            >
              {Object.keys(choices).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            {role === "Student" ? "Roll number / Login ID" : "Username / Login ID"}
            <input
              required
              autoComplete="username"
              className="inp"
              name="id"
              placeholder={
                role === "Student"
                  ? "Enter student roll number"
                  : "Enter warden or staff username"
              }
            />
          </label>
          <label>
            Password
            <input
              required
              autoComplete="current-password"
              className="inp"
              type="password"
              name="password"
              placeholder="Enter password"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="btn w-full !py-3">
            Sign in <ArrowUpRight size={18} />
          </button>
          <p className="text-xs">
            Role, display name, room no. & profile load directly from the database.
          </p>
        </form>
      </div>
    </main>
  );
}
export default function App() {
  const [state, set] = useState(),
    [error, err] = useState("");
  const [open, setOpen] = useState(window.innerWidth >= 1024);
  const [q, setQ] = useState(""),
    [panel, setPanel] = useState(""),
    [bell, setBell] = useState(false),
    [supa, setSupa] = useState(null);
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    if (panel === "Settings" && state && ["Warden", "Administrator"].includes(state.user.role)) {
      setSupa({ loading: true });
      api("supabase_status")
        .then(setSupa)
        .catch((e) => setSupa({ connected: false, message: e.message }));
    }
  }, [panel, state]);
  async function refresh() {
    try {
      set(await api("state"));
      err("");
    } catch (e) {
      if (e.message === "Sign in again") {
        set(null);
        setPanel("");
        setBell(false);
        setQ("");
      } else err(e.message);
    }
  }
  useEffect(() => {
    if(entry && !location.hash) nav("/gate");
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
  }, []);
  if (state === undefined)
    return <div className="p-10">{error || "Opening campus…"}</div>;
  if (!state)
    return (
      <Login
        done={() => {
          nav(entry || pending ? "/gate" : "/");
          refresh();
        }}
      />
    );
  const {
    db,
    profile = {},
    user: { role, name: user, uid },
    today,
  } = state;
  const change = async (table, value, id) => {
    try {
      await api("change", { table, value, id });
      refresh();
    } catch (e) {
      alert(e.message);
    }
  };
  const insert = (k, v) => change(k, v),
    update = (k, id, v) => change(k, v, id);
  const notify = (to, text, link, target) =>
    insert("notifications", { to, text, link, target, read: "" });
  const notes = db.notifications;
  const unread = notes.filter((n) => !n.read.includes("|" + uid + "|")).length;
  const ctx = {
    db,
    profile,
    user,
    uid,
    role,
    today,
    insert,
    update,
    notify,
    notes,
    refresh,
  };
  const allowed = MODULES.filter((m) =>
    m[0] === "gate" ? gateRoles.includes(role) : ACCESS[role].includes(m[0]),
  );
  // Global search covers pages and records that are not personal
  const index = [
    ...allowed.map(([p, l, href]) => [l, p, href]),
    ...db.notices.map((n) => [n.title, "notices"]),
    ...db.events.map((n) => [n.name, "notices"]),
    ...db.contacts.map((c) => [c.name + ", " + c.role, "contacts"]),
  ];
  const hits = q
    ? index
        .filter((i) => i[0].toLowerCase().includes(q.toLowerCase()))
        .slice(0, 7)
    : [];

  return (
    <>
      <header className="fixed top-0 inset-x-0 h-14 bg-[#0b1f4d] text-white flex items-center gap-3 px-3 z-30">
        <button aria-label="Toggle sidebar" onClick={() => setOpen(!open)}>
          <Menu />
        </button>
        <Building2 />
        <b className="hidden md:block">Hostel Connect</b>
        <div className="relative flex-1 max-w-md ml-auto">
          <Search className="absolute left-2 top-2 w-4 text-slate-500" />
          <input
            className="inp !pl-8"
            placeholder="Search"
            aria-label="Global search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <div className="absolute top-11 inset-x-0 card !p-1 text-slate-900">
              {hits.map(([l, p, href], i) => (
                <button
                  key={i}
                  className="block w-full text-left p-2 hover:bg-blue-50"
                  onClick={() => {
                    if (href) window.open(href, "_blank", "noopener,noreferrer");
                    else nav("/" + p);
                    setQ("");
                  }}
                >
                  {l}
                </button>
              ))}
              {!hits.length && <p className="p-2">No matches</p>}
            </div>
          )}
        </div>
        <ThemeButton />
        <button
          aria-label="Notifications"
          className="relative"
          onClick={() => setBell(!bell)}
        >
          <Bell />
          {unread > 0 && (
            <span className="bell-badge absolute -top-2 -right-2 bg-red-600 rounded-full text-xs px-1.5">
              {unread}
            </span>
          )}
        </button>
        <button aria-label="Profile" onClick={() => setPanel("Profile")}>
          <User />
        </button>
        <button aria-label="Settings" onClick={() => setPanel("Settings")}>
          <Settings />
        </button>
        <button
          aria-label="Log out"
          onClick={() => {
            api("logout").then(() => location.assign("/"));
          }}
        >
          <LogOut />
        </button>
      </header>
      {bell && (
        <div className="fixed top-14 right-2 w-[min(24rem,95vw)] max-h-[70vh] overflow-auto z-40 shadow-xl dropdown-pop">
          <Notifications {...ctx} done={() => setBell(false)} />
        </div>
      )}
      <aside
        className={`fixed top-14 bottom-0 left-0 z-20 bg-white border-r border-slate-200 overflow-y-auto transition-all ${open ? "w-56" : "w-0 lg:w-14"}`}
      >
        {allowed.map(([p, l, href]) => {
          const Icon = ICONS[MODULES.findIndex((m) => m[0] === p)];
          if (href) {
            return (
              <a
                key={p}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                title={l}
                onClick={() => window.innerWidth < 1024 && setOpen(false)}
                className="flex gap-3 p-3.5 whitespace-nowrap font-semibold hover:bg-blue-50"
              >
                <Icon className="w-5 shrink-0" />
                {open && (
                  <>
                    <span className="flex-1">{l}</span>
                    <ArrowUpRight className="w-4 h-4 shrink-0 opacity-70" />
                  </>
                )}
              </a>
            );
          }
          return (
            <NavLink
              key={p}
              to={"/" + p}
              end
              title={l}
              onClick={() => window.innerWidth < 1024 && setOpen(false)}
              className={({ isActive }) =>
                "flex gap-3 p-3.5 whitespace-nowrap font-semibold " +
                (isActive ? "bg-blue-700 text-white" : "hover:bg-blue-50")
              }
            >
              <Icon className="w-5 shrink-0" />
              {open && l}
            </NavLink>
          );
        })}
      </aside>
      <main
        className={`workspace p-4 space-y-4 transition-all ${open ? "lg:ml-56" : "lg:ml-14"}`}
      >
        <Routes>
          {allowed
            .filter(([, , href]) => !href)
            .map(([p, l]) => {
            const Page = p === "gate" ? Gate : PAGES[p];
            return (
              <Route
                key={p}
                path={"/" + p}
                element={
                  <div key={loc.pathname} className="page-enter space-y-5">
                    {p ? (
                      <h1>{l}</h1>
                    ) : (
                      <div className="hero">
                        <div className="relative z-10">
                          <small>MMMUT / {role.toUpperCase()}</small>
                          <h1>
                            {role === "Warden" || role === "Administrator"
                              ? profile.hostel_name || profile.name || user
                              : `Hello, ${
                                  user.startsWith("Dr.")
                                    ? user.split(" ").slice(0, 2).join(" ")
                                    : user.split(" ")[0]
                                }.`}
                          </h1>
                          <p>
                            {new Date(today + "T12:00").toLocaleDateString(
                              "en-GB",
                              { dateStyle: "full" },
                            )}
                          </p>
                          {!["Student", "Warden", "Administrator"].includes(role) && (
                            <button
                              className="btn mt-5"
                              onClick={() =>
                                nav(gateRoles.includes(role) ? "/gate" : "/notices")
                              }
                            >
                              {gateRoles.includes(role) ? "Gate register" : "Noticeboard"}{" "}
                              <ArrowUpRight size={17} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    <Page key={uid} {...ctx} />
                  </div>
                }
              />
            );
          })}
          <Route
            path="/notifications"
            element={<Notifications {...ctx} full />}
          />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      {panel && (
        <Modal title={panel} close={() => setPanel("")}>
          {panel === "Profile" ? (() => {
            const displayName = profile.name || user;
            const initials = displayName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0].toUpperCase())
              .join("") || "U";
            const studentRecord = role === "Student" ? db.students[0] || {} : {};
            const isSupa = profile.source === "supabase";
            const rows =
              role === "Student"
                ? [
                    ["Full name", displayName],
                    ["Roll no. / Login ID", profile.roll_no || uid],
                    ["Room no.", profile.room_no || studentRecord.room || "—"],
                    [
                      "Hostel",
                      (profile.hostel_name && profile.hostel_name !== "-"
                        ? profile.hostel_name
                        : null) ||
                        (profile.warden_name && profile.warden_name !== "-"
                          ? profile.warden_name
                          : "—"),
                    ],
                    [
                      "Block / Floor",
                      profile.block
                        ? `Block ${profile.block}${profile.floor ? `, Floor ${profile.floor}` : ""}`
                        : "—",
                    ],
                    ["Mobile no.", profile.mobile_no || studentRecord.mobile || "—"],
                    ["Branch", profile.branch || studentRecord.branch || "—"],
                    ["Current state", profile.state || studentRecord.presence || "—"],
                    [
                      "Allocation status",
                      profile.allocation_status || studentRecord.status || "—",
                    ],
                    ["Last gate scan", profile.last_scan_at || "No scans yet"],
                    [
                      "Assigned warden",
                      profile.warden_name && profile.warden_name !== "-"
                        ? `${profile.warden_name}${
                            profile.warden_username && profile.warden_username !== "-"
                              ? ` (${profile.warden_username})`
                              : ""
                          }`
                        : "—",
                    ],
                    ["Database ID", profile.db_id != null ? `#${profile.db_id}` : "—"],
                    ["College", COLLEGE],
                  ]
                : [
                    ["Full name", displayName],
                    ["Username / Login ID", profile.username || uid],
                    ["Role", role],
                    ...(role === "Warden" || role === "Administrator"
                      ? [
                          ["Master admin", profile.is_master ? "Yes" : "No"],
                          [
                            "Managed students",
                            profile.managed_students != null
                              ? String(profile.managed_students)
                              : "—",
                          ],
                        ]
                      : []),
                    ["Database ID", profile.db_id != null ? `#${profile.db_id}` : "—"],
                    ["College", COLLEGE],
                  ];

            return (
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl grid place-items-center font-bold text-lg text-white shrink-0 bg-blue-700 shadow-lg" style={{ background: "linear-gradient(135deg, #5d5fef, #0891b2)" }}>
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-base truncate">{displayName}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="pill-branch">{role}</span>
                      <span
                        className={
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold " +
                          (isSupa
                            ? "bg-green-100 text-green-800"
                            : "bg-amber-100 text-amber-800")
                        }
                      >
                        {isSupa ? "Supabase DB" : "Local SQLite"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                  {rows.map(([label, val]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-3 px-3.5 py-2"
                    >
                      <span className="text-slate-500 text-xs shrink-0">{label}</span>
                      <span className="font-semibold text-right break-all">
                        {val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })() : (
            <div className="space-y-4">
              <div>
                <p className="mb-2">Display density</p>
                <button
                  className="btn2"
                  onClick={() => {
                    document.body.classList.toggle("compact");
                    setPanel("");
                  }}
                >
                  Toggle compact tables
                </button>
              </div>
              {["Warden", "Administrator"].includes(role) && (
                <div className="pt-3 border-t border-slate-200 space-y-1.5">
                  <b className="text-sm">Supabase database (standby)</b>
                  {supa?.loading ? (
                    <p className="text-xs">Checking transaction pooler…</p>
                  ) : supa ? (
                    <>
                      <span
                        className={
                          "inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold " +
                          (supa.connected
                            ? "bg-green-100 text-green-800"
                            : "bg-amber-100 text-amber-800")
                        }
                      >
                        {supa.connected
                          ? "Connected · Standby"
                          : "Not connected · Using local SQLite"}
                      </span>
                      <p className="text-xs">{supa.message}</p>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
