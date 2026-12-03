import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { connectRealtime } from "../../lib/realtime.js";
import { useSession } from "../../lib/useSession.js";

export default function Chat() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const [rooms, setRooms] = useState(null);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [newRoom, setNewRoom] = useState("");
  const wsRef = useRef(null);

  const loadRooms = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/chat/rooms`).then((d) => {
      setRooms(d.rooms);
      if (!active && d.rooms.length) setActive(d.rooms[0].id);
    }).catch((err) => { toast.error("Couldn't load rooms", { body: err.message }); setRooms([]); });
  }, [workspace?.id, active]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(loadRooms, [loadRooms]);

  const loadMessages = useCallback(() => {
    if (!workspace || !active) return;
    api(`/workspaces/${workspace.id}/chat/rooms/${active}/messages`).then((d) => setMessages(d.messages)).catch((err) => toast.error("Couldn't load messages", { body: err.message }));
  }, [workspace?.id, active]);

  useEffect(loadMessages, [loadMessages]);

  useEffect(() => {
    if (!active) return;
    const cleanup = connectRealtime((msg) => {
      if (msg.type === "chat.message" && msg.payload?.roomId === active) {
        setMessages((ms) => [...ms, msg.payload.message]);
      }
    });
    // join room over a separate socket is handled by connectRealtime? We'll send join via a dedicated socket.
    return cleanup;
  }, [active]);

  // Dedicated socket for room join
  useEffect(() => {
    if (!active || !session) return;
    let ws;
    let closed = false;
    (async () => {
      const { data } = (await (await import("../../lib/supabase.js")).supabase?.auth.getSession()) ?? { data: {} };
      const token = data?.session?.access_token;
      if (!token || closed) return;
      const base = (import.meta.env.VITE_API_ORIGIN ?? window.location.origin).replace(/\/$/, "").replace(/^http/, "ws");
      ws = new WebSocket(`${base}/ws?token=${encodeURIComponent(token)}`);
      ws.onopen = () => ws.send(JSON.stringify({ type: "join", roomId: active }));
      wsRef.current = ws;
    })();
    return () => { closed = true; ws?.close(); };
  }, [active, session]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim() || !active) return;
    setBusy("send");
    try {
      await api(`/workspaces/${workspace.id}/chat/rooms/${active}/messages`, { method: "POST", body: { body: text.trim() } });
      setText("");
    } catch (err) {
      toast.error("Couldn't send", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function createRoom(e) {
    e.preventDefault();
    if (!newRoom.trim()) return;
    try {
      const { room } = await api(`/workspaces/${workspace.id}/chat/rooms`, { method: "POST", body: { name: newRoom.trim() } });
      setNewRoom("");
      setRooms((rs) => [room, ...(rs ?? [])]);
      setActive(room.id);
      toast.success("Room created");
    } catch (err) {
      toast.error("Couldn't create room", { body: err.message });
    }
  }

  if (meError) return <AppShell eyebrow="Chat" title="Chat"><p className="alert alert--error">{meError}</p></AppShell>;
  if (!account) return <AppShell eyebrow="Chat" title="Chat"><div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div></AppShell>;
  if (!workspace) return <AppShell eyebrow="Chat" title="Chat"><div className="box"><p className="muted">Create a workspace first.</p></div></AppShell>;

  const activeRoom = (rooms ?? []).find((r) => r.id === active);

  return (
    <AppShell eyebrow={workspace.name} title="Chat">
      <div className="chat">
        <aside className="chat__rooms">
          <form className="chat__new" onSubmit={createRoom}>
            <input placeholder="New room name" value={newRoom} onChange={(e) => setNewRoom(e.target.value)} />
            <button type="submit" className="btn-d btn-sm">Create</button>
          </form>
          {!rooms ? <Skeleton h={16} w="80%" /> : rooms.map((r) => (
            <button key={r.id} type="button" className={`chat__room${r.id === active ? " is-active" : ""}`} onClick={() => setActive(r.id)}>
              <strong>{r.name}</strong>
              <small>{r.members.length} members</small>
            </button>
          ))}
        </aside>
        <section className="chat__main">
          <header className="chat__head"><h2>{activeRoom?.name ?? "Select a room"}</h2></header>
          <div className="chat__messages">
            {messages.map((m) => (
              <div key={m.id} className="chat__msg">
                <strong>{m.sender?.name ?? "Unknown"}</strong>
                <p>{m.body}</p>
                <time>{new Date(m.createdAt).toLocaleTimeString()}</time>
              </div>
            ))}
          </div>
          {active && (
            <form className="chat__send" onSubmit={send}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…" />
              <button type="submit" className="btn-d" disabled={busy === "send"}>{busy === "send" ? "Sending…" : "Send"}</button>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
