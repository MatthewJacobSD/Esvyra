import { useCallback, useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/useSession.js";

export default function Payouts() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [creators, setCreators] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ creatorId: "", amount: "", currency: "usd", description: "", status: "pending" });
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    Promise.all([
      api(`/workspaces/${workspace.id}/payouts`),
      api(`/workspaces/${workspace.id}/creators`),
    ]).then(([p, c]) => { setData(p.payouts); setCreators(c.creators); }).catch((err) => { setError(err.message); setData([]); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  if (meError) return <AppShell eyebrow="Payouts" title="Payouts"><p className="alert alert--error">{meError}</p></AppShell>;
  if (!account) return <AppShell eyebrow="Payouts" title="Payouts"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;
  if (!workspace) return <AppShell eyebrow="Payouts" title="Payouts"><div className="box"><p className="muted">Create a workspace first.</p></div></AppShell>;

  const payouts = data ?? [];

  async function submit(e) {
    e.preventDefault();
    setBusy("save");
    try {
      await api(`/workspaces/${workspace.id}/payouts`, { method: "POST", body: {
        creatorId: form.creatorId || null,
        amount: Number(form.amount),
        currency: form.currency,
        description: form.description.trim(),
        status: form.status,
      } });
      toast.success("Payout recorded");
      setForm({ creatorId: "", amount: "", currency: "usd", description: "", status: "pending" });
      load();
    } catch (err) {
      toast.error("Couldn't record the payout", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function remove(p) {
    const sure = await confirmAction({ title: "Delete this payout?", body: "This can't be undone.", action: "Delete", danger: true });
    if (!sure) return;
    try {
      await api(`/workspaces/${workspace.id}/payouts/${p.id}`, { method: "DELETE" });
      toast.info("Payout deleted");
      load();
    } catch (err) {
      toast.error("Couldn't delete", { body: err.message });
    }
  }

  const total = payouts.reduce((s, p) => s + (p.status !== "cancelled" ? p.amount : 0), 0);

  return (
    <AppShell eyebrow={workspace.name} title="Payouts">
      {error && <p className="alert alert--error">{error}</p>}

      <div className="grid-4">
        <section className="box kpi"><p className="kpi__label">Total recorded</p><p className="kpi__value">€{total.toLocaleString()}</p></section>
      </div>

      <section className="box">
        <div className="box__head"><h2 className="box__title">Record a payout</h2></div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <label className="field"><span>Creator</span>
              <select value={form.creatorId} onChange={(e) => setForm((f) => ({ ...f, creatorId: e.target.value }))}>
                <option value="">None</option>
                {creators.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Amount</span><input required type="number" min={0} step="0.01" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} /></label>
            <label className="field"><span>Currency</span><input maxLength={10} value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} /></label>
            <label className="field"><span>Status</span><select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}><option value="pending">Pending</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option></select></label>
          </div>
          <label className="field"><span>Description</span><input maxLength={500} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></label>
          <button type="submit" className="btn-d" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Record payout"}</button>
        </form>
      </section>

      <section className="box box--flush">
        <div className="box__bar"><h2 className="box__title">All payouts</h2></div>
        {!data ? (
          <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /></div>
        ) : payouts.length === 0 ? (
          <p className="empty">No payouts recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Creator</th><th>Amount</th><th>Status</th><th>Description</th><th>Date</th><th /></tr></thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td>{p.creator || "—"}</td>
                    <td className="num">{p.amount.toLocaleString()} {p.currency.toUpperCase()}</td>
                    <td><span className={`tone tone--${p.status === "paid" ? "live" : p.status === "pending" ? "warning" : "inactive"}`}>{p.status}</span></td>
                    <td>{p.description || "—"}</td>
                    <td className="mono-id">{new Date(p.createdAt).toLocaleDateString()}</td>
                    <td className="num"><button type="button" className="btn-q" onClick={() => remove(p)}>Delete</button></td>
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
