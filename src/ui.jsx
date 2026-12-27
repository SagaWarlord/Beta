import { useState } from "react";
import { flushSync } from "react-dom";
import { X, Sun, Moon } from "lucide-react";
export function ThemeButton({ className = "" }) {
  const [t, set] = useState(document.documentElement.dataset.theme || "dark");
  const flip = () => {
    const next = t === "dark" ? "light" : "dark";
    const apply = () => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch {}
      flushSync(() => set(next));
    };
    // Cross-fade where supported; otherwise switch instantly
    if (document.startViewTransition) document.startViewTransition(apply);
    else apply();
  };
  return (
    <button type="button" className={"theme " + className} onClick={flip}
      aria-label={t === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
      {t === "dark" ? <Sun /> : <Moon />}
    </button>
  );
}
export const Modal = ({ title, close, children }) => (
  <div
    className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm grid place-items-center p-4 modal-backdrop"
    onClick={close}
  >
    <div
      role="dialog"
      aria-label={title}
      className="card modal-pop w-full max-w-md max-h-full overflow-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex justify-between items-center mb-3">
        <h2 className="text-lg">{title}</h2>
        <button aria-label="Close" className="hover:rotate-90 transition-transform" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </div>
  </div>
);
// field: [key, label, type, options]
export function AddButton({ label, fields, onSave }) {
  const [open, setOpen] = useState(false),
    [v, setV] = useState({}),
    [err, setErr] = useState("");
  const close = () => {
    setOpen(false);
    setV({});
    setErr("");
  };
  const save = (e) => {
    e.preventDefault();
    if (fields.some(([k, , t]) => t !== "file" && !String(v[k] ?? "").trim()))
      return setErr("Fill in every field.");
    if (v.from && v.to && v.to < v.from)
      return setErr("The end date must be on or after the start date.");
    onSave(v);
    close();
  };
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <Modal title={label} close={close}>
          <form onSubmit={save} className="space-y-3">
            {fields.map(([k, l, t = "text", opts]) => (
              <label key={k} className="block font-semibold">
                {l}
                {t === "select" ? (
                  <select
                    className="inp"
                    value={v[k] || ""}
                    onChange={(e) => setV({ ...v, [k]: e.target.value })}
                  >
                    <option value="">Choose</option>
                    {opts.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : t === "file" ? (
                  <input
                    className="inp"
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      setV({ ...v, [k]: e.target.files[0]?.name })
                    }
                  />
                ) : (
                  <input
                    className="inp"
                    type={t}
                    value={v[k] || ""}
                    onChange={(e) => setV({ ...v, [k]: e.target.value })}
                  />
                )}
              </label>
            ))}
            {err && (
              <p role="alert" className="text-red-700">
                {err}
              </p>
            )}
            <button className="btn w-full">Save</button>
          </form>
        </Modal>
      )}
    </>
  );
}
const tone = (s) =>
  /Active|Approved|Paid|Closed|Done|Allocated|Attending/.test(s) &&
  s !== "Unallocated"
    ? "bg-green-100 text-green-800"
    : /Rejected|High|Due|Unallocated/.test(s)
      ? "bg-red-100 text-red-800"
      : "bg-amber-100 text-amber-800";
export function Table({ title, rows, cols, actions, add }) {
  const [q, setQ] = useState(""),
    [f, setF] = useState("");
  const keys = cols.split(" ");
  const statuses = [...new Set(rows.map((r) => r.status).filter(Boolean))];
  const shown = rows.filter(
    (r) =>
      (!f || r.status === f) &&
      keys.some((k) => String(r[k]).toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <section className="card">
      <div className="flex flex-wrap gap-2 items-center justify-between mb-3">
        <h2 className="text-lg">{title}</h2>
        <div className="flex flex-wrap gap-2">
          <input
            className="inp !w-40"
            placeholder="Search"
            aria-label={"Search " + title}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {keys.includes("status") && (
            <select
              className="inp !w-32"
              aria-label="Filter by status"
              value={f}
              onChange={(e) => setF(e.target.value)}
            >
              <option value="">All</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          {add}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left whitespace-nowrap">
          <thead>
            <tr className="border-b border-slate-300">
              {keys.map((k) => (
                <th key={k} className="p-2 capitalize">
                  {k}
                </th>
              ))}
              {actions && <th className="p-2">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, rowIdx) => (
              <tr
                key={r.id}
                className="border-b border-slate-100 row-enter"
                style={{ animationDelay: `${Math.min(rowIdx * 22, 320)}ms` }}
              >
                {keys.map((k) => (
                  <td key={k} data-field={k} className="p-2">
                    {k === "status" || k === "priority" ? (
                      <span className={"rounded px-2 py-0.5 " + tone(r[k])}>
                        {r[k]}
                      </span>
                    ) : (
                      r[k]
                    )}
                  </td>
                ))}
                {actions && (
                  <td className="p-2 space-x-1 actions">
                    {actions(r).map(([l, fn]) => (
                      <button key={l} className="btn2" onClick={fn}>
                        {l}
                      </button>
                    ))}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <p className="p-3 text-slate-500">
            No records match. Clear the search or add one.
          </p>
        )}
      </div>
    </section>
  );
}
export const Stats = ({ items }) => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
    {items.map(([l, v], i) => (
      <div
        key={l}
        className="card border-t-4 stat-card"
        style={{ animationDelay: `${i * 75}ms` }}
      >
        <div className="text-2xl font-bold">{v}</div>
        <div className="text-slate-600">{l}</div>
      </div>
    ))}
  </div>
);
export const Bars = ({ title, data }) => {
  const max = Math.max(1, ...data.map((d) => d[1]));
  return (
    <section className="card">
      <h2 className="text-lg mb-2">{title}</h2>
      {data.map(([l, v], i) => (
        <div key={l} className="flex items-center gap-2 py-1">
          <span className="w-28">{l}</span>
          <div className="flex-1 bg-slate-100 h-3 rounded overflow-hidden">
            <div
              className="bg-blue-700 h-3 rounded bar-fill"
              style={{
                width: (v / max) * 100 + "%",
                animationDelay: `${i * 90}ms`,
              }}
            />
          </div>
          <span className="w-20 text-right">{v.toLocaleString("en-IN")}</span>
        </div>
      ))}
    </section>
  );
};
