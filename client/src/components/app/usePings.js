import { useEffect } from "react";
import { connectRealtime } from "../../lib/realtime.js";
import { navigate } from "../../lib/router.jsx";
import { toast } from "../feedback/toast.js";

// Alerts for chat pings (/ping, /pingme, /pingrole, /everyone), on every app page.
// A toast while the tab is open; a desktop notification when it's in the
// background and the person turned alerts on.

let viewing = null;
// The chat page says which room is on screen, so we don't alert for a message
// the person is already looking at.
export function setViewingRoom(roomId) {
  viewing = roomId;
}

export const desktopAlerts = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

function title(p, meId) {
  if (p.from?.id === meId) return "Reminder from you";
  if (p.reason === "role") return `${p.from?.name} pinged your role`;
  if (p.reason === "everyone") return `${p.from?.name} pinged everyone`;
  return `${p.from?.name} pinged you`;
}

export function usePings(workspaceId, meId) {
  useEffect(() => {
    if (!workspaceId || !meId) return;
    return connectRealtime((msg) => {
      if (msg.type !== "chat.ping") return;
      const p = msg.payload ?? {};
      if (p.workspaceId !== workspaceId) return;
      const hidden = document.visibilityState === "hidden";
      if (!hidden && viewing === p.roomId) return;
      const where = p.roomKind === "direct" ? "Direct message" : `#${p.roomName}`;
      const open = () => navigate(`/app/chat?room=${p.roomId}`);
      if (hidden && desktopAlerts() === "granted") {
        const n = new Notification(title(p, meId), { body: `${where}: ${p.preview}`, tag: p.messageId });
        n.onclick = () => {
          window.focus();
          open();
          n.close();
        };
        return;
      }
      toast.info(title(p, meId), { body: `${where}: ${p.preview}`, duration: 8000, action: { label: "Open", onClick: open } });
    });
  }, [workspaceId, meId]);
}
