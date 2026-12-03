import { useEffect, useState } from "react";
import "./App.css";

async function check(path) {
  try {
    const res = await fetch(path);
    return res.ok ? "ok" : "error";
  } catch {
    return "error";
  }
}

function StatusRow({ label, state }) {
  return (
    <li className="status-row">
      <span>{label}</span>
      <span className={`status-pill status-pill--${state}`}>{state}</span>
    </li>
  );
}

export default function App() {
  const [api, setApi] = useState("checking");
  const [db, setDb] = useState("checking");

  useEffect(() => {
    check("/api/health").then(setApi);
    check("/api/health/db").then(setDb);
  }, []);

  return (
    <main className="app">
      <h1 className="app__title">Esvyra</h1>
      <p className="app__subtitle">Project scaffold is running.</p>
      <ul className="status-list">
        <StatusRow label="API server" state={api} />
        <StatusRow label="Database (Supabase)" state={db} />
      </ul>
    </main>
  );
}
