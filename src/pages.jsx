import { useEffect, useState } from "react";
import { api } from "./Gate";
import { HOSTEL } from "./data";
import { Link } from "react-router-dom";
import { AddButton, Bars, Modal, Stats, Table } from "./ui";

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

function Dashboard({ db, role, user }) {
  const apps = mine(db.applications, role, user),
    comps = mine(db.complaints, role, user),
    fees = mine(db.fees, role, user);
  const beds = db.rooms.reduce((a, r) => a + Number(r.beds), 0),
    taken = count(db.students, "Allocated");
  const tasks = db.tasks.filter((t) => t.owner === user),
    jobs = db.complaints.filter((c) => c.worker === user);
  const me = db.students.find((s) => s.name === user);
  const due = sum(fees.filter((f) => f.status === "Due"));
  const view = {
    Student: [
      [
        ["My room · " + HOSTEL, me?.room],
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
  const used = (room) => db.students.filter((s) => s.room === room).length;
  const free = db.rooms
    .filter((r) => used(r.room) < Number(r.beds))
    .map((r) => r.room);
  const gate = role === "Security Guard";
  const rooms = db.rooms.map((r) => ({
    ...r,
    occupied: r.total ?? used(r.room),
  }));
  const my = db.students.find((s) => s.name === user)?.room;
  return (
    <>
      {staff(role) && (
        <>
          <section className="card">
            <h2 className="text-lg mb-2">Bed map by block and floor</h2>
            <div className="flex flex-wrap gap-3">
              {rooms.map((r) => (
                <div
                  key={r.id}
                  className="border-2 border-[#0b1f4d] rounded-t-2xl p-3"
                >
                  <b>{r.room}</b>
                  <div className="text-sm">
                    Block {r.block}, floor {r.floor}
                  </div>
                  <div className="flex gap-1 mt-1">
                    {Array.from({ length: Number(r.beds) }, (_, i) => (
                      <span
                        key={i}
                        title={i < r.occupied ? "Occupied" : "Free"}
                        className={
                          "w-5 h-7 rounded border border-blue-700 " +
                          (i < r.occupied ? "bg-blue-700" : "")
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
          <Table
            title="Student room records"
            rows={db.students}
            cols="name roll room status"
            actions={(s) =>
              s.status === "Inactive"
                ? []
                : s.status === "Allocated"
                  ? [
                      [
                        "Vacate",
                        () =>
                          update("students", s.id, {
                            room: "-",
                            status: "Unallocated",
                          }),
                      ],
                    ]
                  : free.length
                    ? [
                        ...free.map((room) => [
                          "Allocate " + room,
                          () =>
                            update("students", s.id, {
                              room,
                              status: "Allocated",
                            }),
                        ]),
                      ]
                    : []
            }
          />
        </>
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
  const [edit, setEdit] = useState(null);
  const day = new Date(today + "T12:00").toLocaleDateString("en-US", {
    weekday: "long",
  });
  const now = db.menu.find((m) => m.day === day);
  return (
    <>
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
          role === "Mess Staff"
            ? (m) => [["Edit", () => setEdit(m)]]
            : undefined
        }
      />
      {edit && (
        <Modal title={"Edit " + edit.day} close={() => setEdit(null)}>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              update("menu", edit.id, edit);
              setEdit(null);
            }}
          >
            {meals.map((m) => (
              <label key={m} className="block">
                {m}
                <input
                  required
                  className="inp"
                  value={edit[m.toLowerCase()]}
                  onChange={(e) =>
                    setEdit({ ...edit, [m.toLowerCase()]: e.target.value })
                  }
                />
              </label>
            ))}
            <button className="btn">Save menu</button>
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
          title="Monthly expenditure (₹, sample)"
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

function Fees({ db, role, user, update, notify }) {
  const [pay, setPay] = useState(null),
    [receipt, setReceipt] = useState(null);
  const rows = mine(db.fees, role, user),
    paid = rows.filter((r) => r.status === "Paid"),
    due = rows.filter((r) => r.status === "Due");
  return (
    <>
      <p className="card !bg-amber-50">
        Demonstration only. No money moves and no real payment is recorded.
      </p>
      <Stats
        items={[
          ["Paid", rupees(sum(paid))],
          ["Pending", rupees(sum(due))],
        ]}
      />
      <Table
        title="Hostel and mess dues"
        rows={due}
        cols="student head amount due status"
        actions={(r) =>
          role === "Student"
            ? [["Pay (demo)", () => setPay(r)]]
            : staff(role)
              ? [
                  [
                    "Send reminder",
                    () => {
                      notify(
                        "Student",
                        `${r.head} of ₹${r.amount} due on ${r.due}`,
                        "fees",
                        r.student,
                      );
                      alert("Demo reminder added to student notifications.");
                    },
                  ],
                ]
              : []
        }
      />
      <Table
        title="Payment history"
        rows={paid}
        cols="student head amount status"
        actions={(r) => [["Receipt", () => setReceipt(r)]]}
      />
      {pay && (
        <Modal title="Simulated payment" close={() => setPay(null)}>
          <p className="mb-3">
            {pay.head}: {rupees(Number(pay.amount))}. This is a demonstration.
          </p>
          <button
            className="btn"
            onClick={() => {
              update("fees", pay.id, { status: "Paid" });
              setPay(null);
            }}
          >
            Simulate payment
          </button>
        </Modal>
      )}
      {receipt && (
        <Modal title="Demo receipt" close={() => setReceipt(null)}>
          <p>
            Receipt DEMO-{receipt.id}
            <br />
            {receipt.student}
            <br />
            {receipt.head}: {rupees(Number(receipt.amount))}
            <br />
            <b>Not proof of payment.</b>
          </p>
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
    if (staff(role) && c.status === "Open")
      return [
        [
          "Assign Ramesh Kumar",
          () =>
            set(
              c,
              { worker: "Ramesh Kumar", status: "Assigned" },
              "Hostel Worker",
              "assigned to you",
            ),
        ],
      ];
    if (role === "Hostel Worker" && c.status === "Assigned")
      return [
        [
          "Start work",
          () => set(c, { status: "In progress" }, "Student", "work started"),
        ],
      ];
    if (role === "Hostel Worker" && c.status === "In progress")
      return [
        [
          "Mark resolved",
          () =>
            set(c, { status: "Resolved" }, "Warden", "resolved, please verify"),
        ],
      ];
    if ((staff(role) || role === "Student") && c.status === "Resolved")
      return [
        [
          "Verify and close",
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
  );
}

function Notices({ db, role, user, insert, update, notify }) {
  const manage = staff(role) || role === "Event Coordinator";
  const join = (e, kind, col) => {
    insert("signups", { event: e.id, user, kind });
  };
  const signups = db.signups;
  const has = (e, k) =>
    signups.some((s) => s.event === e.id && s.user === user && s.kind === k);
  return (
    <>
      <Table
        title="Noticeboard, festivals and competitions"
        rows={db.notices}
        cols="title type date details"
        add={
          manage && (
            <AddButton
              label="Post notice"
              fields={[
                ["title", "Title"],
                [
                  "type",
                  "Type",
                  "select",
                  ["Announcement", "Event", "Competition", "Festival"],
                ],
                ["date", "Date", "date"],
                ["details", "Details"],
              ]}
              onSave={(v) => {
                insert("notices", v);
                notify("All", "New notice: " + v.title, "notices");
              }}
            />
          )
        }
      />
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

function Students({ db, role, insert, update, refresh }) {
  const [edit, setEdit] = useState(null),
    [admins, setAdmins] = useState([]);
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
      <Table
        title="All students"
        rows={db.students}
        cols="name roll mobile room status"
        add={
          <AddButton
            label="Add student"
            fields={[
              ["name", "Name"],
              ["roll", "Roll number"],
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
              });
              setEdit(null);
            }}
          >
            {[["name", "Name"], ["mobile", "Mobile"]].map(([k, l]) => (
              <label key={k} className="block font-semibold">
                {l}
                <input
                  required
                  className="inp"
                  value={edit[k]}
                  onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
                />
              </label>
            ))}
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
    title="Directory (fictional numbers)"
    rows={db.contacts}
    cols="name role phone"
  />
);

const FAQ = [
  [
    /leave|night|application|room change/,
    "Open Applications, choose New application, and fill in the dates and reason. Track the status on the same page.",
  ],
  [
    /mess|food|meal|menu/,
    "Mess Management shows the menu and timings. Students can rate food there.",
  ],
  [
    /rule|curfew/,
    "I don’t have official hostel rules. Please confirm with your warden or the hostel office.",
  ],
  [
    /contact|warden|emergency|phone/,
    "The Contacts page lists wardens, the hostel office, security and emergency contacts (demo numbers).",
  ],
  [
    /new|join|first/,
    "Welcome. Check your room, read the noticeboard, and save the emergency contacts.",
  ],
  [
    /fee|pay/,
    "Fees & Payments shows dues and receipts. Payments here are simulated.",
  ],
  [
    /complain|repair|fan|water/,
    "Submit it under Complaints with a category and priority.",
  ],
];
function Assistant() {
  const [log, setLog] = useState([
      ["bot", "Hello. I am a simulated assistant with preset answers."],
    ]),
    [text, setText] = useState("");
  const ask = (q) => {
    if (!q.trim()) return;
    setLog((l) => [
      ...l,
      ["you", q],
      [
        "bot",
        FAQ.find((f) => f[0].test(q.toLowerCase()))?.[1] ||
          "I don’t have a preset answer for that. Try asking about applications, mess, rules, contacts or joining.",
      ],
    ]);
    setText("");
  };
  return (
    <section className="card max-w-2xl">
      <p className="text-amber-700 font-semibold">
        Simulated AI: no official policy advice.
      </p>
      <div aria-live="polite" className="h-80 overflow-auto space-y-2 my-3">
        {log.map(([w, m], i) => (
          <p
            key={i}
            className={
              "w-fit max-w-[85%] rounded-lg p-2 " +
              (w === "you" ? "ml-auto bg-blue-700 text-white" : "bg-slate-100")
            }
          >
            {m}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-2">
        {[
          "How do I apply for leave?",
          "Mess timings",
          "Hostel rules",
          "Emergency contact",
          "I am new here",
        ].map((s) => (
          <button key={s} className="btn2" onClick={() => ask(s)}>
            {s}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input
          className="inp"
          aria-label="Message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask a question"
        />
        <button className="btn">Send</button>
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
