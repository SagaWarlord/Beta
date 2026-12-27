import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { X, Sun, Moon } from "lucide-react";

function spawnThemeWave(x, y, maxR, toLight) {
  const ring = document.createElement("div");
  ring.className = "theme-wave-ring " + (toLight ? "is-light" : "is-dark");
  ring.style.setProperty("--wx", x + "px");
  ring.style.setProperty("--wy", y + "px");
  ring.style.setProperty("--wr", maxR * 2 + "px");
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 950);
}

export function ThemeButton({ className = "" }) {
  const [t, set] = useState(document.documentElement.dataset.theme || "dark");
  const [spin, setSpin] = useState(false);
  const btnRef = useRef(null);

  const flip = () => {
    const next = t === "dark" ? "light" : "dark";
    const toLight = next === "light";
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const rect = btnRef.current?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 40;
    const y = rect ? rect.top + rect.height / 2 : 32;
    const maxR = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const root = document.documentElement;
    root.style.setProperty("--vt-x", x + "px");
    root.style.setProperty("--vt-y", y + "px");
    root.style.setProperty("--vt-r", maxR + "px");
    root.dataset.vtDir = toLight ? "to-light" : "to-dark";

    setSpin(false);
    requestAnimationFrame(() => setSpin(true));

    const apply = () => {
      root.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch {}
      flushSync(() => set(next));
    };

    if (!prefersReduced && document.startViewTransition) {
      root.classList.add("is-theme-transitioning");
      spawnThemeWave(x, y, maxR, toLight);
      const transition = document.startViewTransition(apply);
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxR}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 780,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => {});
      transition.finished.finally(() => {
        root.classList.remove("is-theme-transitioning");
        delete root.dataset.vtDir;
      });
    } else {
      if (!prefersReduced) spawnThemeWave(x, y, maxR, toLight);
      apply();
    }
  };

  return (
    <button
      ref={btnRef}
      type="button"
      className={`theme ${spin ? "is-spinning" : ""} ${className}`}
      onClick={flip}
      onAnimationEnd={() => setSpin(false)}
      aria-label={t === "dark" ? "Switch to light theme" : "Switch to dark theme"}
    >
      <span className="theme-icon-wrap" key={t}>
        {t === "dark" ? <Sun /> : <Moon />}
      </span>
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
  <div
    className={`grid grid-cols-2 gap-3 ${
      items.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"
    }`}
  >
    {items.map(([l, v], i) => (
      <div
        key={l}
        className="card border-t-4 stat-card"
        style={{ animationDelay: `${i * 75}ms` }}
      >
        <div
          className={
            "font-bold " +
            (String(v ?? "").length > 10 ? "text-xl leading-tight" : "text-2xl")
          }
        >
          {v}
        </div>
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
