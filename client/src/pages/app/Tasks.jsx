import { useCallback, useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/useSession.js";

const PRIORITIES = ["low", "medium", "high"];
const STATUSES = ["pending", "in_progress", "blocked", "done"];
const STATUS_LABEL = { pending: "Pending", in_progress: "In progress", blocked: "Blocked", done: "Done" };

export default function Tasks() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [tasks, setTasks] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ title: "", description: "", campaignId: "", assignedTo: "", dueDate: "", priority: "medium", status: "pending" });
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    setError("");
    Promise.all([
      api(`/workspaces/${workspace.id}/tasks`),
      api(`/workspaces/${workspace.id}/campaigns`),
      api(`/workspaces/${workspace.id}/members`),
    ]).then(([t, c, m]) => {
      setTasks(t.tasks);
      setCampaigns(c.campaigns);
      setMembers(m.members ?? []);
    }).catch((err) => { setError(err.message); setTasks([]); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  if (meError) return <AppShell eyebrow="Tasks" title="Tasks"><p className="alert alert--error">{meError}</p></AppShell>;
  if (!account) return <AppShell eyebrow="Tasks" title="Tasks"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;
  if (!workspace) return <AppShell eyebrow="Tasks" title="Tasks"><div className="box"><p className="muted">Create a workspace first.</p></div></AppShell>;

  async function submit(e) {
    e.preventDefault();
    if (!form.title.trim()) return toast.error("Title is required");
    setBusy("save");
    try {
      await api(`/workspaces/${workspace.id}/tasks`, { method: "POST", body: {
        title: form.title.trim(),
        description: form.description.trim(),
        campaignId: form.campaignId || null,
        assignedTo: form.assignedTo || null,
        dueDate: form.dueDate || null,
        priority: form.priority,
        status: form.status,
      } });
      toast.success("Task created");
      setForm({ title: "", description: "", campaignId: "", assignedTo: "", dueDate: "", priority: "medium", status: "pending" });
      load();
    } catch (err) {
      toast.error("Couldn't create the task", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function setStatus(t, status) {
    try {
      await api(`/workspaces/${workspace.id}/tasks/${t.id}`, { method: "PATCH", body: { status } });
      load();
    } catch (err) {
      toast.error("Couldn't update", { body: err.message });
    }
  }

  async function remove(t) {
    const sure = await confirmAction({ title: `Delete “${t.title}”?`, body: "This can't be undone.", action: "Delete", danger: true });
    if (!sure) return;
    try {
      await api(`/workspaces/${workspace.id}/tasks/${t.id}`, { method: "DELETE" });
      toast.info("Task deleted");
      load();
    } catch (err) {
      toast.error("Couldn't delete", { body: err.message });
    }
  }

  const list = tasks ?? [];

  return (
    <AppShell eyebrow={workspace.name} title="Tasks">
      {error && <p className="alert alert--error">{error}</p>}

      <section className="box">
        <div className="box__head"><h2 className="box__title">New task</h2></div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <label className="field field--grow">
              <span>Title</span>
              <input required maxLength={200} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            </label>
            <label className="field">
              <span>Campaign</span>
              <select value={form.campaignId} onChange={(e) => setForm((f) => ({ ...f, campaignId: e.target.value }))}>
                <option value="">None</option>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Assign to</span>
              <select value={form.assignedTo} onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}>
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.name || m.email}</option>)}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Description</span>
            <textarea rows={2} maxLength={5000} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </label>
          <div className="form-row">
            <label className="field">
              <span>Due</span>
              <input type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
            </label>
            <label className="field">
              <span>Priority</span>
              <select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Status</span>
              <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </label>
            <button type="submit" className="btn-d" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Add task"}</button>
          </div>
        </form>
      </section>

      <section className="box box--flush">
        <div className="box__bar"><h2 className="box__title">All tasks</h2></div>
        {!tasks ? (
          <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /></div>
        ) : list.length === 0 ? (
          <p className="empty">No tasks yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Title</th><th>Campaign</th><th>Assigned</th><th>Due</th><th>Priority</th><th>Status</th><th /></tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.title}</strong>{t.description && <small className="muted"> · {t.description.slice(0, 60)}</small>}</td>
                    <td>{t.campaign || "—"}</td>
                    <td>{t.assignedTo?.name || "—"}</td>
                    <td className="mono-id">{t.dueDate ? new Date(t.dueDate).toLocaleDateString() : "—"}</td>
                    <td>{t.priority}</td>
                    <td>
                      <select value={t.status} onChange={(e) => setStatus(t, e.target.value)}>
                        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    </td>
                    <td className="num"><button type="button" className="btn-q" onClick={() => remove(t)}>Delete</button></td>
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
