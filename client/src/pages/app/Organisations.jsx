import { useCallback, useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/useSession.js";

export default function Organisations() {
  const session = useSession();
  const { me: account, error: meError } = useWorkspace(Boolean(session));
  const [orgs, setOrgs] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", parentId: "" });
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    api("/organisations").then((d) => setOrgs(d.organisations)).catch((err) => { setError(err.message); setOrgs([]); });
  }, []);

  useEffect(load, [load]);

  if (meError) return <AppShell eyebrow="Organisations" title="Organisations"><p className="alert alert--error">{meError}</p></AppShell>;
  if (!account) return <AppShell eyebrow="Organisations" title="Organisations"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;

  async function submit(e) {
    e.preventDefault();
    setBusy("save");
    try {
      await api("/organisations", { method: "POST", body: { name: form.name.trim(), parentId: form.parentId || null } });
      toast.success("Organisation created");
      setForm({ name: "", parentId: "" });
      load();
    } catch (err) {
      toast.error("Couldn't create", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function remove(o) {
    if (!window.confirm(`Delete “${o.name}”?`)) return;
    try {
      await api(`/organisations/${o.id}`, { method: "DELETE" });
      toast.info("Organisation deleted");
      load();
    } catch (err) {
      toast.error("Couldn't delete", { body: err.message });
    }
  }

  const list = orgs ?? [];

  return (
    <AppShell eyebrow="Organisations" title="Organisations">
      {error && <p className="alert alert--error">{error}</p>}

      <section className="box">
        <div className="box__head"><h2 className="box__title">New organisation</h2></div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <label className="field field--grow"><span>Name</span><input required maxLength={200} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="field"><span>Parent</span>
              <select value={form.parentId} onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}>
                <option value="">None (root)</option>
                {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
            <button type="submit" className="btn-d" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Create"}</button>
          </div>
        </form>
      </section>

      <section className="box box--flush">
        <div className="box__bar"><h2 className="box__title">All organisations</h2></div>
        {!orgs ? (
          <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /></div>
        ) : list.length === 0 ? (
          <p className="empty">No organisations yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Slug</th><th>Parent</th><th>Members</th><th /></tr></thead>
              <tbody>
                {list.map((o) => (
                  <tr key={o.id}>
                    <td><strong>{o.name}</strong>{o.isRoot && <small className="muted"> · root</small>}</td>
                    <td className="mono-id">{o.slug}</td>
                    <td>{o.parent || "—"}</td>
                    <td className="num">{o.members.length}</td>
                    <td className="num"><button type="button" className="btn-q" onClick={() => remove(o)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
