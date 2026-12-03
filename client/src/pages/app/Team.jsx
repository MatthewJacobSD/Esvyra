import { useCallback, useEffect, useMemo, useState } from "react";
import { ROLES, can, canManageRole, grantableRoles, roleName } from "@esvyra/shared/roles";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { refreshMe, useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { navigate } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";

const fmtDate = (v) => new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const fmtTime = (v) => new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function initials(name, email) {
  const src = (name || email || "?").trim();
  const parts = src.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function RoleTag({ role }) {
  return <span className={`role role--${role.toLowerCase()}`}>{roleName(role)}</span>;
}

function RoleSelect({ value, options, onChange, disabled, label }) {
  return (
    <select className="input input--sm" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={label}>
      {/* The current role stays listed even if you couldn't grant it. */}
      {!options.includes(value) && <option value={value}>{roleName(value)}</option>}
      {options.map((r) => (
        <option key={r} value={r}>{roleName(r)}</option>
      ))}
    </select>
  );
}

function InviteForm({ workspaceId, myRole, onDone }) {
  const options = grantableRoles(myRole);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(options.includes("MEMBER") ? "MEMBER" : options.at(-1));
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api(`/workspaces/${workspaceId}/invites`, { method: "POST", body: { email, role } });
      toast.success(res.member ? "Added to the team" : "Invite created", {
        body: res.member ? `${email} already had an account and joined as ${roleName(role)}.` : `${email} joins as ${roleName(role)} the first time they sign in.`,
      });
      setEmail("");
      onDone();
    } catch (err) {
      toast.error("Couldn't invite", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="invite" onSubmit={submit}>
      <label className="invite__field">
        <span className="label">Email</span>
        <input className="input" type="email" required placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="invite__role">
        <span className="label">Role</span>
        <RoleSelect value={role} options={options} onChange={setRole} label="Role for the invite" />
      </label>
      <button className="btn-d" disabled={busy}>{busy ? "Inviting…" : "Invite"}</button>
    </form>
  );
}

function MemberRow({ m, me, workspaceId, onChanged }) {
  const [busy, setBusy] = useState(false);
  const isMe = m.userId === me.userId;
  const manageable = !isMe && canManageRole(me.role, m.role);
  const options = grantableRoles(me.role);

  async function changeRole(role) {
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/members/${m.userId}`, { method: "PATCH", body: { role } });
      toast.success(`${m.name || m.email} is now ${roleName(role)}`);
      onChanged();
    } catch (err) {
      toast.error("Role not changed", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const who = m.name || m.email;
    const sure = await confirmAction(
      isMe
        ? { title: "Leave this workspace?", body: "You'll need a new invite to come back.", action: "Leave", danger: true }
        : { title: `Remove ${who}?`, body: "They lose access straight away. Their approved uploads stay in Drive.", action: "Remove", danger: true },
    );
    if (!sure) return;
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/members/${m.userId}`, { method: "DELETE" });
      if (isMe) {
        toast.info("You left the workspace");
        await refreshMe();
        navigate("/app/workspace");
        return;
      }
      toast.success(`${who} was removed`);
      onChanged();
    } catch (err) {
      toast.error(isMe ? "Couldn't leave" : "Couldn't remove", { body: err.message });
      setBusy(false);
    }
  }

  return (
    <tr>
      <td>
        <span className="person">
          <span className="person__mark" aria-hidden="true">{initials(m.name, m.email)}</span>
          <span className="person__text">
            <strong>{m.name || m.email}{isMe && <em> (you)</em>}</strong>
            <small>{m.email}</small>
          </span>
        </span>
      </td>
      <td>
        {manageable ? (
          <RoleSelect value={m.role} options={options} onChange={changeRole} disabled={busy} label={`Role for ${m.name || m.email}`} />
        ) : (
          <RoleTag role={m.role} />
        )}
      </td>
      <td className="mono-id">{fmtDate(m.joinedAt)}</td>
      <td className="num">
        {(manageable || (isMe && m.role !== "CEO")) && (
          <button type="button" className="btn-q" onClick={remove} disabled={busy}>
            {isMe ? "Leave" : "Remove"}
          </button>
        )}
      </td>
    </tr>
  );
}

