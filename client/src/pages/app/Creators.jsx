import { useCallback, useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/useSession.js";

export default function Creators() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", platform: "", handle: "", email: "", revenueShare: "0.7", status: "active" });
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/creators`).then(setData).catch((err) => { setError(err.message); setData({ creators: [] }); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  if (meError) return <AppShell eyebrow="Creators" title="Creators"><p className="alert alert--error">{meError}</p></AppShell>;
  if (!account) return <AppShell eyebrow="Creators" title="Creators"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;
  if (!workspace) return <AppShell eyebrow="Creators" title="Creators"><div className="box"><p className="muted">Create a workspace first.</p></div></AppShell>;

  const creators = data?.creators ?? [];

  async function submit(e) {
    e.preventDefault();
    setBusy("save");
    try {
      await api(`/workspaces/${workspace.id}/creators`, { method: "POST", body: {
        name: form.name.trim(),
        platform: form.platform.trim(),
        handle: form.handle.trim(),
        email: form.email.trim(),
        revenueShare: Number(form.revenueShare) || 0.7,
        status: form.status,
      } });
      toast.success("Creator added");
      setForm({ name: "", platform: "", handle: "", email: "", revenueShare: "0.7", status: "active" });
      load();
    } catch (err) {
      toast.error("Couldn't add the creator", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function remove(c) {
    const sure = await confirmAction({ title: `Remove “${c.name}”?`, body: "Their campaigns keep their name but lose the link.", action: "Remove", danger: true });
    if (!sure) return;
    try {
      await api(`/workspaces/${workspace.id}/creators/${c.id}`, { method: "DELETE" });
      toast.info("Creator removed");
      load();
    } catch (err) {
      toast.error("Couldn't remove", { body: err.message });
    }
  }

  return (
    <AppShell eyebrow={workspace.name} title="Creators">
      {error && <p className="alert alert--error">{error}</p>}

      <section className="box">
        <div className="box__head"><h2 className="box__title">Add a creator</h2></div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <label className="field field--grow"><span>Name</span><input required maxLength={200} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="field"><span>Platform</span><input required maxLength={50} placeholder="Instagram" value={form.platform} onChange={(e) => setForm((f) => ({ ...f, platform: e.target.value }))} /></label>
            <label className="field"><span>Handle</span><input required maxLength={200} placeholder="@handle" value={form.handle} onChange={(e) => setForm((f) => ({ ...f, handle: e.target.value }))} /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Email</span><input type="email" maxLength={200} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></label>
            <label className="field"><span>Revenue share</span><input type="number" min={0} max={1} step={0.05} value={form.revenueShare} onChange={(e) => setForm((f) => ({ ...f, revenueShare: e.target.value }))} /></label>
            <label className="field"><span>Status</span><select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option></select></label>
            <button type="submit" className="btn-d" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Add creator"}</button>
          </div>
        </form>
      </section>

      <section className="box box--flush">
        <div className="box__bar"><h2 className="box__title">All creators</h2></div>
        {!data ? (
          <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /></div>
        ) : creators.length === 0 ? (
          <p className="empty">No creators yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Platform</th><th>Handle</th><th>Email</th><th>Share</th><th>Status</th><th /></tr></thead>
              <tbody>
                {creators.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td>
                    <td>{c.platform}</td>
                    <td className="mono-id">{c.handle}</td>
                    <td>{c.email || "—"}</td>
                    <td className="num">{Math.round(c.revenueShare * 100)}%</td>
                    <td><span className={`tone tone--${c.status === "active" ? "live" : c.status === "paused" ? "warning" : "inactive"}`}>{c.status}</span></td>
                    <td className="num"><button type="button" className="btn-q" onClick={() => remove(c)}>Remove</button></td>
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
