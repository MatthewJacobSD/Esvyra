import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyCommand, pingReason, plainText } from "@esvyra/shared/chatPings";
import { roleName } from "@esvyra/shared/roles";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import Avatar from "../../components/Avatar.jsx";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { desktopAlerts, setViewingRoom } from "../../components/app/usePings.js";
import { connectRealtime, joinRoom, sendTyping, useRealtimeStatus } from "../../lib/realtime.js";
import { useSession } from "../../lib/useSession.js";
import { MessageBody, SlashMenu, suggest } from "./ChatPings.jsx";
import "./Chat.css";

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });
const shortFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

function when(iso) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? timeFmt.format(d) : shortFmt.format(d);
}

function dayLabel(d) {
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return dayFmt.format(d);
}

// Sender runs: consecutive messages from one person within 5 minutes share a header.
function groupMessages(messages) {
  const out = [];
  let lastDay = "";
  for (const m of messages) {
    const d = new Date(m.createdAt);
    const day = d.toDateString();
    if (day !== lastDay) {
      out.push({ type: "day", key: `day-${day}`, label: dayLabel(d) });
      lastDay = day;
    }
    const prev = out[out.length - 1];
    if (prev?.type === "run" && prev.sender?.id === m.sender?.id && d - new Date(prev.items[prev.items.length - 1].createdAt) < 5 * 60_000) {
      prev.items.push(m);
    } else {
      out.push({ type: "run", key: m.clientId ?? m.id, sender: m.sender, items: [m] });
    }
  }
  return out;
}