function InviteRow({ inv, me, workspaceId, onChanged }) {
  const [busy, setBusy] = useState(false);
  const manageable = canManageRole(me.role, inv.role);
  async function run(method, body, okText) {
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/invites/${inv.id}`, { method, body });
      toast.success(okText);
      onChanged();
    } catch (err) {
      toast.error("Invite not changed", { body: err.message });
      setBusy(false);
    }
  }
  return (
    <tr className="is-pending">
      <td>
        <span className="person">
          <span className="person__mark person__mark--ghost" aria-hidden="true">@</span>
          <span className="person__text">
            <strong>{inv.email}</strong>
            <small>Invited{inv.invitedBy ? ` by ${inv.invitedBy}` : ""} · waiting for first sign-in</small>
          </span>
        </span>
      </td>
      <td>
        {manageable ? (
          <RoleSelect value={inv.role} options={grantableRoles(me.role)} disabled={busy} label={`Role for ${inv.email}`}
            onChange={(role) => run("PATCH", { role }, `Invite changed to ${roleName(role)}`)} />
        ) : (
          <RoleTag role={inv.role} />
        )}
      </td>
      <td className="mono-id">{fmtDate(inv.createdAt)}</td>
      <td className="num">
        {manageable && (
          <button type="button" className="btn-q" disabled={busy} onClick={() => run("DELETE", undefined, `Invite for ${inv.email} cancelled`)}>
            Cancel
          </button>
        )}
      </td>
    </tr>
  );
}

const ACTIONS = {
  "member.added": (e) => <>added <b>{e.target}</b> as {roleName(e.detail?.role)}</>,
  "member.removed": (e) => <>removed <b>{e.target}</b></>,
  "member.left": () => <>left the workspace</>,
  "member.role_changed": (e) => <>changed <b>{e.target}</b> from {roleName(e.detail?.from)} to {roleName(e.detail?.to)}</>,
  "invite.created": (e) => <>invited <b>{e.target}</b> as {roleName(e.detail?.role)}</>,
  "invite.role_changed": (e) => <>changed the invite for <b>{e.target}</b> to {roleName(e.detail?.to)}</>,
  "invite.cancelled": (e) => <>cancelled the invite for <b>{e.target}</b></>,
  "invite.accepted": (e) => <>joined as {roleName(e.detail?.role)}</>,
  "workspace.transferred": (e) => <>made <b>{e.target}</b> CEO</>,
  "workspace.renamed": (e) => <>renamed the workspace to <b>{e.detail?.to}</b></>,
  "drive.connected": (e) => <>connected Google Drive (<b>{e.target}</b>)</>,
  "drive.disconnected": () => <>disconnected Google Drive</>,
  "submission.approved": (e) => <>approved <b>{e.target}</b> into Drive</>,
  "submission.rejected": (e) => <>sent back <b>{e.target}</b></>,
  "submission.deleted": (e) => <>removed the upload <b>{e.target}</b></>,
};

function AuditLog({ workspaceId }) {
  const [events, setEvents] = useState(null);
  useEffect(() => {
    api(`/workspaces/${workspaceId}/audit`).then((r) => setEvents(r.events)).catch((err) => toast.error("Couldn't load the log", { body: err.message }));
  }, [workspaceId]);
  if (!events) return <div className="pad"><Skeleton h={14} w="60%" /><Skeleton h={14} w="45%" style={{ marginTop: 12 }} /></div>;
  if (!events.length) return <p className="empty">Nothing yet. Role changes, invites and reviews show up here.</p>;
  return (
    <ol className="log">
      {events.map((e) => (
        <li key={e.id}>
          <time className="mono-id">{fmtTime(e.createdAt)}</time>
          <p><strong>{e.actor}</strong> {(ACTIONS[e.action] ?? (() => e.action))(e)}</p>
        </li>
      ))}
    </ol>
  );
}

function RoleLadder({ myRole }) {
  return (
    <ol className="ladder">
      {ROLES.map((r) => (
        <li key={r.id} className={r.id === myRole ? "is-me" : ""}>
          <span className="ladder__rank mono-id">{r.rank}</span>
          <div>
            <p className="ladder__name"><RoleTag role={r.id} />{r.id === myRole && <span className="mono-id">your role</span>}</p>
            <p className="ladder__text">{r.summary}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Transfer({ workspaceId, members, me, onDone }) {
  const others = members.filter((m) => m.userId !== me.userId);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  if (!others.length) return <p className="muted small">Add someone to the team before you can hand over ownership.</p>;
  async function go() {
    const m = others.find((o) => o.userId === target);
    if (!m) return;
    const sure = await confirmAction({
      title: `Make ${m.name || m.email} the CEO?`,
      body: "You'll become Co-CEO. Only the new CEO can hand ownership back.",
      action: "Transfer ownership",
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/transfer`, { method: "POST", body: { userId: target } });
      toast.success(`${m.name || m.email} is now CEO`);
      await refreshMe();
      onDone();
    } catch (err) {
      toast.error("Ownership not transferred", { body: err.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="row-form">
      <select className="input" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="New CEO">
        <option value="">Choose a member…</option>
        {others.map((m) => <option key={m.userId} value={m.userId}>{m.name || m.email} · {roleName(m.role)}</option>)}
      </select>
      <button type="button" className="btn-g btn-danger" disabled={!target || busy} onClick={go}>Transfer ownership</button>
    </div>
  );
}

export default function Team() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("members");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/members`).then(setData).catch((err) => { setError(err.message); setData({ members: [], invites: [], me: null }); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  const me = data?.me;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const order = Object.fromEntries(ROLES.map((r) => [r.id, r.rank]));
    return (data?.members ?? [])
      .filter((m) => !q || `${m.name} ${m.email}`.toLowerCase().includes(q))
      .sort((a, b) => order[b.role] - order[a.role] || (a.name || a.email).localeCompare(b.name || b.email));
  }, [data, query]);

  const counts = useMemo(() => {
    const c = {};
    for (const m of data?.members ?? []) c[m.role] = (c[m.role] ?? 0) + 1;
    return c;
  }, [data]);

  if (meError) {
    return (
      <AppShell eyebrow="Team" title="Team">
        <p className="alert alert--error">{meError}</p>
      </AppShell>
    );
  }
  if (!account) {
    return (
      <AppShell eyebrow="Team" title="Team">
        <div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div>
      </AppShell>
    );
  }
  if (!workspace) {
    return (
      <AppShell eyebrow="Team" title="Team">
        <div className="box"><p className="muted">Create a workspace first, then invite your team.</p></div>
      </AppShell>
    );
  }

  return (
    <AppShell eyebrow={workspace?.name ?? "Team"} title="Team and roles">
      {error && <p className="alert alert--error">{error}</p>}

      <div className="stat-strip">
        {ROLES.map((r) => (
          <div key={r.id}>
            <span className="label">{r.name}</span>
            <strong>{data ? counts[r.id] ?? 0 : "–"}</strong>
          </div>
        ))}
        <div>
          <span className="label">Pending invites</span>
          <strong>{data ? data.invites.length : "–"}</strong>
        </div>
      </div>

      {me && can(me.role, "members.invite") && (
        <section className="box">
          <div className="box__head">
            <div>
              <h2 className="box__title">Invite people</h2>
              <p className="box__sub">You can hand out roles below {roleName(me.role)}. People without an account join when they first sign in with this email.</p>
            </div>
          </div>
          <InviteForm workspaceId={workspace.id} myRole={me.role} onDone={load} />
        </section>
      )}

      <div className="split">
        <section className="box box--flush">
          <div className="box__bar">
            <div className="seg" role="tablist" aria-label="Team views">
              <button type="button" role="tab" aria-selected={tab === "members"} className={tab === "members" ? "is-active" : ""} onClick={() => setTab("members")}>
                Members
              </button>
              {me && can(me.role, "audit.view") && (
                <button type="button" role="tab" aria-selected={tab === "log"} className={tab === "log" ? "is-active" : ""} onClick={() => setTab("log")}>
                  Activity log
                </button>
              )}
            </div>
            {tab === "members" && (
              <input className="input input--sm" type="search" placeholder="Filter by name or email" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter members" />
            )}
          </div>

          {tab === "log" ? (
            <AuditLog workspaceId={workspace.id} />
          ) : !data ? (
            <div className="pad"><Skeleton h={16} w="70%" /><Skeleton h={16} w="60%" style={{ marginTop: 14 }} /><Skeleton h={16} w="65%" style={{ marginTop: 14 }} /></div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Person</th><th>Role</th><th>Joined</th><th className="num"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {rows.map((m) => <MemberRow key={m.userId} m={m} me={me} workspaceId={workspace.id} onChanged={load} />)}
                  {!query && data.invites.map((inv) => <InviteRow key={inv.id} inv={inv} me={me} workspaceId={workspace.id} onChanged={load} />)}
                </tbody>
              </table>
              {rows.length === 0 && !query && data.invites.length === 0 && (
                <p className="empty">No one on the team yet. Invite your first teammate above.</p>
              )}
              {rows.length === 0 && query && <p className="empty">No one matches “{query}”.</p>}
            </div>
          )}
        </section>

        <aside className="stack">
          <section className="box">
            <h2 className="box__title">How roles work</h2>
            <p className="box__sub">Each role can manage only the roles below it.</p>
            <RoleLadder myRole={me?.role} />
          </section>
          {me?.role === "CEO" && (
            <section className="box box--danger">
              <h2 className="box__title">Hand over ownership</h2>
              <p className="box__sub">The new CEO takes billing and every role. You stay on as Co-CEO.</p>
              <Transfer workspaceId={workspace.id} members={data?.members ?? []} me={me} onDone={load} />
            </section>
          )}
        </aside>
      </div>
    </AppShell>
  );
}
