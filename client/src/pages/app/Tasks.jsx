import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { can, rankOf, ROLES, roleName } from "@esvyra/shared/roles";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import Select from "../../components/app/Select.jsx";
import DatePicker from "../../components/app/DatePicker.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import Avatar from "../../components/Avatar.jsx";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { connectRealtime } from "../../lib/realtime.js";
import { useSession } from "../../lib/useSession.js";
import "./Tasks.css";

const COLUMNS = [
  { id: "pending", label: "To do", hint: "Assigned or open to pick" },
  { id: "in_progress", label: "In progress", hint: "Being worked on" },
  { id: "review", label: "In review", hint: "Waiting for sign-off" },
  { id: "done", label: "Done", hint: "Signed off" },
];
const PRIORITY = { high: "High", medium: "Medium", low: "Low" };
const dueFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

function dueState(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d - today) / 86_400_000);
  if (diff < 0) return { tone: "bad", label: `${dueFmt.format(d)} · overdue` };
  if (diff === 0) return { tone: "warn", label: "Due today" };
  if (diff === 1) return { tone: "warn", label: "Due tomorrow" };
  return { tone: "muted", label: dueFmt.format(d) };
}

// Mirrors the server's rules so buttons only show when they'll work.
function rights(task, me, myRole, roles) {
  const isAssignee = task.assignedTo?.id === me;
  const isCreator = task.createdBy?.id === me;
  const manageAll = can(myRole, "tasks.manageAll");
  const assigneeRole = task.assignedTo ? roles.get(task.assignedTo.id) : null;
  const above = assigneeRole ? rankOf(myRole) > rankOf(assigneeRole) : can(myRole, "tasks.create");
  const editor = manageAll || isCreator;
  // The task's minimum role is a hard floor for everything that changes it.
  const floor = rankOf(myRole) >= rankOf(task.minRole);
  return {
    floor,
    pick: !task.assignedTo && floor,
    drop: isAssignee && (task.selfAssigned || manageAll),
    move: (to) => floor && (to === "done" || task.status === "done" ? editor || above : isAssignee || editor || above),
    flag: floor && Boolean(task.assignedTo) && (isAssignee || editor || above),
    edit: editor,
    reassign: editor || above,
  };
}

