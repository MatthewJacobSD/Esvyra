import { useCallback, useEffect, useRef, useState } from "react";
import { brandById, brandsFor, DEVICE_KINDS, OS } from "@esvyra/shared/devices";
import { can } from "@esvyra/shared/roles";
import AppShell from "../../components/app/AppShell.jsx";
import BrandIcon from "../../components/app/BrandIcon.jsx";
import Icon from "../../components/app/icons.jsx";
import Select from "../../components/app/Select.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { Link } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";
import "./Devices.css";

const STATUS = {
  online: { label: "Online", tone: "tone--live" },
  busy: { label: "In use", tone: "tone--warning" },
  offline: { label: "Offline", tone: "tone--muted" },
};
// A device no agent has paired with is only a record; its status is set by hand.
const PROFILE = { label: "Not paired", tone: "tone--inactive" };
const CAPABILITY_LABEL = { adb: "ADB", uiautomator: "UIAutomator", xcuitest: "XCUITest", appium: "Appium", screenshots: "Screenshots", installApps: "Installs apps", launchApps: "Launches apps" };
const seenFmt = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

function seen(iso) {
  if (!iso) return "Never connected";
  const mins = Math.round((new Date(iso) - Date.now()) / 60_000);
  if (Math.abs(mins) < 60) return `Seen ${seenFmt.format(mins, "minute")}`;
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 48) return `Seen ${seenFmt.format(hours, "hour")}`;
  return `Seen ${seenFmt.format(Math.round(hours / 24), "day")}`;
}

function Phone({ os, brand }) {
  return (
    <span className={`phone phone--${os}`} aria-hidden="true">
      <span className="phone__notch" />
      <BrandIcon id={brand === "other" ? os : brand} size={22} />
    </span>
  );
}

