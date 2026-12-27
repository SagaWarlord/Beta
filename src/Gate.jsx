import { useState, useEffect, useRef } from "react";
import { Table, AddButton } from "./ui";
import { ScanLine, Printer, Download } from "lucide-react";
import QrScanner from "qr-scanner";
import QRCode from "qrcode";
export async function api(path, b = {}) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Portal": "beta" },
    body: JSON.stringify(b),
  });
  const v = await res.json();
  if (!res.ok) throw Error(v.detail || "Request failed");
  return v;
}
export const pending = new URLSearchParams(location.search).get("token");
if (pending) history.replaceState(null, "", location.pathname + "#/gate");
function Camera({ read, stop }) {
  const video = useRef(),
    [error, set] = useState("");
  useEffect(() => {
    if (!window.isSecureContext) {
      set(
        "Use your phone camera to open the printed QR link. In-app camera requires HTTPS or localhost.",
      );
      return;
    }
    let done = false;
    const scanner = new QrScanner(
      video.current,
      (r) => {
        if (done) return;
        done = true;
        scanner.stop();
        read(r.data.split("token=").pop());
      },
      {
        returnDetailedScanResult: true,
        preferredCamera: "environment",
        highlightScanRegion: true,
      },
    );
    scanner
      .start()
      .catch(() =>
        set(
          "Allow camera access or open the gate link with your phone camera.",
        ),
      );
    return () => {
      done = true;
      scanner.destroy();
    };
  }, []);
  return (
    <div>
      {error ? (
        <p>{error}</p>
      ) : (
        <video
          className="rounded-xl w-full max-h-80"
          ref={video}
          muted
          playsInline
        />
      )}
      <button className="btn2 mt-3" onClick={stop}>
        Cancel scan
      </button>
    </div>
  );
}
let link = pending;
function exportCSV(rows) {
  const text = [
    ["Roll", "Name", "Room", "Mobile", "Session", "Direction", "Time (IST)"],
    ...rows.map((x) => [
      x.roll,
      x.name,
      x.room,
      x.mobile,
      x.label,
      x.direction,
      x.at,
    ]),
  ]
    .map((line) =>
      line
        .map(
          (v) =>
            '"' +
            String(v ?? "")
              .replace(/^[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = "Gate-register.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Gate({ role, db, user, refresh, today, insert, update }) {
  const student = role === "Student",
    staff = ["Warden", "Administrator"].includes(role);
  const [data, set] = useState({ logs: [], sessions: [], admins: [] }),
    [date, choose] = useState(""),
    [qr, display] = useState(),
    [cam, start] = useState(false),
    [msg, say] = useState(""),
    [retry, keep] = useState(),
    [selected, pick] = useState("");
  const me = db.students[0] || { roll: "-", room: "-", presence: "IN", mobile: "-" };
  async function load() {
    set(await api("gate", { date }));
  }
  useEffect(() => {
    let active = true;
    const poll = () =>
      api("gate", { date })
        .then((x) => {
          if (active) set(x);
        })
        .catch((e) => say(e.message));
    poll();
    const t = setInterval(poll, 4000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [date]);
  async function scan(
    token,
    request = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
  ) {
    link = null;
    start(false);
    keep(null);
    say("Recording…");
    try {
      let x = await api("scan", { token, request });
      say(
        x.direction +
          " recorded · " +
          x.at.replace("T", " ").slice(0, 19) +
          " IST",
      );
      refresh();
      load();
    } catch (e) {
      say(e.message);
      if (e instanceof TypeError) keep(() => () => scan(token, request));
    }
  }
  useEffect(() => {
    if (student && link) scan(link);
    else if (!student) link = null;
  }, []);
  async function run(fn) {
    try {
      await fn();
      await load();
      refresh();
    } catch (e) {
      say(e.message);
    }
  }
  async function show(id, label) {
    const token = await api("qr", { id });
    display({
      id,
      label,
      img: await QRCode.toDataURL(location.origin + "/scan?token=" + token, {
        width: 600,
      }),
    });
  }
  const logs = data.logs
    .filter((x) => !selected || x.session == selected)
    .map((x) => ({
      ...x,
      at: x.at.replace("T", " ").slice(0, 19),
      ...Object.fromEntries(
        ["room", "mobile"].map((k) => [
          k,
          db.students.find((s) => s.roll === x.roll)?.[k],
        ]),
      ),
    }));
  const visibleQR =
    qr &&
    data.sessions.some(
      (s) => s.id === qr.id && s.status === "Active" && s.date === today,
    );
  return (
    <>
      {msg && (
        <div className="card font-semibold" role="status">
          {msg}
        </div>
      )}
      {student && (
        <section className="card space-y-4">
          <h2>
            {user} · {me.roll} · Room {me.room}
          </h2>
          <p>
            Currently {me.presence === "IN" ? "inside" : "outside"} ·{" "}
            {me.mobile}
          </p>
          {retry ? (
            <button className="btn" onClick={retry}>
              Retry submission
            </button>
          ) : cam ? (
            <Camera read={scan} stop={() => start(false)} />
          ) : (
            <button
              className="btn w-full !py-4"
              onClick={() => {
                say("");
                start(true);
              }}
            >
              <ScanLine />
              Scan gate QR
            </button>
          )}
        </section>
      )}
      {staff && (
        <>
          <div className="card flex flex-wrap gap-3 items-center">
            <div className="mr-auto">
              <h2>Daily gate pass</h2>
              <p>Expires at midnight IST · {today}</p>
            </div>
            <button
              className="btn"
              onClick={() =>
                run(async () => {
                  const live = data.sessions.find(
                    (s) => s.type === "Auto" && s.status === "Active",
                  );
                  await show(
                    live?.id ||
                      (await api("issue", {
                        label: "Main gate",
                        type: "Auto",
                      })),
                    "Main gate",
                  );
                })
              }
            >
              Daily QR
            </button>
            <AddButton
              label="New session"
              fields={[
                ["label", "Session name"],
                ["type", "Direction", "select", ["IN", "OUT"]],
              ]}
              onSave={(v) =>
                run(async () => show(await api("issue", v), v.label))
              }
            />
          </div>
          {visibleQR && (
            <div className="card text-center sheet">
              <h2>Madan Mohan Malaviya University of Technology · {qr.label}</h2>
              <p>{today} · Scan at the gate</p>
              <img className="mx-auto max-w-full w-64" src={qr.img} />
              <button className="btn" onClick={() => window.print()}>
                <Printer size={17} />
                Print QR
              </button>{" "}
              <button className="btn2" onClick={() => display(null)}>
                Hide
              </button>
            </div>
          )}
          <Table
            title="Gate sessions"
            rows={data.sessions}
            cols="label type date owner entries status"
            actions={(s) => [
              [
                "Register",
                () => {
                  pick(String(s.id));
                  choose("");
                  document.querySelector("#logs").scrollIntoView();
                },
              ],
              ...(s.status === "Active"
                ? [
                    ["Show QR", () => run(() => show(s.id, s.label))],
                    [
                      "Close",
                      () =>
                        confirm("Stop accepting scans?") &&
                        run(() => api("close", { id: s.id })),
                    ],
                  ]
                : s.status === "Closed"
                  ? [["Archive", () => run(() => api("archive", { id: s.id }))]]
                  : []),
            ]}
          />
        </>
      )}
      <div id="logs" className="flex flex-wrap gap-2">
        <input
          className="inp !w-auto"
          type="date"
          value={date}
          onChange={(e) => choose(e.target.value)}
        />
        {staff && (
          <>
            <select
              className="inp !w-auto max-w-full"
              value={selected}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">All sessions</option>
              {data.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} · {s.date} #{s.id}
                </option>
              ))}
            </select>
            <button className="btn2" onClick={() => exportCSV(logs)}>
              <Download size={16} />
              CSV
            </button>
          </>
        )}
      </div>
      <Table
        title={student ? "My movements" : "Live register · " + logs.length}
        rows={logs}
        cols={student ? "label direction at" : "name roll label direction at"}
      />
      {staff && (
        <Table
          title="Residents"
          rows={db.students}
          cols="name roll branch mobile room presence status"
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
                  [
                    "Edit",
                    () => {
                      let name = prompt("Full name", s.name);
                      if (!name) return;
                      let mobile = prompt("Mobile number", s.mobile);
                      if (mobile) update("students", s.id, { name, mobile });
                    },
                  ],
                  [
                    "Deactivate",
                    () =>
                      confirm("Disable this account and retain its history?") &&
                      run(() => api("disable", s)),
                  ],
                ]
          }
        />
      )}
      {role === "Administrator" && (
        <Table
          title="Administration"
          rows={data.admins.map((a) => ({ ...a, id: a.uid }))}
          cols="name uid role"
          add={
            <AddButton
              label="Add warden"
              fields={[
                ["name", "Name"],
                ["id", "Username"],
                ["password", "Password", "password"],
              ]}
              onSave={(v) => run(() => api("addadmin", v))}
            />
          }
        />
      )}
    </>
  );
}