function TaskDialog({ task, members, me, myRole, onClose, onSaved }) {
  const ref = useRef(null);
  const editing = Boolean(task?.id);
  const [form, setForm] = useState(() => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    assignedTo: task?.assignedTo?.id ?? "",
    minRole: task?.minRole ?? "MEMBER",
    priority: task?.priority ?? "medium",
    dueDate: task?.dueDate ? task.dueDate.slice(0, 10) : "",
  }));
  const [busy, setBusy] = useState(false);
  useEffect(() => ref.current?.showModal(), []);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v?.target ? v.target.value : v }));

  // You can hand work to yourself or anyone ranked below you (Managers+ to anyone).
  // Only people at or above the task's minimum role can hold it.
  const assignable = members.filter((m) => (m.userId === me || rankOf(m.role) < rankOf(myRole)) && rankOf(m.role) >= rankOf(form.minRole));
  const roleOptions = [...ROLES].reverse().filter((r) => rankOf(r.id) <= rankOf(myRole)).map((r) => ({ value: r.id, label: r.id === "CEO" ? "CEO only" : `${roleName(r.id)} and above` }));
  const assignOptions = [
    { value: "", label: "Open: anyone can pick it", hint: "Shows on the board for people to claim" },
    ...assignable.map((m) => ({ value: m.userId, label: m.userId === me ? `${m.name || m.email} (you)` : m.name || m.email, hint: roleName(m.role) })),
  ];

  async function save(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    try {
      const body = { ...form, title: form.title.trim(), assignedTo: form.assignedTo || null, dueDate: form.dueDate || null };
      const r = editing
        ? await api(`/workspaces/${task.workspaceId}/tasks/${task.id}`, { method: "PATCH", body })
        : await api(`/workspaces/${task.workspaceId}/tasks`, { method: "POST", body });
      toast.success(editing ? "Task saved" : form.assignedTo ? "Task assigned" : "Task added to the board");
      onSaved(r.task);
      ref.current?.close();
    } catch (err) {
      toast.error("Couldn't save the task", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dlg dlg--md" onClose={onClose} aria-labelledby="task-dlg-title">
      <form className="dlg__body" onSubmit={save}>
        <h2 id="task-dlg-title" className="dlg__title">{editing ? "Edit task" : "New task"}</h2>
        <label className="field">
          <span className="label">Title</span>
          <input className="input" value={form.title} onChange={set("title")} maxLength={200} required autoFocus placeholder="Edit 12 reels for Mila's June drop" />
        </label>
        <label className="field">
          <span className="label">Details</span>
          <textarea className="input" rows={4} value={form.description} onChange={set("description")} maxLength={5000} placeholder="Links, specs, what done looks like" />
        </label>
        <div className="field-row">
          <div className="field">
            <span className="label" id="t-assign">Assign to</span>
            <Select ariaLabel="Assign to" value={form.assignedTo} onChange={set("assignedTo")} options={assignOptions} searchable={assignOptions.length > 8} />
          </div>
          <div className="field">
            <span className="label">Who can work on it</span>
            <Select
              ariaLabel="Lowest role that can pick up and move this task"
              value={form.minRole}
              onChange={(v) => setForm((f) => ({ ...f, minRole: v, assignedTo: f.assignedTo && rankOf(members.find((m) => m.userId === f.assignedTo)?.role) < rankOf(v) ? "" : f.assignedTo }))}
              options={roleOptions}
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <span className="label">Priority</span>
            <Select ariaLabel="Priority" value={form.priority} onChange={set("priority")} options={["high", "medium", "low"].map((p) => ({ value: p, label: PRIORITY[p], icon: <span className={`prio-dot prio-dot--${p}`} /> }))} />
          </div>
          <div className="field">
            <span className="label">Due</span>
            <DatePicker ariaLabel="Due date" value={form.dueDate} onChange={set("dueDate")} placeholder="No due date" />
          </div>
        </div>
        <div className="dlg__actions">
          <button type="button" className="btn-g" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn-d" disabled={busy || !form.title.trim()}>{busy ? "Saving…" : editing ? "Save" : "Create task"}</button>
        </div>
      </form>
    </dialog>
  );
}

function Card({ task, r, meId, onPick, onDrop, onMove, onEdit, onDelete, onFlag, onSupport, dragging, setDragging }) {
  const due = task.status !== "done" ? dueState(task.dueDate) : null;
  const next = COLUMNS.filter((c) => c.id !== task.status && r.move(c.id));
  return (
    <article
      className={`tcard prio--${task.priority}${dragging === task.id ? " is-dragging" : ""}${task.blockedReason ? " is-blocked" : ""}`}
      draggable={next.length > 0}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", task.id);
        e.dataTransfer.effectAllowed = "move";
        setDragging(task.id);
      }}
      onDragEnd={() => setDragging(null)}
      aria-disabled={!r.floor || undefined}
    >
      <div className="tcard__top">
        <span className={`prio prio--${task.priority}`}>{PRIORITY[task.priority]}</span>
        {task.minRole !== "MEMBER" && (
          <span className={`tcard__min${r.floor ? "" : " is-locked"}`} title={r.floor ? `${roleName(task.minRole)} and above can work on this` : `Only ${roleName(task.minRole)} and above can move this`}>
            {!r.floor && <Icon name="lock" size={11} />}
            {task.minRole === "CEO" ? "CEO only" : `${roleName(task.minRole)}+`}
          </span>
        )}
        {r.edit && (
          <span className="tcard__tools">
            <button type="button" className="btn-q" onClick={() => onEdit(task)} aria-label={`Edit ${task.title}`}>Edit</button>
            <button type="button" className="btn-q" onClick={() => onDelete(task)} aria-label={`Delete ${task.title}`}><Icon name="trash" size={13} /></button>
          </span>
        )}
      </div>
      <h3 className="tcard__title">{task.title}</h3>
      {task.description && <p className="tcard__desc">{task.description}</p>}
      {task.blockedReason && <p className="tcard__blocked"><strong>Blocked:</strong> {task.blockedReason}</p>}
      {task.support && task.status !== "done" && (
        <p className="tcard__support">
          <span className="tcard__support-dot" aria-hidden="true" />
          {task.support.byId === meId ? "You asked for support" : "Asked for support"}
        </p>
      )}
      {task.status === "review" && r.move("done") && (
        <label className="tcheck">
          <input type="checkbox" checked={false} onChange={() => onMove(task, "done")} />
          <span className="tcheck__box" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          <span className="tcheck__text">Reviewed <small>moves it to Done</small></span>
        </label>
      )}
      <div className="tcard__foot">
        {task.assignedTo ? (
          <span className="tcard__who" title={`${task.assignedTo.name}${task.selfAssigned ? " picked this" : ""}`}>
            <Avatar name={task.assignedTo.name} size={22} src="" />
            <span>{task.assignedTo.name}</span>
          </span>
        ) : (
          <span className="tcard__open">Open</span>
        )}
        {due && <span className={`tcard__due is-${due.tone}`}>{due.label}</span>}
      </div>
      {r.flag && task.status !== "done" && (
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(task.support)}
          className={`tsupport${task.support ? " is-on" : ""}`}
          onClick={() => onSupport(task, !task.support)}
        >
          <span className="tsupport__radio" aria-hidden="true" />
          <span>{task.support ? "Support requested" : "Need support"}</span>
          <small>{task.support ? "Mentors+ were alerted" : "Alerts Mentors and above"}</small>
        </button>
      )}
      {(r.pick || r.drop || next.length > 0) && (
        <div className="tcard__actions">
          {r.pick && <button type="button" className="btn-d btn-sm" onClick={() => onPick(task)}>Pick up</button>}
          {r.drop && task.status !== "done" && <button type="button" className="btn-q" onClick={() => onDrop(task)}>Drop</button>}
          {r.flag && task.status !== "done" && (
            <button type="button" className="btn-q" onClick={() => onFlag(task)}>{task.blockedReason ? "Unblock" : "Flag blocked"}</button>
          )}
          {next.length > 0 && (
            <Select
              size="sm"
              ariaLabel={`Move ${task.title}`}
              value=""
              placeholder="Move to…"
              align="end"
              onChange={(to) => onMove(task, to)}
              options={next.map((c) => ({ value: c.id, label: c.label }))}
            />
          )}
        </div>
      )}
    </article>
  );
}

