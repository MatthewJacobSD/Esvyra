import { useCallback, useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/useSession.js";

export default function Devices() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", platform: "", serial: "" });
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/devices`).then(setData).catch((err) => { setError(err.message); setData({ devices: [] }); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  if (meError) return <AppShell eyebrow="Devices" title="Devices"><p className="alert alert--error">{meError}</p></AppShell>;
  if (!account) return <AppShell eyebrow="Devices" title="Devices"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;
  if (!workspace) return <AppShell eyebrow="Devices" title="Devices"><div className="box"><p className="muted">Create a workspace first.</p></div></AppShell>;

  const devices = data?.devices ?? [];

  async function submit(e) {
    e.preventDefault();
    setBusy("save");
    try {
      await api(`/workspaces/${workspace.id}/devices`, { method: "POST", body: { name: form.name.trim(), platform: form.platform.trim(), serial: form.serial.trim() } });
      toast.success("Device registered");
      setForm({ name: "", platform: "", serial: "" });
      load();
    } catch (err) {
      toast.error("Couldn't register", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function heartbeat(d) {
    try {
      await api(`/workspaces/${workspace.id}/devices/${d.id}/heartbeat`, { method: "POST" });
      toast.success(`${d.name} is online`);
      load();
    } catch (err) {
      toast.error("Heartbeat failed", { body: err.message });
    }
  }

  async function remove(d) {
    if (!window.confirm(`Remove “${d.name}”?`)) return;
    try {
      await api(`/workspaces/${workspace.id}/devices/${d.id}`, { method: "DELETE" });
      toast.info("Device removed");
      load();
    } catch (err) {
      toast.error("Couldn't remove", { body: err.message });
    }
  }

  return (
    <AppShell eyebrow={workspace.name} title="Devices">
      {error && <p className="alert alert--error">{error}</p>}

      <section className="box">
        <div className="box__head"><h2 className="box__title">Register a device</h2></div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <label className="field field--grow"><span>Name</span><input required maxLength={200} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="field"><span>Platform</span><input required maxLength={50} placeholder="Android" value={form.platform} onChange={(e) => setForm((f) => ({ ...f, platform: e.target.value }))} /></label>
            <label className="field"><span>Serial</span><input maxLength={200} value={form.serial} onChange={(e) => setForm((f) => ({ ...f, serial: e.target.value }))} /></label>
            <button type="submit" className="btn-d" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Register"}</button>
          </div>
        </form>
      </section>

      <section className="box box--flush">
        <div className="box__bar"><h2 className="box__title">All devices</h2></div>
        {!data ? (
          <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /></div>
        ) : devices.length === 0 ? (
          <p className="empty">No devices registered yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Platform</th><th>Serial</th><th>Status</th><th>Last seen</th><th /></tr></thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <td><strong>{d.name}</strong></td>
                    <td>{d.platform}</td>
                    <td className="mono-id">{d.serial || "—"}</td>
                    <td><span className={`tone tone--${d.status === "online" ? "live" : d.status === "busy" ? "warning" : "inactive"}`}>{d.status}</span></td>
                    <td className="mono-id">{d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : "—"}</td>
                    <td className="num">
                      <button type="button" className="btn-q" onClick={() => heartbeat(d)}>Heartbeat</button>
                      <button type="button" className="btn-q" onClick={() => remove(d)}>Remove</button>
                    </td>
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
