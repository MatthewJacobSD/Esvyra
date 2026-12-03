import { useCallback, useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/useSession.js";

const STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "ARCHIVED"];
const STATUS_LABEL = { DRAFT: "Draft", ACTIVE: "Active", COMPLETED: "Completed", ARCHIVED: "Archived" };

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";
}

export default function Campaigns() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ name: "", brief: "", clientName: "", budget: "", startDate: "", endDate: "", status: "DRAFT" });
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/campaigns`).then(setData).catch((err) => { setError(err.message); setData({ campaigns: [] }); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  if (meError) {
    return <AppShell eyebrow="Campaigns" title="Campaigns"><p className="alert alert--error">{meError}</p></AppShell>;
  }
  if (!account) {
    return <AppShell eyebrow="Campaigns" title="Campaigns"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;
  }
  if (!workspace) {
    return <AppShell eyebrow="Campaigns" title="Campaigns"><div className="box"><p className="muted">Create a workspace first.</p></div></AppShell>;
  }

  const campaigns = data?.campaigns ?? [];

  async function submit(e) {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Name is required");
    setBusy("save");
    try {
      const body = {
        name: form.name.trim(),
        brief: form.brief.trim(),
        clientName: form.clientName.trim(),
        budget: form.budget === "" ? 0 : Number(form.budget),
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        status: form.status,
      };
      if (editing) await api(`/workspaces/${workspace.id}/campaigns/${editing}`, { method: "PATCH", body });
      else await api(`/workspaces/${workspace.id}/campaigns`, { method: "POST", body });
      toast.success(editing ? "Campaign updated" : "Campaign created");
      setForm({ name: "", brief: "", clientName: "", budget: "", startDate: "", endDate: "", status: "DRAFT" });
      setEditing(null);
      load();
    } catch (err) {
      toast.error("Couldn't save the campaign", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  function startEdit(c) {
    setEditing(c.id);
    setForm({
      name: c.name,
      brief: c.brief ?? "",
      clientName: c.clientName ?? "",
      budget: c.budget ? String(c.budget) : "",
      startDate: c.startDate ? c.startDate.slice(0, 10) : "",
      endDate: c.endDate ? c.endDate.slice(0, 10) : "",
      status: c.status,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function remove(c) {
    const sure = await confirmAction({ title: `Delete “${c.name}”?`, body: "Its uploads stay in Drive but are no longer linked to this campaign.", action: "Delete", danger: true });
    if (!sure) return;
    try {
      await api(`/workspaces/${workspace.id}/campaigns/${c.id}`, { method: "DELETE" });
      toast.info("Campaign deleted");
      load();
    } catch (err) {
      toast.error("Couldn't delete", { body: err.message });
    }
  }

  return (
    <AppShell eyebrow={workspace.name} title="Campaigns" actions={<button type="button" className="btn-d" onClick={() => { setEditing(null); setForm({ name: "", brief: "", clientName: "", budget: "", startDate: "", endDate: "", status: "DRAFT" }); }}><Icon name="plus" size={16} /> New campaign</button>}>
      {error && <p className="alert alert--error">{error}</p>}

      <section className="box">
        <div className="box__head"><h2 className="box__title">{editing ? "Edit campaign" : "New campaign"}</h2></div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <label className="field field--grow">
              <span>Name</span>
              <input required maxLength={200} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </label>
            <label className="field">
              <span>Client</span>
              <input maxLength={200} value={form.clientName} onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))} />
            </label>
          </div>
          <label className="field">
            <span>Brief</span>
            <textarea rows={3} maxLength={5000} value={form.brief} onChange={(e) => setForm((f) => ({ ...f, brief: e.target.value }))} />
          </label>
          <div className="form-row">
            <label className="field">
              <span>Budget</span>
              <input type="number" min={0} value={form.budget} onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))} />
            </label>
            <label className="field">
              <span>Start</span>
              <input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} />
            </label>
            <label className="field">
              <span>End</span>
              <input type="date" value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} />
            </label>
            <label className="field">
              <span>Status</span>
              <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </label>
          </div>
          <div className="row-form">
            <button type="submit" className="btn-d" disabled={busy === "save"}>{busy === "save" ? "Saving…" : editing ? "Save changes" : "Create campaign"}</button>
            {editing && <button type="button" className="btn-g" onClick={() => { setEditing(null); setForm({ name: "", brief: "", clientName: "", budget: "", startDate: "", endDate: "", status: "DRAFT" }); }}>Cancel</button>}
          </div>
        </form>
      </section>

      <section className="box box--flush">
        <div className="box__bar"><h2 className="box__title">All campaigns</h2></div>
        {!data ? (
          <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /></div>
        ) : campaigns.length === 0 ? (
          <p className="empty">No campaigns yet. Create one above.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Client</th><th>Status</th><th className="num">Budget</th><th>Dates</th><th className="num">Uploads</th><th /></tr></thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong>{c.brief && <small className="muted"> · {c.brief.slice(0, 60)}</small>}</td>
                    <td>{c.clientName || "—"}</td>
                    <td><span className="pill">{STATUS_LABEL[c.status]}</span></td>
                    <td className="num">{c.budget ? `€${c.budget.toLocaleString()}` : "—"}</td>
                    <td className="mono-id">{formatDate(c.startDate)} → {formatDate(c.endDate)}</td>
                    <td className="num">{c.submissions}</td>
                    <td className="num">
                      <button type="button" className="btn-q" onClick={() => startEdit(c)}>Edit</button>
                      <button type="button" className="btn-q" onClick={() => remove(c)}>Delete</button>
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