function DeviceDialog({ device, workspaceId, onClose, onSaved }) {
  const ref = useRef(null);
  const editing = Boolean(device?.id);
  const [os, setOs] = useState(device?.os ?? "android");
  const [kind, setKind] = useState(device?.kind ?? "PHYSICAL");
  const [brand, setBrand] = useState(device?.brand ?? "samsung");
  const [model, setModel] = useState(device?.model ?? "");
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState(device?.name ?? "");
  const [serial, setSerial] = useState(device?.serial ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  const b = brandById(brand);
  const models = b?.models ?? [];
  const isCustomModel = custom || brand === "other" || (model && !models.includes(model));

  // Preview the serial the server will assign (it makes the real one on save).
  useEffect(() => {
    if (editing) return;
    let live = true;
    api(`/workspaces/${workspaceId}/devices/serial?brand=${encodeURIComponent(brand)}`).then((r) => live && setSerial(r.serial)).catch(() => {});
    return () => {
      live = false;
    };
  }, [brand, editing, workspaceId]);

  function pickOs(next) {
    setOs(next);
    const first = brandsFor(next)[0];
    setBrand(first.id);
    setModel("");
    setCustom(false);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { os, brand, model: model.trim(), name: name.trim(), kind };
      const r = editing
        ? await api(`/workspaces/${workspaceId}/devices/${device.id}`, { method: "PATCH", body })
        : await api(`/workspaces/${workspaceId}/devices`, { method: "POST", body });
      toast.success(editing ? "Device saved" : `${r.device.name} added`, { body: editing ? undefined : `Serial ${r.device.serial}` });
      onSaved(r.device);
      ref.current?.close();
    } catch (err) {
      toast.error("Couldn't save the device", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  const brandOptions = [
    ...brandsFor(os).map((x) => ({ value: x.id, label: x.name, icon: <BrandIcon id={x.id} size={15} /> })),
    { value: "other", label: "Other brand" },
  ];
  const modelOptions = [...models.map((m) => ({ value: m, label: m })), { value: "__custom", label: "Other model…", hint: "Type it yourself" }];

  return (
    <dialog ref={ref} className="dlg dlg--md" onClose={onClose} aria-labelledby="dev-dlg-title">
      <form className="dlg__body" onSubmit={save}>
        <h2 id="dev-dlg-title" className="dlg__title">{editing ? `Edit ${device.name}` : "Add a device"}</h2>

        <div className="field">
          <span className="label">Operating system</span>
          <div className="os-pick" role="radiogroup" aria-label="Operating system">
            {OS.map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={os === o.id} className={`os-pick__opt${os === o.id ? " is-on" : ""}`} onClick={() => pickOs(o.id)}>
                <BrandIcon id={o.id} size={20} />
                <span>{o.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label">Type</span>
          <div className="seg" role="radiogroup" aria-label="Device type">
            {DEVICE_KINDS.map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={kind === k.id ? "is-active" : ""} onClick={() => setKind(k.id)}>{k.name}</button>
            ))}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <span className="label">Brand</span>
            <Select ariaLabel="Brand" value={brand} onChange={(v) => { setBrand(v); setModel(""); setCustom(v === "other"); }} options={brandOptions} />
          </div>
          <div className="field">
            <span className="label">Model</span>
            {isCustomModel ? (
              <input className="input" value={model} onChange={(e) => setModel(e.target.value)} maxLength={80} required placeholder="Model name" autoFocus={custom} />
            ) : (
              <Select ariaLabel="Model" value={model} placeholder="Pick a model" onChange={(v) => (v === "__custom" ? (setCustom(true), setModel("")) : setModel(v))} options={modelOptions} searchable={models.length > 8} />
            )}
          </div>
        </div>

        <label className="field">
          <span className="label">Nickname <em className="muted">optional</em></span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={model || "Defaults to the model name"} />
        </label>

        <div className="serial">
          <span className="label">Serial number</span>
          <code className="serial__code">{serial || "…"}</code>
          <span className="small muted">{editing ? "Assigned when the phone was added." : "Generated automatically. Label the phone with it."}</span>
        </div>

        <div className="dlg__actions">
          <button type="button" className="btn-g" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn-d" disabled={busy || !model.trim()}>{busy ? "Saving…" : editing ? "Save" : "Add device"}</button>
        </div>
      </form>
    </dialog>
  );
}

const timeFmt = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function PairDialog({ device, workspaceId, onClose }) {
  const ref = useRef(null);
  const [pairing, setPairing] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    api(`/workspaces/${workspaceId}/devices/${device.id}/pairing`, { method: "POST" }).then(setPairing).catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const origin = window.location.origin;

  return (
    <dialog ref={ref} className="dlg dlg--md" onClose={onClose} aria-labelledby="pair-dlg-title">
      <div className="dlg__body">
        <h2 id="pair-dlg-title" className="dlg__title">Pair {device.name}</h2>
        {error ? (
          <p className="alert alert--error">{error}</p>
        ) : !pairing ? (
          <Skeleton h={48} w="60%" />
        ) : (
          <>
            <p className="muted">Enter this code in the Esvyra agent running on the device. It works once and expires at {timeFmt.format(new Date(pairing.expiresAt))}.</p>
            <code className="serial__code pair-code">{pairing.code}</code>
            <details className="pair-how">
              <summary className="small">Pairing from your own agent or script</summary>
              <p className="small muted">The agent exchanges the code for a device token, then sends a heartbeat every minute with that token. See <code>docs/devices.md</code> in the repository.</p>
              <pre className="small"><code>{`POST ${origin}/api/agent/pair
{ "code": "${pairing.code}", "agentVersion": "1.0.0",
  "osVersion": "Android 15", "screen": { "width": 1080, "height": 2400 } }

POST ${origin}/api/agent/heartbeat
Authorization: Bearer <token from /pair>`}</code></pre>
            </details>
            {device.paired && <p className="small muted">Pairing again replaces the current agent once the new one connects.</p>}
          </>
        )}
        <div className="dlg__actions">
          <button type="button" className="btn-d" onClick={() => ref.current?.close()}>Done</button>
        </div>
      </div>
    </dialog>
  );
}

export default function Devices() {
  const session = useSession();
  const { me, workspace, error: meError } = useWorkspace(Boolean(session));
  const [devices, setDevices] = useState(null);
  const [os, setOs] = useState("all");
  const [dialog, setDialog] = useState(null);
  const [pairing, setPairing] = useState(null);
  const canEdit = workspace && can(workspace.role, "devices.manage");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/devices`)
      .then((d) => setDevices(d.devices))
      .catch((err) => {
        toast.error("Couldn't load devices", { body: err.message });
        setDevices([]);
      });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);

  const upsert = (d) => setDevices((ds) => (ds.some((x) => x.id === d.id) ? ds.map((x) => (x.id === d.id ? d : x)) : [d, ...ds]));

  async function setStatus(d, status) {
    try {
      const r = await api(`/workspaces/${workspace.id}/devices/${d.id}`, { method: "PATCH", body: { status } });
      upsert(r.device);
    } catch (err) {
      toast.error("Couldn't update", { body: err.message });
    }
  }

  async function remove(d) {
    if (!(await confirmAction({ title: `Remove ${d.name}?`, body: `Serial ${d.serial} is released. Accounts on the phone aren't touched.`, action: "Remove", danger: true }))) return;
    try {
      await api(`/workspaces/${workspace.id}/devices/${d.id}`, { method: "DELETE" });
      setDevices((ds) => ds.filter((x) => x.id !== d.id));
      toast.info(`${d.name} removed`);
    } catch (err) {
      toast.error("Couldn't remove", { body: err.message });
    }
  }

  async function unpair(d) {
    if (!(await confirmAction({ title: `Unpair ${d.name}?`, body: "Its agent token stops working straight away. The device stays listed as not paired.", action: "Unpair", danger: true }))) return;
    try {
      const r = await api(`/workspaces/${workspace.id}/devices/${d.id}/unpair`, { method: "POST" });
      upsert(r.device);
      toast.info(`${d.name} unpaired`);
    } catch (err) {
      toast.error("Couldn't unpair", { body: err.message });
    }
  }

  function closePairing() {
    setPairing(null);
    load();
  }

  function copy(serial) {
    navigator.clipboard?.writeText(serial).then(() => toast.success("Serial copied"), () => {});
  }

  const shell = (children) => (
    <AppShell
      eyebrow={workspace?.name ?? "Devices"}
      title="Devices"
      actions={canEdit ? <button type="button" className="btn-d" onClick={() => setDialog({})}><Icon name="plus" size={15} /> Add device</button> : null}
    >
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!me || !devices) return shell(<div className="device-grid">{[0, 1, 2, 3].map((n) => <div key={n} className="box"><Skeleton h={48} w={32} /><Skeleton h={14} w="60%" style={{ marginTop: 14 }} /></div>)}</div>);

  const shown = devices.filter((d) => os === "all" || d.os === os);
  const n = (f) => devices.filter(f).length;

  return shell(
    <>
      <div className="stat-strip rise">
        <div><p className="label">Devices</p><strong>{devices.length}</strong></div>
        <div><p className="label">Paired</p><strong>{n((d) => d.paired)}</strong></div>
        <div><p className="label">Online now</p><strong>{n((d) => d.state === "online" || d.state === "busy")}</strong></div>
        <div><p className="label">Android / iOS</p><strong>{n((d) => d.os === "android")} / {n((d) => d.os === "ios")}</strong></div>
      </div>

      <div className="toolbar rise" style={{ "--i": 1 }}>
        <div className="seg" role="group" aria-label="Operating system">
          {[["all", "All"], ["android", "Android"], ["ios", "iOS"]].map(([id, label]) => (
            <button key={id} type="button" className={os === id ? "is-active" : ""} aria-pressed={os === id} onClick={() => setOs(id)}>{label}</button>
          ))}
        </div>
      </div>

      {devices.length === 0 ? (
        <div className="box empty-hero rise">
          <span className="empty-hero__icon"><Icon name="integrations" size={22} /></span>
          <h2>No devices yet</h2>
          <p className="muted">Add the phones and emulators your team works with. Each gets a serial number to label it with, and can pair with an agent so Esvyra sees whether it's online.</p>
          {canEdit ? <button type="button" className="btn-d" onClick={() => setDialog({})}>Add the first device</button> : <p className="small muted">A Manager or above adds devices.</p>}
        </div>
      ) : (
        <div className="device-grid">
          {shown.map((d, i) => {
            const s = d.state === "profile" ? PROFILE : STATUS[d.state] ?? STATUS.offline;
            const caps = Object.entries(d.capabilities ?? {}).filter(([, on]) => on).map(([k]) => CAPABILITY_LABEL[k] ?? k);
            return (
              <article key={d.id} className="dcard rise" style={{ "--i": i }}>
                <div className="dcard__head">
                  <Phone os={d.os} brand={d.brand} />
                  <div className="dcard__id">
                    <h2 className="dcard__name" title={d.name}>{d.name}</h2>
                    <p className="dcard__model">
                      <span>{brandById(d.brand)?.name ?? "Other"} · {d.model || "Unknown model"}</span>
                      <span className="dcard__os">{d.os === "ios" ? "iOS" : "Android"}{d.osVersion ? ` (${d.osVersion})` : ""}</span>
                      {d.kind === "VIRTUAL" && <span className="dcard__os">Emulator</span>}
                    </p>
                  </div>
                  <span className={`tone ${s.tone} dcard__status`}>{s.label}</span>
                </div>
                <div className="dcard__meta">
                  <button type="button" className="dcard__serial" onClick={() => copy(d.serial)} title="Copy serial">
                    <code>{d.serial || "No serial"}</code>
                    <Icon name="copy" size={13} />
                  </button>
                  <p className="dcard__seen small muted">{d.paired ? seen(d.lastSeenAt) : "Status set by hand"}</p>
                </div>
                {d.paired ? (
                  <p className="small muted dcard__agent">
                    Agent {d.agentVersion || "unknown version"}
                    {d.screen && <> · {d.screen.width} × {d.screen.height}</>}
                    {caps.length > 0 && <> · {caps.join(", ")}</>}
                  </p>
                ) : (
                  <p className="small muted dcard__agent">No agent paired, so Esvyra can't see or reach this device.</p>
                )}
                {d.models?.length > 0 && (
                  <p className="dcard__models">
                    <span className="label">Models</span>
                    {d.models.map((m) => (
                      <Link key={m.id} to="/app/creators" className="dcard__model-chip" title={`${m.name} runs on this phone`}>
                        <span className="dcard__model-face">{m.avatarUrl ? <img src={m.avatarUrl} alt="" /> : m.name[0]}</span>
                        {m.name}
                      </Link>
                    ))}
                  </p>
                )}
                {canEdit && (
                  <div className="dcard__actions">
                    {d.paired ? (
                      <button type="button" className="btn-q" onClick={() => unpair(d)}>Unpair</button>
                    ) : (
                      <>
                        <Select
                          size="sm"
                          ariaLabel={`Status of ${d.name}`}
                          value={d.status}
                          onChange={(v) => setStatus(d, v)}
                          options={Object.entries(STATUS).map(([value, x]) => ({ value, label: x.label, icon: <span className={`status-dot status-dot--${value}`} /> }))}
                        />
                        <button type="button" className="btn-q" onClick={() => setPairing(d)}>Pair</button>
                      </>
                    )}
                    <button type="button" className="btn-q" onClick={() => setDialog(d)}>Edit</button>
                    <button type="button" className="btn-q" onClick={() => remove(d)} aria-label={`Remove ${d.name}`}><Icon name="trash" size={13} /></button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {pairing && <PairDialog device={pairing} workspaceId={workspace.id} onClose={closePairing} />}
      {dialog && <DeviceDialog device={dialog} workspaceId={workspace.id} onClose={() => setDialog(null)} onSaved={upsert} />}
    </>,
  );
}