function NewConversation({ members, meId, onClose, onCreate }) {
  const ref = useRef(null);
  const [picked, setPicked] = useState([]);
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => ref.current?.showModal(), []);
  const others = members.filter((m) => m.userId !== meId && `${m.name ?? ""} ${m.email}`.toLowerCase().includes(q.toLowerCase()));
  const group = picked.length > 1;
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <dialog ref={ref} className="dlg" onClose={onClose} aria-labelledby="newchat-title">
      <form
        method="dialog"
        className="dlg__body"
        onSubmit={(e) => {
          e.preventDefault();
          if (!picked.length) return;
          onCreate(group ? { kind: "group", name: name.trim(), memberIds: picked } : { kind: "direct", memberIds: picked });
        }}
      >
        <h2 id="newchat-title" className="dlg__title">New conversation</h2>
        <p className="muted small">Pick one person for a direct message, or several for a group.</p>
        <input className="input" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <ul className="pick-list" role="listbox" aria-multiselectable="true">
          {others.length === 0 && <li className="muted small">No one else in this workspace yet. Invite people from Team and roles.</li>}
          {others.map((m) => (
            <li key={m.userId}>
              <label className={`pick${picked.includes(m.userId) ? " is-on" : ""}`}>
                <input type="checkbox" checked={picked.includes(m.userId)} onChange={() => toggle(m.userId)} />
                <Avatar name={m.name || m.email} size={30} src="" />
                <span className="pick__text">
                  <strong>{m.name || m.email}</strong>
                  <small>{roleName(m.role)}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {group && <input className="input" placeholder="Group name, for example Shoot crew" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />}
        <div className="dlg__actions">
          <button type="button" className="btn-g" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn-d" disabled={!picked.length || (group && !name.trim())}>
            {group ? `Create group of ${picked.length + 1}` : "Start chat"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function Chat() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const meId = account?.user?.id ?? session?.user?.id;
  const live = useRealtimeStatus();
  const [rooms, setRooms] = useState(null);
  const [online, setOnline] = useState([]);
  const [members, setMembers] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState(null);
  const [more, setMore] = useState(false);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState({});
  const [unread, setUnread] = useState({});
  const [pinged, setPinged] = useState({});
  const [menuIndex, setMenuIndex] = useState(0);
  const [menuOff, setMenuOff] = useState(false);
  const [alerts, setAlerts] = useState(desktopAlerts);
  const [composer, setComposer] = useState(false);
  const scroller = useRef(null);
  const stick = useRef(true);
  const lastTyping = useRef(0);
  const activeRef = useRef(active);
  activeRef.current = active;

  const loadRooms = useCallback(async () => {
    if (!workspace) return;
    try {
      const d = await api(`/workspaces/${workspace.id}/chat/rooms`);
      setRooms(d.rooms);
      setOnline(d.online ?? []);
      d.rooms.forEach((r) => joinRoom(r.id));
      // ?room= comes from a ping alert's Open button.
      const asked = new URLSearchParams(window.location.search).get("room");
      setActive((a) => a ?? (d.rooms.some((r) => r.id === asked) ? asked : d.rooms[0]?.id ?? null));
    } catch (err) {
      toast.error("Couldn't load conversations", { body: err.message });
      setRooms([]);
    }
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadRooms();
    if (workspace) api(`/workspaces/${workspace.id}/members`).then((d) => setMembers(d.members ?? [])).catch(() => {});
  }, [loadRooms]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!workspace || !active) return;
    setMessages(null);
    stick.current = true;
    setUnread((u) => ({ ...u, [active]: 0 }));
    setPinged((x) => ({ ...x, [active]: false }));
    api(`/workspaces/${workspace.id}/chat/rooms/${active}/messages`)
      .then((d) => {
        setMessages(d.messages);
        setMore(d.more);
      })
      .catch((err) => toast.error("Couldn't load messages", { body: err.message }));
  }, [workspace?.id, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live events: messages, typing, presence, new rooms.
  useEffect(() => {
    if (!workspace) return;
    const timers = {};
    return connectRealtime((msg) => {
      const p = msg.payload ?? {};
      if (msg.type === "chat.message") {
        const m = p.message;
        setRooms((rs) => {
          if (!rs) return rs;
          const next = rs.map((r) => (r.id === p.roomId ? { ...r, lastMessage: { body: m.body, at: m.createdAt, sender: m.sender?.name } } : r));
          const team = next.filter((r) => r.kind === "team");
          const rest = next.filter((r) => r.kind !== "team").sort((a, b) => new Date(b.lastMessage?.at ?? b.createdAt) - new Date(a.lastMessage?.at ?? a.createdAt));
          return [...team, ...rest];
        });
        if (p.roomId === activeRef.current) {
          setMessages((ms) => {
            if (!ms) return ms;
            if (ms.some((x) => x.id === m.id)) return ms;
            const i = m.clientId ? ms.findIndex((x) => x.clientId === m.clientId) : -1;
            if (i >= 0) return ms.map((x, j) => (j === i ? m : x));
            return [...ms, m];
          });
          setTyping((t) => ({ ...t, [m.sender?.id]: undefined }));
        } else if (m.sender?.id !== meId) {
          setUnread((u) => ({ ...u, [p.roomId]: (u[p.roomId] ?? 0) + 1 }));
        }
      }
      if (msg.type === "chat.ping" && p.workspaceId === workspace.id && p.roomId !== activeRef.current) {
        setPinged((x) => ({ ...x, [p.roomId]: true }));
      }
      if (msg.type === "chat.typing" && p.roomId === activeRef.current) {
        const id = p.user.id;
        setTyping((t) => ({ ...t, [id]: p.user.name }));
        clearTimeout(timers[id]);
        timers[id] = setTimeout(() => setTyping((t) => ({ ...t, [id]: undefined })), 4000);
      }
      if (msg.type === "presence" && p.workspaceId === workspace.id) setOnline(p.online);
      if (msg.type === "chat.room") loadRooms();
      if (msg.type === "ready") loadRooms();
    });
  }, [workspace?.id, meId, loadRooms]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  async function loadOlder() {
    const first = messages?.[0];
    if (!first) return;
    const el = scroller.current;
    const h = el?.scrollHeight ?? 0;
    const d = await api(`/workspaces/${workspace.id}/chat/rooms/${active}/messages?before=${encodeURIComponent(first.createdAt)}`);
    stick.current = false;
    setMessages((ms) => [...d.messages, ...ms]);
    setMore(d.more);
    requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - h));
  }

  // While a room is on screen, ping alerts for it stay quiet.
  useEffect(() => {
    setViewingRoom(active);
    return () => setViewingRoom(null);
  }, [active]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim() || !active) return;
    // Slash commands become ping tokens. Unknown names stay in the box to fix.
    const { body, error } = applyCommand(text, { members: audience, meId });
    if (error) return toast.error("Ping not sent", { body: error });
    if (!body) return;
    const clientId = Math.random().toString(36).slice(2);
    const me = members.find((m) => m.userId === meId);
    const optimistic = { id: clientId, clientId, roomId: active, body, sender: { id: meId, name: me?.name || me?.email || "You" }, createdAt: new Date().toISOString(), pending: true };
    stick.current = true;
    setMessages((ms) => [...(ms ?? []), optimistic]);
    setText("");
    try {
      const { message, pinged: count } = await api(`/workspaces/${workspace.id}/chat/rooms/${active}/messages`, { method: "POST", body: { body, clientId } });
      setMessages((ms) => {
        if (ms.some((x) => x.id === message.id)) return ms.filter((x) => x.clientId !== clientId || x.id === message.id);
        return ms.map((x) => (x.clientId === clientId ? message : x));
      });
      if (body !== text.trim() && count === 0) toast.info("No one was pinged", { body: "Nobody in this conversation matches that ping." });
    } catch (err) {
      setMessages((ms) => ms.map((x) => (x.clientId === clientId ? { ...x, pending: false, failed: true } : x)));
      toast.error("Message not sent", { body: err.message });
      return;
    }
  }

  function onType(e) {
    setText(e.target.value);
    setMenuOff(false);
    setMenuIndex(0);
    if (Date.now() - lastTyping.current > 2500) {
      lastTyping.current = Date.now();
      sendTyping(active);
    }
  }

  async function create(body) {
    try {
      const { room } = await api(`/workspaces/${workspace.id}/chat/rooms`, { method: "POST", body });
      setComposer(false);
      joinRoom(room.id);
      setRooms((rs) => [...(rs ?? []).filter((r) => r.id !== room.id), room].sort((a) => (a.kind === "team" ? -1 : 0)));
      setActive(room.id);
    } catch (err) {
      toast.error("Couldn't start that conversation", { body: err.message });
    }
  }

  const groups = useMemo(() => groupMessages(messages ?? []), [messages]);
  const activeRoom = rooms?.find((r) => r.id === active);
  const myRole = members.find((m) => m.userId === meId)?.role;
  // Who can be pinged here: everyone for the team room, otherwise the room's members.
  const audience = useMemo(() => {
    if (!activeRoom || activeRoom.kind === "team") return members;
    const ids = new Set(activeRoom.members.map((m) => m.id));
    return members.filter((m) => ids.has(m.userId));
  }, [members, activeRoom]);
  const nameOf = useCallback((id) => {
    const m = members.find((x) => x.userId === id);
    return m ? m.name || m.email : null;
  }, [members]);
  // Role and @everyone pings skip the sender, the same as the API.
  const pingsMe = (m) => {
    if (!myRole) return false;
    const why = pingReason(m.body, { userId: meId, role: myRole });
    return why === "you" || (why && m.sender?.id !== meId);
  };
  const menu = menuOff ? null : suggest(text, { audience, myRole });
  const menuAt = menu ? Math.min(menuIndex, menu.length - 1) : 0;
  const pick = (item) => {
    setText(item.insert);
    setMenuIndex(0);
  };
  async function turnOnAlerts() {
    const result = await Notification.requestPermission();
    setAlerts(result);
    if (result === "granted") toast.success("Desktop alerts on", { body: "You'll get a notification when someone pings you while Esvyra is in the background." });
  }
  const whoTyping = Object.values(typing).filter(Boolean);
  const onlineSet = new Set(online);

  const shell = (children) => (
    <AppShell eyebrow={workspace?.name ?? "Chat"} title="Chat" wide>
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!account) return shell(<div className="box"><Skeleton h={16} w="60%" /></div>);
  if (!workspace) return shell(<div className="box"><p className="muted">Create a workspace first.</p></div>);

  const roomSubtitle = (r) => {
    if (r.kind === "team") return `Everyone in ${workspace.name}`;
    if (r.kind === "direct") {
      const other = r.members.find((m) => m.id !== meId);
      return other && onlineSet.has(other.id) ? "Online" : "Direct message";
    }
    return `${r.members.length} people`;
  };

  return shell(
    <div className={`chat${active ? " has-active" : ""}`}>
      <aside className="chat__rail" aria-label="Conversations">
        <div className="chat__rail-head">
          <span className="chat__rail-title">Conversations</span>
          <button type="button" className="btn-d btn-sm" onClick={() => setComposer(true)}>
            <Icon name="plus" size={14} /> New
          </button>
        </div>
        <ul className="chat__list">
          {!rooms && [0, 1, 2].map((i) => <li key={i} className="chat__item"><Skeleton h={14} w="70%" /></li>)}
          {rooms?.map((r) => {
            const other = r.kind === "direct" ? r.members.find((m) => m.id !== meId) : null;
            return (
              <li key={r.id}>
                <button type="button" className={`chat__item${r.id === active ? " is-active" : ""}`} onClick={() => setActive(r.id)} aria-current={r.id === active ? "true" : undefined}>
                  <span className="chat__item-mark">
                    {r.kind === "team" ? <span className="chat__hash">#</span> : r.kind === "group" ? <span className="chat__hash"><Icon name="team" size={15} /></span> : <Avatar name={r.name} size={34} src="" />}
                    {other && onlineSet.has(other.id) && <span className="chat__dot" aria-label="Online" />}
                  </span>
                  <span className="chat__item-text">
                    <span className="chat__item-top">
                      <strong>{r.name}</strong>
                      {r.lastMessage && <time>{when(r.lastMessage.at)}</time>}
                    </span>
                    <span className="chat__item-last">{r.lastMessage ? `${r.lastMessage.sender}: ${plainText(r.lastMessage.body, nameOf)}` : roomSubtitle(r)}</span>
                  </span>
                  {pinged[r.id] && <span className="chat__badge chat__badge--ping" aria-label="You were pinged" title="You were pinged">@</span>}
                  {unread[r.id] > 0 && <span className="chat__badge" aria-label={`${unread[r.id]} unread`}>{unread[r.id]}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <section className="chat__main" aria-label={activeRoom?.name ?? "Messages"}>
        <header className="chat__head">
          <button type="button" className="chat__back btn-g btn-sm" onClick={() => setActive(null)} aria-label="Back to conversations">←</button>
          <div>
            <h2>{activeRoom?.name ?? "Pick a conversation"}</h2>
            {activeRoom && <p className="chat__sub">{roomSubtitle(activeRoom)}</p>}
          </div>
          {alerts === "default" && (
            <button type="button" className="btn-g btn-sm chat__alerts" onClick={turnOnAlerts} title="Get a desktop notification when someone pings you">
              <Icon name="bell" size={14} /> Ping alerts
            </button>
          )}
          <span className={`live live--${live}`} title={live === "open" ? "Messages arrive instantly" : "Reconnecting…"}>
            <span className="live__dot" /> {live === "open" ? "Live" : live === "connecting" ? "Connecting" : "Offline"}
          </span>
        </header>

        <div className="chat__scroll" ref={scroller} onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}>
          {more && <button type="button" className="chat__older btn-g btn-sm" onClick={loadOlder}>Load earlier messages</button>}
          {!messages && active && <div className="chat__loading"><Skeleton h={14} w="50%" /><Skeleton h={14} w="35%" /></div>}
          {messages?.length === 0 && (
            <div className="chat__empty">
              <strong>No messages yet</strong>
              <p className="muted">Say hello. Everyone in this conversation sees it right away.</p>
            </div>
          )}
          {groups.map((g) =>
            g.type === "day" ? (
              <div key={g.key} className="chat__day"><span>{g.label}</span></div>
            ) : (
              <div key={g.key} className={`chat__run${g.sender?.id === meId ? " is-me" : ""}`}>
                <Avatar name={g.sender?.name} size={32} src="" />
                <div className="chat__run-body">
                  <div className="chat__run-head">
                    <strong>{g.sender?.id === meId ? "You" : g.sender?.name}</strong>
                    <time>{timeFmt.format(new Date(g.items[0].createdAt))}</time>
                  </div>
                  {g.items.map((m) => (
                    <p
                      key={m.clientId ?? m.id}
                      className={`chat__bubble${m.pending ? " is-pending" : ""}${m.failed ? " is-failed" : ""}${pingsMe(m) ? " is-pinged" : ""}`}
                    >
                      <MessageBody body={m.body} nameOf={nameOf} meId={meId} myRole={myRole} />
                      {m.failed && <span className="chat__fail"> Not sent</span>}
                    </p>
                  ))}
                </div>
              </div>
            ),
          )}
        </div>

        <div className="chat__typing" aria-live="polite">
          {whoTyping.length > 0 && <span>{whoTyping.join(", ")} {whoTyping.length > 1 ? "are" : "is"} typing…</span>}
        </div>

        {active && (
          <form className="chat__send" onSubmit={send}>
            {menu && <SlashMenu items={menu} index={menuAt} onPick={pick} />}
            <textarea
              rows={1}
              value={text}
              onChange={onType}
              onKeyDown={(e) => {
                if (menu) {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    return setMenuIndex((menuAt + step + menu.length) % menu.length);
                  }
                  if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                    e.preventDefault();
                    return pick(menu[menuAt]);
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    return setMenuOff(true);
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form.requestSubmit();
                }
              }}
              placeholder={`Message ${activeRoom?.kind === "team" ? "the team" : activeRoom?.name ?? ""}, or type / to ping`}
              aria-label="Message"
              maxLength={4000}
            />
            <button type="submit" className="btn-d" disabled={!text.trim()}>Send</button>
          </form>
        )}
      </section>

      {composer && <NewConversation members={members} meId={meId} onClose={() => setComposer(false)} onCreate={create} />}
    </div>,
  );
}