export default function Tasks() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const meId = account?.user?.id;
  const myRole = workspace?.role;
  const [tasks, setTasks] = useState(null);
  const [members, setMembers] = useState([]);
  const [view, setView] = useState("all");
  const [dialog, setDialog] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  // Read inside the realtime handler, which is set up once per workspace.
  const meIdRef = useRef(meId);
  const roleRef = useRef(myRole);
  meIdRef.current = meId;
  roleRef.current = myRole;

  // Clear drag state however a drag ends (drop outside, Escape, card re-mounted).
  useEffect(() => {
    const end = () => {
      setDragging(null);
      setOver(null);
    };
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragend", end);
      window.removeEventListener("drop", end);
    };
  }, []);

  const load = useCallback(() => {
    if (!workspace) return;
    Promise.all([api(`/workspaces/${workspace.id}/tasks`), api(`/workspaces/${workspace.id}/members`)])
      .then(([t, m]) => {
        setTasks(t.tasks);
        setMembers(m.members ?? []);
      })
      .catch((err) => {
        toast.error("Couldn't load tasks", { body: err.message });
        setTasks([]);
      });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  // Other people's changes arrive live.
  useEffect(() => {
    if (!workspace) return;
    return connectRealtime((msg) => {
      if (msg.type === "task.changed") upsert(msg.payload.task);
      if (msg.type === "task.deleted") setTasks((ts) => ts?.filter((t) => t.id !== msg.payload.id));
      if (msg.type === "task.support" && msg.payload.by?.id !== meIdRef.current && rankOf(roleRef.current) >= rankOf("MENTOR")) {
        toast.info(`${msg.payload.by?.name ?? "Someone"} needs support`, { body: `On “${msg.payload.title}”. Check in on the task board.` });
      }
    });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const roles = useMemo(() => new Map(members.map((m) => [m.userId, m.role])), [members]);

  function upsert(task) {
    setTasks((ts) => {
      if (!ts) return ts;
      return ts.some((t) => t.id === task.id) ? ts.map((t) => (t.id === task.id ? task : t)) : [task, ...ts];
    });
  }

  async function act(task, path, body, method = "POST", ok) {
    try {
      const r = await api(`/workspaces/${workspace.id}/tasks/${task.id}${path}`, { method, body });
      upsert(r.task);
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error("That didn't work", { body: err.message });
      load();
    }
  }

  const onPick = (t) => act(t, "/pick", undefined, "POST", "It's yours. Move it to In progress when you start.");
  const onDrop = (t) => act(t, "/drop", undefined, "POST", "Task is back on the board");
  const onMove = (t, status) => {
    upsert({ ...t, status });
    act(t, "", { status }, "PATCH", status === "done" ? "Signed off" : undefined);
  };
  const onSupport = (t, on) => {
    upsert({ ...t, support: on ? { at: new Date().toISOString(), byId: meId } : null });
    act(t, "", { needsSupport: on }, "PATCH", on ? "Mentors and above have been alerted" : "Support request closed");
  };
  const onFlag = async (t) => {
    if (t.blockedReason) return act(t, "", { blockedReason: "" }, "PATCH", "Unblocked");
    const reason = await confirmAction({ title: "What's blocking it?", body: "Your lead sees this on the card.", action: "Flag", input: { label: "Reason", placeholder: "Waiting for the raw footage" } });
    if (reason) act(t, "", { blockedReason: typeof reason === "string" ? reason : "Blocked" }, "PATCH", "Flagged");
  };
  const onDelete = async (t) => {
    if (!(await confirmAction({ title: `Delete “${t.title}”?`, body: "This removes it from the board for everyone.", action: "Delete", danger: true }))) return;
    try {
      await api(`/workspaces/${workspace.id}/tasks/${t.id}`, { method: "DELETE" });
      setTasks((ts) => ts.filter((x) => x.id !== t.id));
      toast.info("Task deleted");
    } catch (err) {
      toast.error("Couldn't delete", { body: err.message });
    }
  };

  const shell = (children, actions) => (
    <AppShell eyebrow={workspace?.name ?? "Tasks"} title="Task board" actions={actions}>
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!account || !tasks) return shell(<div className="board">{COLUMNS.map((c) => <div key={c.id} className="board__col"><Skeleton h={14} w="40%" /><Skeleton h={90} w="100%" style={{ marginTop: 12 }} /></div>)}</div>);
  if (!workspace) return shell(<div className="box"><p className="muted">Create a workspace first.</p></div>);

  const canCreate = can(myRole, "tasks.create");
  const filtered = tasks.filter((t) => (view === "mine" ? t.assignedTo?.id === meId : view === "open" ? !t.assignedTo && t.status !== "done" : true));
  const helpNeeded = tasks.filter((t) => t.support && t.status !== "done");
  const mine = tasks.filter((t) => t.assignedTo?.id === meId && t.status !== "done").length;
  const open = tasks.filter((t) => !t.assignedTo && t.status !== "done" && rankOf(myRole) >= rankOf(t.minRole)).length;

  return shell(
    <>
      <div className="toolbar rise">
        <div className="seg" role="group" aria-label="Show">
          {[
            ["all", "Everything", tasks.length],
            ["mine", "Assigned to me", mine],
            ["open", "Open to pick", open],
          ].map(([id, label, n]) => (
            <button key={id} type="button" className={view === id ? "is-active" : ""} aria-pressed={view === id} onClick={() => setView(id)}>
              {label} <span className="seg__count">{n}</span>
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {canCreate ? "You can assign to yourself or anyone ranked below you." : "Pick up open tasks, or work the ones your lead gives you."}
        </p>
      </div>

      {rankOf(myRole) >= rankOf("MENTOR") && helpNeeded.length > 0 && (
        <div className="support-strip rise" role="status">
          <span className="support-strip__dot" aria-hidden="true" />
          <strong>{helpNeeded.length === 1 ? "1 task needs support" : `${helpNeeded.length} tasks need support`}</strong>
          <span className="support-strip__list">
            {helpNeeded.slice(0, 3).map((t) => `${t.assignedTo?.name ?? "Someone"} · ${t.title}`).join("   ·   ")}
            {helpNeeded.length > 3 ? ` and ${helpNeeded.length - 3} more` : ""}
          </span>
        </div>
      )}

      <div className="board rise" style={{ "--i": 1 }}>
        {COLUMNS.map((col) => {
          const items = filtered.filter((t) => t.status === col.id);
          const dragTask = tasks.find((t) => t.id === dragging);
          const canDrop = dragTask && dragTask.status !== col.id && rights(dragTask, meId, myRole, roles).move(col.id);
          return (
            <section
              key={col.id}
              className={`board__col${over === col.id && canDrop ? " is-over" : ""}${dragging && !canDrop ? " is-locked" : ""}`}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!canDrop) return;
                e.preventDefault();
                setOver(col.id);
              }}
              onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                // The card re-mounts in its new column, so its own dragend may never fire.
                setDragging(null);
                const t = tasks.find((x) => x.id === e.dataTransfer.getData("text/plain"));
                if (t && canDrop) onMove(t, col.id);
              }}
            >
              <header className="board__head">
                <span className={`board__dot board__dot--${col.id}`} />
                <h2>{col.label}</h2>
                <span className="board__count">{items.length}</span>
              </header>
              <div className="board__cards">
                {items.length === 0 && <p className="board__empty">{col.hint}</p>}
                {items.map((t) => (
                  <Card
                    key={t.id}
                    task={t}
                    r={rights(t, meId, myRole, roles)}
                    onPick={onPick}
                    onDrop={onDrop}
                    onMove={onMove}
                    onFlag={onFlag}
                    onSupport={onSupport}
                    meId={meId}
                    onEdit={(task) => setDialog({ ...task, workspaceId: workspace.id })}
                    onDelete={onDelete}
                    dragging={dragging}
                    setDragging={setDragging}
                  />
                ))}
              </div>
              {col.id === "pending" && canCreate && (
                <button type="button" className="board__add" onClick={() => setDialog({ workspaceId: workspace.id })}>
                  <Icon name="plus" size={14} /> Add task
                </button>
              )}
            </section>
          );
        })}
      </div>

      {dialog && <TaskDialog task={dialog} members={members} me={meId} myRole={myRole} onClose={() => setDialog(null)} onSaved={upsert} />}
    </>,
    canCreate ? (
      <button type="button" className="btn-d" onClick={() => setDialog({ workspaceId: workspace.id })}>
        <Icon name="plus" size={15} /> New task
      </button>
    ) : null,
  );
}
