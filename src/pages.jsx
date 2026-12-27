import { useEffect, useRef, useState } from "react";
import { api } from "./Gate";
import { COLLEGE, HOSTEL } from "./data";
import { Link } from "react-router-dom";
import { AddButton, Bars, Modal, Stats, Table } from "./ui";
import { buildReceiptMeta, downloadGPayReceiptPDF } from "./receipt";
import {
  BedDouble,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  History,
  Megaphone,
  Phone,
  Plus,
  QrCode,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from "lucide-react";

const staff = (r) => r === "Warden" || r === "Administrator";
const mine = (rows, role, user) =>
  role === "Student" ? rows.filter((r) => r.student === user) : rows;
const count = (rows, s) => rows.filter((r) => r.status === s).length;
const sum = (rows) => rows.reduce((a, r) => a + Number(r.amount), 0);
const rupees = (n) => "₹" + n.toLocaleString("en-IN");

export function Notifications({ notes, uid, role, update, done, full }) {
  const read = (n) => n.read.includes("|" + uid + "|");
  const mark = (n) =>
    !read(n) &&
    update("notifications", n.id, { read: n.read + "|" + uid + "|" });
  return (
    <section className="card">
      <div className="flex justify-between gap-2">
        <h2 className="text-lg">Notifications</h2>
        <button className="btn2" onClick={() => notes.forEach(mark)}>
          Mark all as read
        </button>
      </div>
      {notes.map((n) => (
        <div
          key={n.id}
          className={
            "flex justify-between gap-2 border-b border-slate-100 py-2 " +
            (read(n) ? "text-slate-500" : "font-semibold")
          }
        >
          <Link
            to={"/" + n.link}
            onClick={() => {
              mark(n);
              done?.();
            }}
          >
            {n.text}
          </Link>
          {!read(n) && (
            <button className="btn2 shrink-0" onClick={() => mark(n)}>
              Mark read
            </button>
          )}
        </div>
      ))}
      {!full && (
        <Link
          className="block pt-2 text-blue-700 font-semibold"
          to="/notifications"
          onClick={done}
        >
          Open notifications page
        </Link>
      )}
    </section>
  );
}

function Dashboard({ db, profile = {}, role, user }) {
  const apps = mine(db.applications, role, user),
    comps = mine(db.complaints, role, user),
    fees = mine(db.fees, role, user);
  const beds = db.rooms.reduce((a, r) => a + Number(r.beds), 0),
    taken = count(db.students, "Allocated");
  const tasks = db.tasks.filter((t) => t.owner === user),
    jobs = db.complaints.filter((c) => c.worker === user);
  const me = db.students.find((s) => s.name === user);
  const hostelName =
    (profile.hostel_name && profile.hostel_name !== "-"
      ? profile.hostel_name
      : null) ||
    (profile.warden_name && profile.warden_name !== "-"
      ? profile.warden_name
      : null) ||
    HOSTEL;
  const due = sum(fees.filter((f) => f.status === "Due"));
  const view = {
    Student: [
      [
        ["My room", profile.room_no || me?.room || "—"],
        ["Hostel", hostelName],
        ["Applications", apps.length],
        ["Open complaints", comps.filter((c) => c.status !== "Closed").length],
        ["Fees due", rupees(due)],
      ],
      <>
        <Table
          title="Today’s mess menu"
          rows={db.menu.filter(
            (m) =>
              m.day ===
              new Date().toLocaleDateString("en-US", {
                timeZone: "Asia/Kolkata",
                weekday: "long",
              }),
          )}
          cols="day breakfast lunch snacks dinner"
        />
        <Table title="Notices" rows={db.notices} cols="title date details" />
        <Table
          title="Upcoming events"
          rows={db.events}
          cols="name date venue"
        />
      </>,
    ],
    Warden: [
      [
        ["Occupancy", `${taken}/${beds} beds`],
        ["Pending applications", count(apps, "Pending")],
        ["Open complaints", comps.filter((c) => c.status !== "Closed").length],
        ["Staff tasks pending", count(db.tasks, "Pending")],
      ],
      <>
        <Table
          title="Staff tasks"
          rows={db.tasks}
          cols="task owner due status"
        />
        <Bars
          title="Complaints by status"
          data={["Open", "Assigned", "In progress", "Resolved", "Closed"].map(
            (s) => [s, count(comps, s)],
          )}
        />
      </>,
    ],
    "Hostel Worker": [
      [
        ["Assigned to me", jobs.length],
        ["High priority", jobs.filter((j) => j.priority === "High").length],
        [
          "Resolved or closed",
          jobs.filter((j) => /Resolved|Closed/.test(j.status)).length,
        ],
      ],
      <Table
        title="My tasks"
        rows={jobs}
        cols="title category priority status"
      />,
    ],
    "Mess Staff": [
      [
        ["Attending", count(db.attendance, "Attending")],
        ["Opted out", count(db.attendance, "Opted out")],
        ["Feedback", db.feedback.length],
        ["My pending tasks", count(tasks, "Pending")],
      ],
      <>
        <Table title="Mess tasks" rows={tasks} cols="task due status" />
        <Table
          title="Weekly menu"
          rows={db.menu}
          cols="day breakfast lunch snacks dinner"
        />
      </>,
    ],
    "Security Guard": [
      [
        ["Visitor records", db.visitors.length],
        [
          "Currently inside",
          db.visitors.filter((v) => v.out === "Inside").length,
        ],
        ["Approved leaves", count(db.applications, "Approved")],
      ],
      <>
        <Table
          title="Gate entries"
          rows={db.visitors}
          cols="name student purpose in out"
        />
        <Table
          title="Approved leaves"
          rows={db.applications.filter((a) => a.status === "Approved")}
          cols="student type from to"
        />
      </>,
    ],
    "Event Coordinator": [
      [
        ["Events", db.events.length],
        [
          "Registrations",
          db.events.reduce((a, e) => a + Number(e.registered), 0),
        ],
        ["Volunteers", db.events.reduce((a, e) => a + Number(e.volunteers), 0)],
      ],
      <Table
        title="Competition schedule"
        rows={db.events}
        cols="name date venue registered volunteers"
      />,
    ],
    Administrator: [
      [
        ["Students", db.students.length],
        ["Employees", 5],
        ["Occupancy", Math.round((taken / beds) * 100) + "%"],
        [
          "Fees collected",
          rupees(sum(db.fees.filter((f) => f.status === "Paid"))),
        ],
      ],
      <>
        <Bars
          title="Fees (₹)"
          data={[
            ["Collected", sum(db.fees.filter((f) => f.status === "Paid"))],
            ["Pending", sum(db.fees.filter((f) => f.status === "Due"))],
          ]}
        />
        <Table
          title="Complaints"
          rows={db.complaints}
          cols="student title priority status"
        />
        <Table
          title="Employees"
          rows={db.contacts.filter((c) =>
            /Warden|Worker|Mess|Security/.test(c.role),
          )}
          cols="name role phone"
        />
      </>,
    ],
  }[role];
  return (
    <>
      <Stats items={view[0]} />
      <div className="dash">{view[1]}</div>
    </>
  );
}

function Applications({ db, role, user, insert, update, notify }) {
  const decide = (r, status) => {
    update("applications", r.id, { status });
    notify(
      "Student",
      `${r.student}: ${r.type} ${status.toLowerCase()}`,
      "applications",
      r.student,
    );
  };
  const rows =
    role === "Security Guard"
      ? db.applications.filter((a) => a.status === "Approved")
      : mine(db.applications, role, user);
  return (
    <Table
      title={
        role === "Security Guard" ? "Approved leave" : "History and status"
      }
      rows={rows}
      cols="student type from to reason status"
      actions={
        staff(role)
          ? (r) =>
              r.status === "Pending"
                ? [
                    ["Approve", () => decide(r, "Approved")],
                    ["Reject", () => decide(r, "Rejected")],
                  ]
                : []
          : undefined
      }
      add={
        role === "Student" && (
          <AddButton
            label="New application"
            fields={[
              [
                "type",
                "Type",
                "select",
                ["Home leave", "Room change", "General"],
              ],
              ["from", "From", "date"],
              ["to", "To", "date"],
              ["reason", "Reason"],
            ]}
            onSave={(v) => {
              insert("applications", {
                ...v,
                student: user,
                status: "Pending",
              });
              notify(
                "Warden",
                `New ${v.type} application from ${user}`,
                "applications",
              );
            }}
          />
        )
      }
    />
  );
}

function Hostel({ db, role, user, insert, update }) {
  const [query, setQuery] = useState("");
  const [blockFilter, setBlockFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [openRooms, setOpenRooms] = useState(() =>
    Object.fromEntries(db.rooms.map((r) => [r.room, true])),
  );
  const [pickRoom, setPickRoom] = useState({});
  const [editStudent, setEditStudent] = useState(null);
  const [customRoom, setCustomRoom] = useState("");
  const [hostelToast, setHostelToast] = useState("");

  const used = (room) => db.students.filter((s) => s.room === room).length;
  const freeRooms = db.rooms
    .filter((r) => used(r.room) < Number(r.beds))
    .map((r) => r.room);
  const allRoomNames = [
    ...new Set([
      ...db.rooms.map((r) => r.room),
      ...db.students.map((s) => s.room).filter((rm) => rm && rm !== "-"),
    ]),
  ];
  const gate = role === "Security Guard";
  const rooms = db.rooms.map((r) => ({
    ...r,
    occupied: used(r.room),
    occupants: db.students.filter((s) => s.room === r.room),
  }));
  const knownRoomSet = new Set(db.rooms.map((r) => r.room));
  const extraRoomNames = [
    ...new Set(
      db.students
        .map((s) => s.room)
        .filter((rm) => rm && rm !== "-" && !knownRoomSet.has(rm)),
    ),
  ];
  const extraRooms = extraRoomNames.map((rm, idx) => ({
    id: `ext-${idx}-${rm}`,
    room: rm,
    block: rm[0]?.toUpperCase() || "-",
    floor: "-",
    beds: String(Math.max(used(rm), 1)),
    item: "Assigned from database",
    condition: "Good",
    occupied: used(rm),
    occupants: db.students.filter((s) => s.room === rm),
  }));
  const displayRooms = [...rooms, ...extraRooms];

  const openEditRoom = (s) => {
    setEditStudent({ ...s, newRoom: s.room && s.room !== "-" ? s.room : "" });
    setCustomRoom("");
  };

  const saveStudentRoom = (e) => {
    e.preventDefault();
    if (!editStudent) return;
    const chosen = (customRoom.trim() || editStudent.newRoom || "").trim();
    const finalRoom = chosen || "-";
    update("students", editStudent.id, {
      room: finalRoom,
      status: finalRoom === "-" ? "Unallocated" : "Allocated",
    });
    setHostelToast(
      finalRoom === "-"
        ? `${editStudent.name} removed from room (Unallocated).`
        : `${editStudent.name} assigned to ${finalRoom} Room.`,
    );
    setTimeout(() => setHostelToast(""), 4000);
    setEditStudent(null);
    setCustomRoom("");
  };
  const unallocated = db.students.filter(
    (s) => s.status === "Unallocated" || s.room === "-",
  );
  const my = db.students.find((s) => s.name === user)?.room;
  const blocks = [...new Set(db.rooms.map((r) => r.block))].sort();

  const toggleRoom = (roomName) =>
    setOpenRooms((prev) => ({
      ...prev,
      [roomName]: !(prev[roomName] ?? true),
    }));
  const setAll = (val) =>
    setOpenRooms(Object.fromEntries(rooms.map((r) => [r.room, val])));

  const q = query.trim().toLowerCase();
  const visibleRooms = displayRooms.filter((r) => {
    if (blockFilter && r.block !== blockFilter) return false;
    const cap = Number(r.beds);
    if (statusFilter === "full" && r.occupied < cap) return false;
    if (statusFilter === "vacant" && (r.occupied >= cap || r.occupied === 0))
      return false;
    if (statusFilter === "empty" && r.occupied > 0) return false;
    if (!q) return true;
    const matchRoom =
      r.room.toLowerCase().includes(q) ||
      `block ${r.block}`.toLowerCase().includes(q) ||
      r.condition.toLowerCase().includes(q);
    const matchStudent = r.occupants.some((s) =>
      [s.name, s.roll, s.mobile, s.branch]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
    return matchRoom || matchStudent;
  });

  const totalBeds = displayRooms.reduce((a, r) => a + Number(r.beds), 0);
  const totalOccupied = displayRooms.reduce((a, r) => a + r.occupied, 0);

  return (
    <>
      {hostelToast && (
        <div className="card !py-3 !px-4 font-semibold text-green-800 bg-green-100 fade-pop">
          {hostelToast}
        </div>
      )}
      {staff(role) && (
        <>
          <Stats
            items={[
              ["Total rooms", displayRooms.length],
              ["Beds occupied", `${totalOccupied}/${totalBeds}`],
              ["Available beds", Math.max(0, totalBeds - totalOccupied)],
              ["Unallocated students", unallocated.length],
            ]}
          />

          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg">Bed map by block and floor</h2>
                <p className="text-xs">
                  Click any room card below to expand or collapse its residents.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {db.students.length > 0 && (
                  <button
                    className="btn"
                    onClick={() => openEditRoom(unallocated[0] || db.students[0])}
                  >
                    Assign / Change Room
                  </button>
                )}
                <button className="btn2" onClick={() => setAll(true)}>
                  Expand all
                </button>
                <button className="btn2" onClick={() => setAll(false)}>
                  Collapse all
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {displayRooms.map((r, idx) => {
                const cap = Number(r.beds);
                const full = r.occupied >= cap;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setOpenRooms((p) => ({ ...p, [r.room]: true }));
                      document
                        .getElementById("room-" + r.room)
                        ?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    style={{ animationDelay: `${idx * 35}ms` }}
                    className={`room-chip text-left border-2 rounded-t-2xl rounded-b-lg p-3 transition-all ${
                      full ? "room-chip-full" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <b>{r.room}</b>
                      <span className="text-[11px] opacity-75">
                        {r.occupied}/{cap}
                      </span>
                    </div>
                    <div className="text-xs opacity-80">
                      Block {r.block}, floor {r.floor}
                    </div>
                    <div className="flex gap-1 mt-1.5">
                      {Array.from({ length: cap }, (_, i) => (
                        <span
                          key={i}
                          title={i < r.occupied ? "Occupied" : "Free"}
                          className={
                            "w-5 h-7 rounded border border-blue-700 transition-transform " +
                            (i < r.occupied ? "bg-blue-700" : "")
                          }
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg">Students grouped by room</h2>
                <p className="text-xs">
                  Showing {visibleRooms.length} of {rooms.length} rooms with
                  name, phone number, roll no, and branch.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-2.5 top-3 opacity-60" />
                  <input
                    className="inp !pl-8 !w-56"
                    placeholder="Search room, name, roll, branch…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  className="inp !w-36"
                  aria-label="Filter by block"
                  value={blockFilter}
                  onChange={(e) => setBlockFilter(e.target.value)}
                >
                  <option value="">All blocks</option>
                  {blocks.map((b) => (
                    <option key={b} value={b}>
                      Block {b}
                    </option>
                  ))}
                </select>
                <select
                  className="inp !w-40"
                  aria-label="Filter by occupancy"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="full">Full rooms</option>
                  <option value="vacant">Partially filled</option>
                  <option value="empty">Empty rooms</option>
                </select>
              </div>
            </div>

            <div className="space-y-3">
              {visibleRooms.map((r, idx) => {
                const cap = Number(r.beds);
                const isOpen = openRooms[r.room] ?? true;
                const freeCount = Math.max(0, cap - r.occupied);
                return (
                  <div
                    key={r.id}
                    id={"room-" + r.room}
                    style={{ animationDelay: `${idx * 40}ms` }}
                    className="room-accordion card-inner"
                  >
                    <button
                      type="button"
                      className="room-accordion-head w-full flex flex-wrap items-center justify-between gap-3 p-4 text-left"
                      onClick={() => toggleRoom(r.room)}
                      aria-expanded={isOpen}
                    >
                      <div className="flex items-center gap-3">
                        <div className="room-badge">
                          <BedDouble size={18} />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold">
                              {r.room} Room
                            </h3>
                            <span className="pill-soft">
                              Block {r.block} · Floor {r.floor}
                            </span>
                            <span
                              className={
                                "rounded-full px-2.5 py-0.5 text-xs font-semibold " +
                                (freeCount === 0
                                  ? "bg-red-100 text-red-800"
                                  : r.occupied === 0
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-green-100 text-green-800")
                              }
                            >
                              {freeCount === 0
                                ? `Full (${r.occupied}/${cap})`
                                : `${r.occupied}/${cap} occupied · ${freeCount} free`}
                            </span>
                          </div>
                          <p className="text-xs mt-0.5">
                            {r.item} · Condition: {r.condition}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        size={18}
                        className={`transition-transform duration-300 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    <div
                      className={`accordion-body ${isOpen ? "is-open" : ""}`}
                    >
                      <div className="overflow-hidden">
                        <div className="px-4 pb-4 pt-1 border-t border-slate-100">
                          {r.occupants.length ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left whitespace-nowrap">
                                <thead>
                                  <tr className="border-b border-slate-200">
                                    <th className="p-2">Student Name</th>
                                    <th className="p-2">Roll No</th>
                                    <th className="p-2">Branch</th>
                                    <th className="p-2">Phone Number</th>
                                    <th className="p-2">Presence</th>
                                    <th className="p-2">Actions</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {r.occupants.map((s) => (
                                    <tr
                                      key={s.id}
                                      className="border-b border-slate-100"
                                    >
                                      <td className="p-2 font-semibold">
                                        {s.name}
                                      </td>
                                      <td className="p-2 font-mono text-xs">
                                        {s.roll}
                                      </td>
                                      <td className="p-2">
                                        <span className="pill-branch">
                                          {s.branch || "CSE"}
                                        </span>
                                      </td>
                                      <td className="p-2">
                                        <span className="inline-flex items-center gap-1.5">
                                          <Phone size={13} className="opacity-65" />
                                          {s.mobile}
                                        </span>
                                      </td>
                                      <td className="p-2">
                                        <span
                                          className={
                                            "rounded-full px-2 py-0.5 text-xs font-semibold " +
                                            (s.presence === "IN"
                                              ? "bg-green-100 text-green-800"
                                              : "bg-amber-100 text-amber-800")
                                          }
                                        >
                                          {s.presence || "IN"}
                                        </span>
                                      </td>
                                      <td className="p-2 space-x-1.5">
                                        {s.status !== "Inactive" && (
                                          <>
                                            <button
                                              className="btn2"
                                              onClick={() => openEditRoom(s)}
                                            >
                                              Edit
                                            </button>
                                            <button
                                              className="btn2"
                                              onClick={() =>
                                                update("students", s.id, {
                                                  room: "-",
                                                  status: "Unallocated",
                                                })
                                              }
                                            >
                                              Vacate
                                            </button>
                                          </>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="py-3 text-sm text-slate-500">
                              No students currently assigned to {r.room}. All{" "}
                              {cap} beds are available.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {!visibleRooms.length && (
                <p className="p-4 text-center text-slate-500">
                  No rooms match your search or filter.
                </p>
              )}
            </div>
          </section>

          {unallocated.length > 0 && (
            <section className="card space-y-3">
              <div className="flex items-center gap-2">
                <Users size={18} />
                <h2 className="text-lg">
                  Unallocated Students ({unallocated.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="p-2">Student Name</th>
                      <th className="p-2">Roll No</th>
                      <th className="p-2">Branch</th>
                      <th className="p-2">Phone Number</th>
                      <th className="p-2">Assign Room</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unallocated.map((s) => (
                      <tr key={s.id} className="border-b border-slate-100">
                        <td className="p-2 font-semibold">{s.name}</td>
                        <td className="p-2 font-mono text-xs">{s.roll}</td>
                        <td className="p-2">
                          <span className="pill-branch">
                            {s.branch || "CSE"}
                          </span>
                        </td>
                        <td className="p-2">{s.mobile}</td>
                        <td className="p-2">
                          {freeRooms.length ? (
                            <div className="flex items-center gap-2">
                              <select
                                className="inp !w-36 !py-1.5"
                                value={pickRoom[s.id] || ""}
                                onChange={(e) =>
                                  setPickRoom({
                                    ...pickRoom,
                                    [s.id]: e.target.value,
                                  })
                                }
                              >
                                <option value="">Select room…</option>
                                {freeRooms.map((rm) => (
                                  <option key={rm} value={rm}>
                                    {rm}
                                  </option>
                                ))}
                              </select>
                              <button
                                className="btn !py-1.5"
                                disabled={!pickRoom[s.id]}
                                onClick={() => {
                                  if (!pickRoom[s.id]) return;
                                  update("students", s.id, {
                                    room: pickRoom[s.id],
                                    status: "Allocated",
                                  });
                                  setPickRoom({ ...pickRoom, [s.id]: "" });
                                }}
                              >
                                Allocate
                              </button>
                              <button
                                className="btn2 !py-1.5"
                                onClick={() => openEditRoom(s)}
                              >
                                Edit
                              </button>
                            </div>
                          ) : (
                            <button
                              className="btn2 !py-1.5"
                              onClick={() => openEditRoom(s)}
                            >
                              Edit / Assign Room
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
      {editStudent && (
        <Modal
          title={`Assign / Change Room — ${editStudent.name}`}
          close={() => setEditStudent(null)}
        >
          <form className="space-y-3" onSubmit={saveStudentRoom}>
            <div className="rounded-xl p-3 bg-slate-50 border border-slate-200 text-xs text-slate-800 space-y-1">
              <div>
                <b>Student:</b> {editStudent.name} ({editStudent.roll})
              </div>
              <div>
                <b>Current room:</b>{" "}
                {editStudent.room && editStudent.room !== "-"
                  ? editStudent.room
                  : "Unallocated"}
              </div>
              <div>
                <b>Phone:</b> {editStudent.mobile || "—"}
              </div>
            </div>
            <label className="block font-semibold">
              Choose student
              <select
                className="inp"
                value={editStudent.id}
                onChange={(e) => {
                  const found = db.students.find(
                    (st) => String(st.id) === e.target.value,
                  );
                  if (found) openEditRoom(found);
                }}
              >
                {db.students
                  .filter((st) => st.status !== "Inactive")
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.roll}) — Current: {st.room || "-"}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block font-semibold">
              Select room
              <select
                className="inp"
                value={editStudent.newRoom}
                onChange={(e) =>
                  setEditStudent({ ...editStudent, newRoom: e.target.value })
                }
              >
                <option value="">Unallocated (-)</option>
                {allRoomNames.map((rm) => {
                  const meta = db.rooms.find((x) => x.room === rm);
                  const occ = used(rm);
                  const cap = meta ? Number(meta.beds) : occ;
                  return (
                    <option key={rm} value={rm}>
                      {rm} {meta ? `— ${occ}/${cap} occupied${occ >= cap ? " (Full)" : ""}` : `— ${occ} occupied`}
                    </option>
                  );
                })}
              </select>
            </label>
            <label className="block font-semibold">
              Or type a room number
              <input
                className="inp"
                placeholder="e.g. F30, F29, A-101"
                value={customRoom}
                onChange={(e) => setCustomRoom(e.target.value)}
              />
            </label>
            <div className="flex gap-2 pt-1">
              <button className="btn flex-1 !py-2.5">Save room</button>
              <button
                type="button"
                className="btn2"
                onClick={() => setEditStudent(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
      {(staff(role) || role === "Student") && (
        <Table
          title={role === "Student" ? "My room" : "Room inventory"}
          rows={role === "Student" ? rooms.filter((r) => r.room === my) : rooms}
          cols="room block floor beds occupied item condition"
        />
      )}
      {gate && (
        <Table
          title="Digital gate register and visitors"
          rows={db.visitors}
          cols="name student purpose in out"
          actions={(v) =>
            v.out === "Inside"
              ? [
                  [
                    "Record exit",
                    () =>
                      update("visitors", v.id, {
                        out: new Date().toTimeString().slice(0, 5),
                      }),
                  ],
                ]
              : []
          }
          add={
            <AddButton
              label="Register visitor"
              fields={[
                ["name", "Visitor name"],
                ["student", "Visiting student"],
                ["purpose", "Purpose"],
                ["in", "Entry time", "time"],
              ]}
              onSave={(v) => insert("visitors", { ...v, out: "Inside" })}
            />
          }
        />
      )}
    </>
  );
}

const meals = ["Breakfast", "Lunch", "Snacks", "Dinner"];
// Add the snacks time here once confirmed
const TIMES = {
  Breakfast: "7:30–9:00 am",
  Lunch: "12:30–2:00 pm",
  Snacks: "Timing to be added",
  Dinner: "7:30–9:00 pm",
};
function Mess({ today, db, role, user, insert, update }) {
  const student = role === "Student";
  const canEdit = role === "Mess Staff" || staff(role);
  const [edit, setEdit] = useState(null);
  const [menuToast, setMenuToast] = useState("");
  const day = new Date(today + "T12:00").toLocaleDateString("en-US", {
    weekday: "long",
  });
  const now = db.menu.find((m) => m.day === day);
  return (
    <>
      {menuToast && (
        <div className="card !py-3 !px-4 font-semibold text-green-800 bg-green-100 fade-pop">
          {menuToast}
        </div>
      )}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {meals.map((m) => (
          <article key={m} className="card">
            <h2 className="text-lg">{m}</h2>
            <p className="text-sm mb-2">{TIMES[m]}</p>
            <div>{now[m.toLowerCase()]}</div>
          </article>
        ))}
      </div>
      <Table
        title="Weekly menu"
        rows={db.menu}
        cols="day breakfast lunch snacks dinner"
        actions={
          canEdit
            ? (m) => [["Edit", () => setEdit({ ...m })]]
            : undefined
        }
      />
      {edit && (
        <Modal title={"Edit Mess Menu — " + edit.day} close={() => setEdit(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              update("menu", edit.id, {
                breakfast: edit.breakfast.trim(),
                lunch: edit.lunch.trim(),
                snacks: edit.snacks.trim(),
                dinner: edit.dinner.trim(),
              });
              setMenuToast(`Updated ${edit.day} mess menu.`);
              setTimeout(() => setMenuToast(""), 4000);
              setEdit(null);
            }}
          >
            {meals.map((m) => (
              <label key={m} className="block font-semibold">
                {m}
                <textarea
                  required
                  rows={2}
                  className="inp"
                  placeholder={`Enter ${m.toLowerCase()} items…`}
                  value={edit[m.toLowerCase()] || ""}
                  onChange={(e) =>
                    setEdit({ ...edit, [m.toLowerCase()]: e.target.value })
                  }
                />
              </label>
            ))}
            <div className="flex gap-2 pt-1">
              <button className="btn flex-1 !py-2.5">Save menu</button>
              <button
                type="button"
                className="btn2"
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
      {role === "Mess Staff" && (
        <Table
          title="My mess tasks"
          rows={db.tasks.filter((t) => t.owner === user)}
          cols="task due status"
          actions={(t) =>
            t.status === "Pending"
              ? [["Mark done", () => update("tasks", t.id, { status: "Done" })]]
              : []
          }
        />
      )}
      {role === "Mess Staff" && <Table
        title="Meal attendance and opt-out"
        rows={db.attendance}
        cols="student meal date status"
      />}
      <Table
        title="Ratings and feedback"
        rows={mine(db.feedback, role, user)}
        cols="student meal rating comment"
        add={
          student && (
            <AddButton
              label="Rate a meal"
              fields={[
                ["meal", "Meal", "select", meals],
                ["rating", "Rating (1–5)", "select", ["1", "2", "3", "4", "5"]],
                ["comment", "Comment"],
              ]}
              onSave={(v) => insert("feedback", { ...v, student: user })}
            />
          )
        }
      />
      <Table
        title="Mess complaints"
        rows={mine(db.complaints, role, user).filter(
          (c) => c.category === "Mess",
        )}
        cols="student title status"
        add={
          student && (
            <AddButton
              label="Report mess issue"
              fields={[["title", "What happened?"]]}
              onSave={(v) =>
                insert("complaints", {
                  ...v,
                  student: user,
                  category: "Mess",
                  priority: "Medium",
                  worker: "-",
                  status: "Open",
                  photo: "-",
                })
              }
            />
          )
        }
      />
      {!student && (
        <Bars
          title="Monthly expenditure (₹)"
          data={[
            ["Groceries", 182000],
            ["Dairy", 64000],
            ["Vegetables", 71000],
            ["Fuel", 29000],
          ]}
        />
      )}
    </>
  );
}

function ReceiptModal({ receipt, studentInfo, close }) {
  const meta = buildReceiptMeta(receipt, studentInfo);
  const amountNum = Number(receipt.amount) || 0;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm grid place-items-center p-4 modal-backdrop"
      onClick={close}
    >
      <div
        role="dialog"
        aria-label="Fee Payment Receipt"
        className="gpay-receipt modal-pop w-full max-w-md max-h-[92vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gpay-stripe" />
        <div className="p-6 text-slate-900">
          <div className="flex items-center justify-between mb-4">
            <span className="font-bold text-sm text-slate-700">
              Hostel Connect Pay
            </span>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
              Fee Receipt
            </span>
          </div>

          <div className="flex flex-col items-center text-center mb-5">
            <div className="gpay-check-ring mb-3">
              <div className="gpay-check-circle">
                <CheckCircle2 size={32} strokeWidth={2.5} color="#fff" />
              </div>
            </div>
            <p className="text-sm !text-slate-600">
              Paid to {HOSTEL} ({COLLEGE})
            </p>
            <div className="text-4xl font-bold tracking-tight text-slate-900 my-1.5">
              ₹
              {amountNum.toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <p className="text-sm !text-slate-600 mb-2.5">{receipt.head}</p>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              Recorded · Pending Verification
            </span>
            <span className="text-xs text-slate-500 mt-1.5">{meta.paidOn}</span>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs mb-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-bold text-slate-800 text-sm">
                Transaction details
              </span>
              <span className="font-mono text-blue-700 font-semibold">
                {meta.receiptNo}
              </span>
            </div>
            {[
              ["UPI transaction ID", meta.txId],
              ["UTR / Reference no.", meta.utr],
              ["To: " + HOSTEL, meta.upiTo],
              ["From: " + receipt.student, meta.upiFrom],
              ["Debited bank", meta.bank],
              ["Payment method", meta.method],
              [
                "Student info",
                `${meta.roll} · ${meta.branch} · Room ${meta.room}`,
              ],
              ["Phone", meta.mobile],
              ["Due date", receipt.due || "—"],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex items-start justify-between gap-3 border-b border-slate-100 last:border-0 pb-1.5 last:pb-0"
              >
                <span className="text-slate-500 shrink-0">{k}</span>
                <span className="font-semibold text-slate-800 text-right break-all">
                  {v}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 rounded-xl py-2 px-3 mb-3">
            <ShieldCheck size={14} />
            UPI · BHIM · Hostel Connect Portal
          </div>

          <div className="text-center text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-2.5 mb-4">
            Portal payment record — subject to verification by the hostel accounts office.
          </div>

          <div className="flex gap-2">
            <button
              className="btn flex-1 !py-2.5"
              onClick={() => downloadGPayReceiptPDF(receipt, studentInfo)}
            >
              <Download size={16} />
              Download PDF
            </button>
            <button className="btn2 !text-slate-700 !bg-slate-100" onClick={close}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Fees({ db, role, user, today, update, notify, refresh }) {
  const isStaff = staff(role);
  const [tab, setTab] = useState(isStaff ? "students" : "dues");
  const [pay, setPay] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [newFeeOpen, setNewFeeOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState("");
  const [historyStudentFilter, setHistoryStudentFilter] = useState("");
  const [historyHeadFilter, setHistoryHeadFilter] = useState("");
  const emptyFeeForm = {
    head: "",
    amount: "",
    due: today,
    scope: "all",
    target: "",
    note: "",
    paymentMode: "bank",
    accountNo: "",
    ifsc: "",
    qrData: "",
    qrName: "",
  };
  const [feeForm, setFeeForm] = useState(emptyFeeForm);
  const [feeErr, setFeeErr] = useState("");

  const rows = mine(db.fees, role, user);
  const paid = rows.filter((r) => r.status === "Paid");
  const due = rows.filter((r) => r.status === "Due");

  const getStudent = (name) => db.students.find((s) => s.name === name) || {};

  const studentRows = db.students.map((s) => {
    const sf = db.fees.filter((f) => f.student === s.name);
    const sPaid = sf.filter((f) => f.status === "Paid");
    const sDue = sf.filter((f) => f.status === "Due");
    const currentHostel = sf.filter(
      (f) => f.head.toLowerCase() === "hostel fee",
    );
    const currentMess = sf.filter((f) => f.head.toLowerCase() === "mess fee");
    const otherDue = sDue.filter(
      (f) =>
        f.head.toLowerCase() !== "hostel fee" &&
        f.head.toLowerCase() !== "mess fee",
    );
    const hostelStatus = currentHostel.some((f) => f.status === "Due")
      ? "Due"
      : currentHostel.length
        ? "Paid"
        : "—";
    const messStatus = currentMess.some((f) => f.status === "Due")
      ? "Due"
      : currentMess.length
        ? "Paid"
        : "—";
    const overallStatus =
      sDue.length === 0
        ? "Paid"
        : sPaid.some((f) => !/Sem 1|Oct–Nov|previous/i.test(f.head))
          ? "Partial"
          : "Due";
    return {
      ...s,
      totalPaid: sum(sPaid),
      totalDue: sum(sDue),
      paidCount: sPaid.length,
      dueCount: sDue.length,
      hostelStatus,
      messStatus,
      otherDueAmount: sum(otherDue),
      overallStatus,
    };
  });

  const filteredStudents = studentRows.filter((s) => {
    if (studentStatusFilter && s.overallStatus !== studentStatusFilter)
      return false;
    if (!studentQuery.trim()) return true;
    const ql = studentQuery.toLowerCase();
    return [s.name, s.roll, s.branch, s.room, s.mobile]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(ql));
  });

  const feeHeads = [...new Set(paid.map((f) => f.head))];
  const filteredHistory = paid.filter((f) => {
    if (historyStudentFilter && f.student !== historyStudentFilter) return false;
    if (historyHeadFilter && f.head !== historyHeadFilter) return false;
    return true;
  });

  const markPaid = (feeRow, methodLabel = "UPI · GPay") => {
    const meta = buildReceiptMeta(feeRow, getStudent(feeRow.student));
    const nowStr =
      new Date().toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }) + " IST";
    update("fees", feeRow.id, {
      status: "Paid",
      paidOn: nowStr,
      method: methodLabel,
      txId: meta.txId,
      utr: meta.utr,
      bank: meta.bank,
      receiptNo: meta.receiptNo,
    });
    setToast(`Payment recorded for ${feeRow.student} (${feeRow.head}).`);
    setTimeout(() => setToast(""), 4500);
    setPay(null);
    setReceipt({
      ...feeRow,
      status: "Paid",
      paidOn: nowStr,
      method: methodLabel,
      txId: meta.txId,
      utr: meta.utr,
      bank: meta.bank,
      receiptNo: meta.receiptNo,
    });
  };

  const handleQrUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeeErr("Please upload a valid image file (PNG, JPG, WEBP).");
      return;
    }
    if (file.size > 1_800_000) {
      setFeeErr("QR image must be smaller than 1.8 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFeeErr("");
      setFeeForm((prev) => ({
        ...prev,
        qrData: String(reader.result || ""),
        qrName: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const submitNewFee = async (overrideScope) => {
    setFeeErr("");
    if (!feeForm.head.trim() || !feeForm.amount || !feeForm.due) {
      setFeeErr("Fill in fee name, amount, and due date.");
      return;
    }
    if (Number(feeForm.amount) <= 0) {
      setFeeErr("Amount must be positive.");
      return;
    }
    const nextScope = overrideScope || feeForm.scope;
    if (nextScope === "student") {
      if (feeForm.scope !== "student" || !feeForm.target) {
        setFeeForm((prev) => ({
          ...prev,
          scope: "student",
          target: prev.scope === "student" ? prev.target : "",
        }));
        setFeeErr("Select a student above, then click Assign to student.");
        return;
      }
    }
    if (
      feeForm.paymentMode === "bank" &&
      (!feeForm.accountNo.trim() || !feeForm.ifsc.trim())
    ) {
      setFeeErr("Enter both Account Number and IFSC code.");
      return;
    }
    if (feeForm.paymentMode === "upi" && !feeForm.qrData) {
      setFeeErr("Please upload a UPI QR code image.");
      return;
    }
    try {
      const payload = {
        ...feeForm,
        scope: nextScope,
        target: nextScope === "all" ? "" : feeForm.target,
      };
      const res = await api("create_fee", payload);
      setNewFeeOpen(false);
      setFeeForm(emptyFeeForm);
      setFeeErr("");
      setToast(
        `Created "${res.head}" and assigned to ${res.created} student(s).`,
      );
      setTimeout(() => setToast(""), 5000);
      refresh();
      setTab("dues");
    } catch (err) {
      setFeeErr(err.message);
    }
  };

  const blocks = [...new Set(db.rooms.map((r) => r.block))].sort();
  const fullyPaidCount = studentRows.filter((s) => s.totalDue === 0).length;
  const withDuesCount = studentRows.filter((s) => s.totalDue > 0).length;

  const badgeClass = (st) =>
    st === "Paid"
      ? "bg-green-100 text-green-800"
      : st === "Due"
        ? "bg-red-100 text-red-800"
        : st === "Partial"
          ? "bg-amber-100 text-amber-800"
          : "bg-slate-100 text-slate-600";

  return (
    <>
      {isStaff && (
        <div className="flex justify-end">
          <button className="btn !py-3" onClick={() => setNewFeeOpen(true)}>
            <Plus size={18} />
            Create new fee
          </button>
        </div>
      )}

      {toast && (
        <div className="card !py-3 !px-4 font-semibold text-green-800 bg-green-100 fade-pop">
          {toast}
        </div>
      )}

      <Stats
        items={
          isStaff
            ? [
                ["Total collected", rupees(sum(paid))],
                ["Total pending", rupees(sum(due))],
                ["Students fully paid", fullyPaidCount],
                ["Students with dues", withDuesCount],
              ]
            : [
                ["Paid", rupees(sum(paid))],
                ["Pending", rupees(sum(due))],
                ["Receipts available", paid.length],
                ["Due items", due.length],
              ]
        }
      />

      <div className="flex flex-wrap gap-2">
        {isStaff && (
          <button
            className={`tab-pill ${tab === "students" ? "is-active" : ""}`}
            onClick={() => setTab("students")}
          >
            <Users size={15} />
            Student Fee Status ({studentRows.length})
          </button>
        )}
        <button
          className={`tab-pill ${tab === "dues" ? "is-active" : ""}`}
          onClick={() => setTab("dues")}
        >
          <Receipt size={15} />
          Hostel & Mess Dues ({due.length})
        </button>
        <button
          className={`tab-pill ${tab === "history" ? "is-active" : ""}`}
          onClick={() => setTab("history")}
        >
          <History size={15} />
          Previous Payment Records ({paid.length})
        </button>
      </div>

      {isStaff && tab === "students" && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg">Every student — paid & due overview</h2>
              <p className="text-xs">
                Hostel fee, mess fee, extra dues, and previous payment records
                for each resident.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                className="inp !w-52"
                placeholder="Search student, roll, room…"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
              />
              <select
                className="inp !w-36"
                value={studentStatusFilter}
                onChange={(e) => setStudentStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="Due">Due</option>
                <option value="Partial">Partial</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-300">
                  <th className="p-2">Student</th>
                  <th className="p-2">Roll</th>
                  <th className="p-2">Branch</th>
                  <th className="p-2">Room</th>
                  <th className="p-2">Hostel Fee</th>
                  <th className="p-2">Mess Fee</th>
                  <th className="p-2">Paid Total</th>
                  <th className="p-2">Due Total</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100">
                    <td className="p-2 font-semibold">{s.name}</td>
                    <td className="p-2 font-mono text-xs">{s.roll}</td>
                    <td className="p-2">
                      <span className="pill-branch">{s.branch || "CSE"}</span>
                    </td>
                    <td className="p-2">{s.room}</td>
                    <td className="p-2">
                      <span
                        className={
                          "rounded px-2 py-0.5 text-xs font-semibold " +
                          badgeClass(s.hostelStatus)
                        }
                      >
                        {s.hostelStatus}
                      </span>
                    </td>
                    <td className="p-2">
                      <span
                        className={
                          "rounded px-2 py-0.5 text-xs font-semibold " +
                          badgeClass(s.messStatus)
                        }
                      >
                        {s.messStatus}
                      </span>
                    </td>
                    <td className="p-2 font-semibold text-green-700">
                      {rupees(s.totalPaid)}
                    </td>
                    <td className="p-2 font-semibold text-red-700">
                      {rupees(s.totalDue)}
                    </td>
                    <td className="p-2">
                      <span
                        className={
                          "rounded px-2 py-0.5 text-xs font-semibold " +
                          badgeClass(s.overallStatus)
                        }
                      >
                        {s.overallStatus}
                      </span>
                    </td>
                    <td className="p-2 space-x-1.5">
                      <button
                        className="btn2"
                        onClick={() => {
                          setHistoryStudentFilter(s.name);
                          setTab("history");
                        }}
                      >
                        <History size={13} />
                        History ({s.paidCount})
                      </button>
                      {s.totalDue > 0 && (
                        <button
                          className="btn2"
                          onClick={() => {
                            notify(
                              "Student",
                              `Reminder: You have ${rupees(s.totalDue)} in pending hostel/mess dues.`,
                              "fees",
                              s.name,
                            );
                            setToast(`Reminder sent to ${s.name}.`);
                            setTimeout(() => setToast(""), 3500);
                          }}
                        >
                          <Send size={13} />
                          Remind
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredStudents.length && (
              <p className="p-3 text-slate-500">No students match.</p>
            )}
          </div>
        </section>
      )}

      {tab === "dues" && (
        <Table
          title="Hostel and mess dues"
          rows={due.map((r) => ({
            ...r,
            roll: getStudent(r.student).roll || "—",
            room: getStudent(r.student).room || "—",
            amountDisplay: rupees(Number(r.amount)),
          }))}
          cols="student roll room head amount due status"
          actions={(r) =>
            role === "Student"
              ? [["Pay", () => setPay(r)]]
              : isStaff
                ? [
                    ["Mark Paid", () => markPaid(r, "UPI · Accounts Desk")],
                    [
                      "Send reminder",
                      () => {
                        notify(
                          "Student",
                          `${r.head} of ₹${r.amount} due on ${r.due}`,
                          "fees",
                          r.student,
                        );
                        setToast(`Reminder sent to ${r.student}.`);
                        setTimeout(() => setToast(""), 3500);
                      },
                    ],
                  ]
                : []
          }
        />
      )}

      {tab === "history" && (
        <section className="space-y-3">
          <div className="card !py-3 !px-4 flex flex-wrap items-center gap-3">
            <b className="text-sm">Filter history:</b>
            {isStaff && (
              <select
                className="inp !w-52"
                value={historyStudentFilter}
                onChange={(e) => setHistoryStudentFilter(e.target.value)}
              >
                <option value="">All students</option>
                {db.students.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} ({s.roll})
                  </option>
                ))}
              </select>
            )}
            <select
              className="inp !w-52"
              value={historyHeadFilter}
              onChange={(e) => setHistoryHeadFilter(e.target.value)}
            >
              <option value="">All fee types</option>
              {feeHeads.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
            {(historyStudentFilter || historyHeadFilter) && (
              <button
                className="btn2"
                onClick={() => {
                  setHistoryStudentFilter("");
                  setHistoryHeadFilter("");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
          <Table
            title={`Previous payment records (${filteredHistory.length})`}
            rows={filteredHistory.map((r) => {
              const meta = buildReceiptMeta(r, getStudent(r.student));
              return {
                ...r,
                receiptNo: meta.receiptNo,
                txId: meta.txId,
                paidOn: r.paidOn || r.due || "—",
                method: meta.method,
              };
            })}
            cols="receiptNo student head amount paidOn method status"
            actions={(r) => [
              ["View Receipt", () => setReceipt(r)],
              [
                "PDF",
                () => downloadGPayReceiptPDF(r, getStudent(r.student)),
              ],
            ]}
          />
        </section>
      )}

      {pay && (
        <Modal title="Fee payment" close={() => setPay(null)}>
          <div className="space-y-4">
            <div className="rounded-xl p-4 bg-slate-50 border border-slate-200 text-slate-800">
              <p className="text-xs !text-slate-500">Paying to {HOSTEL}</p>
              <div className="text-2xl font-bold mt-1">
                {rupees(Number(pay.amount))}
              </div>
              <p className="text-sm !text-slate-600">{pay.head}</p>
            </div>
            {(pay.accountNo || pay.ifsc) && (
              <div className="rounded-xl p-3.5 bg-blue-50/70 border border-blue-200 text-xs text-slate-800 space-y-1">
                <b className="text-blue-900 flex items-center gap-1.5">
                  <Building2 size={14} /> Bank Transfer Details
                </b>
                {pay.accountNo && (
                  <div>
                    Account No: <span className="font-mono font-bold">{pay.accountNo}</span>
                  </div>
                )}
                {pay.ifsc && (
                  <div>
                    IFSC Code: <span className="font-mono font-bold">{pay.ifsc}</span>
                  </div>
                )}
              </div>
            )}
            {pay.qrData && (
              <div className="rounded-xl p-3.5 bg-slate-50 border border-slate-200 text-center space-y-2">
                <b className="text-xs text-slate-700 flex items-center justify-center gap-1.5">
                  <QrCode size={14} /> Scan UPI QR to Pay
                </b>
                <img
                  src={pay.qrData}
                  alt="UPI QR code"
                  className="mx-auto max-h-48 rounded-lg border border-slate-200 bg-white p-1"
                />
              </div>
            )}
            <p className="text-xs">
              A downloadable PDF fee receipt will be generated right after confirmation.
            </p>
            <button
              className="btn w-full !py-3"
              onClick={() =>
                markPaid(
                  pay,
                  pay.paymentMode === "bank" ? "Bank Transfer" : "UPI · GPay",
                )
              }
            >
              Confirm payment
            </button>
          </div>
        </Modal>
      )}

      {receipt && (
        <ReceiptModal
          receipt={receipt}
          studentInfo={getStudent(receipt.student)}
          close={() => setReceipt(null)}
        />
      )}

      {newFeeOpen && (
        <Modal title="Create new fee option" close={() => setNewFeeOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
            <label className="block font-semibold">
              Fee name / head
              <input
                required
                className="inp"
                placeholder="e.g. Winter Maintenance Fee"
                value={feeForm.head}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, head: e.target.value })
                }
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block font-semibold">
                Amount (₹)
                <input
                  required
                  min="1"
                  step="any"
                  type="number"
                  className="inp"
                  placeholder="1500"
                  value={feeForm.amount}
                  onChange={(e) =>
                    setFeeForm({ ...feeForm, amount: e.target.value })
                  }
                />
              </label>
              <label className="block font-semibold">
                Due date
                <input
                  required
                  type="date"
                  className="inp"
                  value={feeForm.due}
                  onChange={(e) =>
                    setFeeForm({ ...feeForm, due: e.target.value })
                  }
                />
              </label>
            </div>
            <label className="block font-semibold">
              Assign to
              <select
                className="inp"
                value={feeForm.scope}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, scope: e.target.value, target: "" })
                }
              >
                <option value="all">All active students</option>
                <option value="block">Specific block</option>
                <option value="room">Specific room</option>
                <option value="student">Single student</option>
              </select>
            </label>

            {feeForm.scope === "block" && (
              <label className="block font-semibold">
                Select block
                <select
                  required
                  className="inp"
                  value={feeForm.target}
                  onChange={(e) =>
                    setFeeForm({ ...feeForm, target: e.target.value })
                  }
                >
                  <option value="">Choose block…</option>
                  {blocks.map((b) => (
                    <option key={b} value={b}>
                      Block {b}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {feeForm.scope === "room" && (
              <label className="block font-semibold">
                Select room
                <select
                  required
                  className="inp"
                  value={feeForm.target}
                  onChange={(e) =>
                    setFeeForm({ ...feeForm, target: e.target.value })
                  }
                >
                  <option value="">Choose room…</option>
                  {db.rooms.map((rm) => (
                    <option key={rm.id} value={rm.room}>
                      {rm.room} Room (Block {rm.block})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {feeForm.scope === "student" && (
              <label className="block font-semibold">
                Select student
                <select
                  required
                  className="inp"
                  value={feeForm.target}
                  onChange={(e) =>
                    setFeeForm({ ...feeForm, target: e.target.value })
                  }
                >
                  <option value="">Choose student…</option>
                  {db.students
                    .filter((s) => s.status !== "Inactive")
                    .map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.roll} · Room {s.room})
                      </option>
                    ))}
                </select>
              </label>
            )}

            <div className="space-y-2.5 pt-1">
              <div className="text-xs font-semibold uppercase tracking-wide opacity-75">
                Payment details (choose one)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFeeErr("");
                    setFeeForm({ ...feeForm, paymentMode: "bank" });
                  }}
                  className={`tab-pill justify-center !py-2 !text-xs ${
                    feeForm.paymentMode === "bank" ? "is-active" : ""
                  }`}
                >
                  <Building2 size={14} />
                  Account & IFSC
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFeeErr("");
                    setFeeForm({ ...feeForm, paymentMode: "upi" });
                  }}
                  className={`tab-pill justify-center !py-2 !text-xs ${
                    feeForm.paymentMode === "upi" ? "is-active" : ""
                  }`}
                >
                  <QrCode size={14} />
                  UPI QR Upload
                </button>
              </div>

              {feeForm.paymentMode === "bank" ? (
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3">
                  <label className="block font-semibold">
                    Account number
                    <input
                      required
                      className="inp font-mono"
                      placeholder="e.g. 12345678901234"
                      value={feeForm.accountNo}
                      onChange={(e) =>
                        setFeeForm({ ...feeForm, accountNo: e.target.value })
                      }
                    />
                  </label>
                  <label className="block font-semibold">
                    IFSC code
                    <input
                      required
                      className="inp font-mono uppercase"
                      placeholder="e.g. SBIN0001234"
                      value={feeForm.ifsc}
                      onChange={(e) =>
                        setFeeForm({
                          ...feeForm,
                          ifsc: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </label>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-3.5 text-center space-y-2.5">
                  {feeForm.qrData ? (
                    <>
                      <img
                        src={feeForm.qrData}
                        alt="Uploaded UPI QR preview"
                        className="mx-auto max-h-40 rounded-lg border border-slate-200 bg-white p-1"
                      />
                      <div className="text-xs opacity-80 truncate">
                        {feeForm.qrName}
                      </div>
                      <button
                        type="button"
                        className="btn2 !py-1.5 !text-xs"
                        onClick={() =>
                          setFeeForm({ ...feeForm, qrData: "", qrName: "" })
                        }
                      >
                        <Trash2 size={13} />
                        Remove QR
                      </button>
                    </>
                  ) : (
                    <label className="block cursor-pointer py-2 space-y-1.5">
                      <Upload className="mx-auto opacity-70" size={22} />
                      <div className="text-xs font-semibold">
                        Click to upload UPI QR code image
                      </div>
                      <div className="text-[11px] opacity-65">
                        PNG, JPG, or WEBP (max 1.8 MB)
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={handleQrUpload}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <label className="block font-semibold">
              Note (optional)
              <input
                className="inp"
                placeholder="Reason or description"
                value={feeForm.note}
                onChange={(e) =>
                  setFeeForm({ ...feeForm, note: e.target.value })
                }
              />
            </label>
            {feeErr && (
              <p role="alert" className="text-xs font-semibold text-red-700">
                {feeErr}
              </p>
            )}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="btn !py-2.5 !text-xs"
                  onClick={() => submitNewFee("student")}
                >
                  Assign to student
                </button>
                <button
                  type="button"
                  className="btn !py-2.5 !text-xs"
                  onClick={() => submitNewFee("all")}
                >
                  Assign to all
                </button>
              </div>
              <button
                type="button"
                className="btn2 w-full !py-2"
                onClick={() => {
                  setNewFeeOpen(false);
                  setFeeErr("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function Complaints({ db, role, user, insert, update, notify }) {
  const rows =
    role === "Hostel Worker"
      ? db.complaints.filter((c) => c.worker === user)
      : mine(db.complaints, role, user);
  const set = (c, v, to, text) => {
    update("complaints", c.id, v);
    notify(
      to,
      `${c.title}: ${text}`,
      "complaints",
      to === "Student" ? c.student : undefined,
    );
  };
  const actions = (c) => {
    if (staff(role)) {
      if (c.status === "Open")
        return [
          [
            "Assign",
            () =>
              set(
                c,
                {
                  worker:
                    c.worker && c.worker !== "-" ? c.worker : "Ramesh Kumar",
                  status: "Assigned",
                },
                "Hostel Worker",
                "assigned to you",
              ),
          ],
        ];
      if (c.status === "Assigned")
        return [
          [
            "In progress",
            () =>
              set(c, { status: "In progress" }, "Student", "work in progress"),
          ],
        ];
      if (c.status === "In progress")
        return [
          [
            "Resolved",
            () =>
              set(c, { status: "Resolved" }, "Student", "marked as resolved"),
          ],
        ];
      if (c.status === "Resolved")
        return [
          [
            "Close",
            () => set(c, { status: "Closed" }, "Student", "closed"),
          ],
          [
            "Reopen",
            () => set(c, { status: "Open", worker: "-" }, "Warden", "reopened"),
          ],
        ];
      if (c.status === "Closed")
        return [
          [
            "Reopen",
            () => set(c, { status: "Open", worker: "-" }, "Warden", "reopened"),
          ],
        ];
    }
    if (role === "Hostel Worker" && c.status === "Assigned")
      return [
        [
          "In progress",
          () => set(c, { status: "In progress" }, "Student", "work started"),
        ],
      ];
    if (role === "Hostel Worker" && c.status === "In progress")
      return [
        [
          "Resolved",
          () =>
            set(c, { status: "Resolved" }, "Warden", "resolved, please verify"),
        ],
      ];
    if (role === "Student" && c.status === "Resolved")
      return [
        [
          "Close",
          () => set(c, { status: "Closed" }, "Student", "closed"),
        ],
        [
          "Reopen",
          () => set(c, { status: "Open", worker: "-" }, "Warden", "reopened"),
        ],
      ];
    return [];
  };
  return (
    <>
      {staff(role) && (
        <div className="card !py-3 !px-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="opacity-70 mr-1">Workflow:</span>
          {["Open", "Assigned", "In progress", "Resolved", "Closed / Reopen"].map(
            (step, idx, arr) => (
              <span key={step} className="inline-flex items-center gap-2">
                <span className="pill-soft">{step}</span>
                {idx < arr.length - 1 && <span className="opacity-50">→</span>}
              </span>
            ),
          )}
        </div>
      )}
      <Table
        title="Complaint tracker"
        rows={rows}
        cols="student category title priority worker photo status"
        actions={actions}
        add={
          role === "Student" && (
            <AddButton
              label="Submit complaint"
              fields={[
                [
                  "category",
                  "Category",
                  "select",
                  [
                    "Electrical",
                    "Plumbing",
                    "Carpentry",
                    "Cleaning",
                    "Internet",
                    "Mess",
                    "Other",
                  ],
                ],
                ["title", "Describe the problem"],
                ["priority", "Priority", "select", ["Low", "Medium", "High"]],
                [
                  "photo",
                  "Photo (optional; only the file name is saved)",
                  "file",
                ],
              ]}
              onSave={(v) => {
                insert("complaints", {
                  photo: "-",
                  ...v,
                  student: user,
                  worker: "-",
                  status: "Open",
                });
                notify("Warden", `New complaint: ${v.title}`, "complaints");
              }}
            />
          )
        }
      />
    </>
  );
}

function Notices({ db, role, user, today, insert, update, notify }) {
  const manage = staff(role) || role === "Event Coordinator";
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [viewNotice, setViewNotice] = useState(null);
  const [noticeErr, setNoticeErr] = useState("");
  const [noticeToast, setNoticeToast] = useState("");
  const emptyNotice = {
    title: "",
    type: "Announcement",
    date: today,
    audience: "All",
    details: "",
  };
  const [noticeForm, setNoticeForm] = useState(emptyNotice);

  const submitNotice = (e) => {
    e.preventDefault();
    if (!noticeForm.title.trim() || !noticeForm.date || !noticeForm.details.trim()) {
      setNoticeErr("Fill in title, date, and details.");
      return;
    }
    insert("notices", {
      title: noticeForm.title.trim(),
      type: noticeForm.type,
      date: noticeForm.date,
      details: noticeForm.details.trim(),
    });
    notify(
      noticeForm.audience || "All",
      `New notice: ${noticeForm.title.trim()}`,
      "notices",
    );
    setNoticeToast(`Posted notice "${noticeForm.title.trim()}".`);
    setTimeout(() => setNoticeToast(""), 4500);
    setNoticeForm(emptyNotice);
    setNoticeErr("");
    setNoticeOpen(false);
  };

  const join = (e, kind, col) => {
    insert("signups", { event: e.id, user, kind });
  };
  const signups = db.signups;
  const has = (e, k) =>
    signups.some((s) => s.event === e.id && s.user === user && s.kind === k);
  return (
    <>
      {noticeToast && (
        <div className="card !py-3 !px-4 font-semibold text-green-800 bg-green-100 fade-pop">
          {noticeToast}
        </div>
      )}
      <Table
        title="Noticeboard, festivals and competitions"
        rows={db.notices}
        cols="title type date details"
        actions={(n) => [["Open notice", () => setViewNotice(n)]]}
        add={
          manage && (
            <button className="btn" onClick={() => setNoticeOpen(true)}>
              <Megaphone size={16} />
              Post notice
            </button>
          )
        }
      />
      {viewNotice && (
        <Modal
          title={viewNotice.title}
          close={() => setViewNotice(null)}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="pill-soft">{viewNotice.type}</span>
              <span className="opacity-75">{viewNotice.date}</span>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-sm leading-relaxed whitespace-pre-wrap">
              {viewNotice.details}
            </div>
            <button
              type="button"
              className="btn w-full !py-2.5"
              onClick={() => setViewNotice(null)}
            >
              Close
            </button>
          </div>
        </Modal>
      )}
      {noticeOpen && (
        <Modal
          title="Post new notice"
          close={() => {
            setNoticeOpen(false);
            setNoticeErr("");
          }}
        >
          <form className="space-y-3" onSubmit={submitNotice}>
            <label className="block font-semibold">
              Notice title
              <input
                required
                className="inp"
                placeholder="e.g. Hostel gate timing update"
                value={noticeForm.title}
                onChange={(e) =>
                  setNoticeForm({ ...noticeForm, title: e.target.value })
                }
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block font-semibold">
                Type
                <select
                  className="inp"
                  value={noticeForm.type}
                  onChange={(e) =>
                    setNoticeForm({ ...noticeForm, type: e.target.value })
                  }
                >
                  {["Announcement", "Event", "Competition", "Festival"].map(
                    (t) => (
                      <option key={t}>{t}</option>
                    ),
                  )}
                </select>
              </label>
              <label className="block font-semibold">
                Date
                <input
                  required
                  type="date"
                  className="inp"
                  value={noticeForm.date}
                  onChange={(e) =>
                    setNoticeForm({ ...noticeForm, date: e.target.value })
                  }
                />
              </label>
            </div>
            <label className="block font-semibold">
              Audience
              <select
                className="inp"
                value={noticeForm.audience}
                onChange={(e) =>
                  setNoticeForm({ ...noticeForm, audience: e.target.value })
                }
              >
                <option value="All">All residents & staff</option>
                <option value="Student">Students only</option>
                <option value="Warden">Wardens only</option>
              </select>
            </label>
            <label className="block font-semibold">
              Details
              <textarea
                required
                rows={4}
                className="inp"
                placeholder="Write full notice details here…"
                value={noticeForm.details}
                onChange={(e) =>
                  setNoticeForm({ ...noticeForm, details: e.target.value })
                }
              />
            </label>
            {noticeErr && (
              <p role="alert" className="text-xs font-semibold text-red-700">
                {noticeErr}
              </p>
            )}
            <div className="flex gap-2">
              <button className="btn flex-1 !py-2.5">
                <Megaphone size={16} />
                Post notice
              </button>
              <button
                type="button"
                className="btn2"
                onClick={() => {
                  setNoticeOpen(false);
                  setNoticeErr("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Table
        title="Events and volunteers"
        rows={db.events}
        cols="name date venue registered volunteers"
        actions={
          role === "Student"
            ? (e) => [
                has(e, "r")
                  ? ["Registered ✓", () => {}]
                  : ["Register", () => join(e, "r", "registered")],
                has(e, "v")
                  ? ["Volunteering ✓", () => {}]
                  : ["Volunteer", () => join(e, "v", "volunteers")],
              ]
            : undefined
        }
        add={
          manage && (
            <AddButton
              label="Add event"
              fields={[
                ["name", "Name"],
                ["date", "Date", "date"],
                ["venue", "Venue"],
              ]}
              onSave={(v) =>
                insert("events", { ...v, registered: 0, volunteers: 0 })
              }
            />
          )
        }
      />
      <Bars
        title="Hostel leaderboard (points)"
        data={Object.entries(
          db.results.reduce(
            (a, r) => ({
              ...a,
              [r.hostel]: (a[r.hostel] || 0) + Number(r.points),
            }),
            {},
          ),
        ).sort((a, b) => b[1] - a[1])}
      />
      <Table
        title="Competition results"
        rows={db.results}
        cols="hostel competition points"
        add={
          manage && (
            <AddButton
              label="Add result"
              fields={[
                [
                  "hostel",
                  "Hostel",
                  "select",
                  ["Tagore Bhawan", "Narmada Hostel", "Kaveri Hostel"],
                ],
                ["competition", "Competition"],
                ["points", "Points", "number"],
              ]}
              onSave={(v) => insert("results", v)}
            />
          )
        }
      />
    </>
  );
}

function Students({ db, profile = {}, role, insert, update, refresh }) {
  const [edit, setEdit] = useState(null),
    [admins, setAdmins] = useState([]);
  const isSupa = profile.source === "supabase";
  const loadAdmins = () =>
    role === "Administrator" &&
    api("gate").then((x) => setAdmins(x.admins)).catch((e) => alert(e.message));
  useEffect(() => {
    loadAdmins();
  }, []);
  const run = (op, body, done) =>
    api(op, body).then(done).catch((e) => alert(e.message));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={
            "rounded-full px-2.5 py-1 font-semibold " +
            (isSupa
              ? "bg-green-100 text-green-800"
              : "bg-amber-100 text-amber-800")
          }
        >
          {isSupa ? "Live from Supabase database" : "Local SQLite"}
        </span>
        {isSupa && (
          <span className="opacity-75">
            {profile.is_master
              ? "Showing all students across hostels"
              : `Showing students under ${profile.hostel_name || profile.name}`}
          </span>
        )}
      </div>
      <Table
        title={`All students (${db.students.length})`}
        rows={db.students}
        cols={
          isSupa && profile.is_master
            ? "name roll hostel_name mobile room presence status"
            : "name roll mobile room presence status"
        }
        add={
          <AddButton
            label="Add student"
            fields={[
              ["name", "Name"],
              ["roll", "Roll number"],
              [
                "branch",
                "Branch",
                "select",
                ["CSE", "ECE", "IT", "ME", "EE", "CE", "AI&DS"],
              ],
              ["mobile", "Mobile"],
              ["password", "Temporary password", "password"],
            ]}
            onSave={(v) => insert("students", v)}
          />
        }
        actions={(s) =>
          s.status === "Inactive"
            ? []
            : [
                ["Edit", () => setEdit({ ...s })],
                [
                  "Deactivate",
                  () =>
                    confirm("Disable this account and retain its history?") &&
                    run("disable", s, refresh),
                ],
              ]
        }
      />
      {edit && (
        <Modal title={"Edit " + edit.roll} close={() => setEdit(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              update("students", edit.id, {
                name: edit.name.trim(),
                mobile: edit.mobile,
                branch: edit.branch || "CSE",
              });
              setEdit(null);
            }}
          >
            {[["name", "Name"], ["mobile", "Mobile"], ["branch", "Branch"]].map(
              ([k, l]) => (
                <label key={k} className="block font-semibold">
                  {l}
                  <input
                    required
                    className="inp"
                    value={edit[k] || ""}
                    onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
                  />
                </label>
              ),
            )}
            <button className="btn w-full">Save</button>
          </form>
        </Modal>
      )}
      {role === "Administrator" && (
        <Table
          title="Administration"
          rows={admins.map((a) => ({ ...a, id: a.uid }))}
          cols="name uid role"
          add={
            <AddButton
              label="Add warden"
              fields={[
                ["name", "Name"],
                ["id", "Username"],
                ["password", "Password", "password"],
              ]}
              onSave={(v) => run("addadmin", v, loadAdmins)}
            />
          }
        />
      )}
    </>
  );
}

const Contacts = ({ db }) => (
  <Table
    title="Directory"
    rows={db.contacts}
    cols="name role phone"
  />
);

function formatChatText(text) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function Assistant({ role, user }) {
  const isStaff = staff(role);
  const welcome = isStaff
    ? `Hi ${user}! Ask me about hostel occupancy, pending complaints, leave applications, fee dues, today's mess menu, or MMMUT hostel rules.`
    : `Hi ${user.split(" ")[0]}! I'm connected to your live MMMUT hostel data. Ask about today's dinner, pending dues, your warden, complaint status, notices, or hostel rules.`;
  const [log, setLog] = useState([
    { role: "bot", text: welcome, sources: ["Live Campus Data"] },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [uploadMsg, setUploadMsg] = useState("");
  const endRef = useRef(null);

  const loadStatus = () =>
    api("assistant_status").then(setStatus).catch(() => {});

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [log, busy]);

  const ask = async (q) => {
    const clean = (q || "").trim();
    if (!clean || busy) return;
    const historyPayload = log.slice(-6).map((m) => ({
      role: m.role,
      text: m.text,
    }));
    setLog((l) => [...l, { role: "you", text: clean }]);
    setText("");
    setBusy(true);
    try {
      const res = await api("assistant_ask", {
        question: clean,
        history: historyPayload,
      });
      setLog((l) => [
        ...l,
        {
          role: "bot",
          text: res.reply,
          sources: res.sources || [],
          mode: res.mode,
        },
      ]);
    } catch (e) {
      setLog((l) => [
        ...l,
        {
          role: "bot",
          text: `Sorry, I couldn't fetch that right now: ${e.message}`,
          sources: [],
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleRulesUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadMsg("Please upload a PDF file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadMsg("PDF must be smaller than 10 MB.");
      return;
    }
    setUploadMsg("Indexing rules PDF…");
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api("assistant_upload_rules", {
          pdfBase64: String(reader.result || ""),
          filename: file.name,
        });
        setUploadMsg(
          `Indexed ${res.source_name} (${res.pages} pages, ${res.chunks} chunks).`,
        );
        loadStatus();
      } catch (err) {
        setUploadMsg(`Upload failed: ${err.message}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const prompts = isStaff
    ? [
        "How many complaints are open?",
        "Pending leave applications",
        "Total fees due",
        "Today's mess menu",
        "How many students are OUT?",
        "Hostel rules & timings",
      ]
    : [
        "What is today's dinner?",
        "Do I have any pending dues?",
        "Who is my warden?",
        "Status of my fan complaint",
        "Any recent notices?",
        "Hostel rules & timings",
      ];

  return (
    <section className="card max-w-3xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span
            className={
              "rounded-full px-2.5 py-1 " +
              (status?.mode === "gemini"
                ? "bg-green-100 text-green-800"
                : "pill-soft")
            }
          >
            {status?.mode === "gemini"
              ? `Gemini AI · ${status.model}`
              : "Live Campus Data Mode"}
          </span>
          <span
            className={
              "rounded-full px-2.5 py-1 " +
              (status?.rules_loaded
                ? "pill-branch"
                : "bg-amber-100 text-amber-800")
            }
          >
            {status?.rules_loaded
              ? `Rules PDF: ${status.rules_pages}p (${status.rules_chunks} chunks)`
              : "No Rules PDF uploaded"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isStaff && (
            <label className="btn2 !py-1.5 !px-3 !text-xs cursor-pointer">
              <Upload size={14} />
              Upload Rules PDF
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={handleRulesUpload}
              />
            </label>
          )}
          <button
            type="button"
            className="btn2 !py-1.5 !px-3 !text-xs"
            onClick={() =>
              setLog([
                { role: "bot", text: welcome, sources: ["Live Campus Data"] },
              ])
            }
          >
            Clear chat
          </button>
        </div>
      </div>

      {uploadMsg && (
        <div className="text-xs font-semibold rounded-xl px-3 py-2 bg-slate-100 fade-pop">
          {uploadMsg}
        </div>
      )}

      <div
        aria-live="polite"
        className="h-96 overflow-auto space-y-3 pr-1 py-1"
      >
        {log.map((m, i) => (
          <div
            key={i}
            className={
              "flex flex-col " +
              (m.role === "you" ? "items-end" : "items-start")
            }
          >
            <div
              className={
                "w-fit max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap row-enter " +
                (m.role === "you" ? "chat-msg-user" : "chat-msg-bot")
              }
            >
              {formatChatText(m.text)}
            </div>
            {m.role === "bot" && m.sources?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1 ml-1">
                {m.sources.map((src, j) => (
                  <span
                    key={j}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full opacity-75 border border-slate-200"
                  >
                    {src}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-start">
            <div className="chat-msg-bot rounded-2xl px-4 py-3 flex items-center gap-1.5">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="flex flex-wrap gap-2">
        {prompts.map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy}
            className="btn2 !py-1.5 !px-3 !text-xs"
            onClick={() => ask(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <form
        className="flex gap-2 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input
          className="inp"
          aria-label="Message"
          disabled={busy}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask about menu, dues, warden, complaints, notices, or hostel rules…"
        />
        <button className="btn" disabled={busy || !text.trim()}>
          <Send size={15} />
          Send
        </button>
      </form>
    </section>
  );
}

export const PAGES = {
  "": Dashboard,
  applications: Applications,
  hostel: Hostel,
  mess: Mess,
  fees: Fees,
  complaints: Complaints,
  notices: Notices,
  students: Students,
  contacts: Contacts,
  assistant: Assistant,
};
