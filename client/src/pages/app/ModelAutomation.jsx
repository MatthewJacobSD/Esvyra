import { useEffect, useMemo, useRef, useState } from "react";
import { brandById } from "@esvyra/shared/devices";
import { DEFAULT_SETTINGS, MAX_HASHTAGS, RUN_INTERVALS, SECTIONS, STATE_LABELS, normalizeSettings, styleCaption } from "@esvyra/shared/modelAutomation";
import Select from "../../components/app/Select.jsx";
import BrandIcon from "../../components/app/BrandIcon.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { Link } from "../../lib/router.jsx";

export const STATE_TONE = { live: "tone--live", "dry-run": "tone--info", waiting: "tone--warning", off: "tone--muted" };
const DEVICE_STATUS = { online: "Online", busy: "In use", offline: "Offline" };
const every = (m) => `Every ${m < 60 ? `${m} minutes` : m === 60 ? "hour" : m === 1440 ? "day" : `${m / 60} hours`}`;
const sectionHint = (id) => SECTIONS.find((s) => s.id === id)?.hint;

// The E-S-V-Y-R-A rail: where this model's automation stands, stage by stage.
export function StageRail({ stages, compact = false }) {
  if (compact) {
    return (
      <span className="esv-mini" aria-hidden="true">
        {stages.map((s) => <span key={s.letter} className={`is-${s.status}`} title={`${s.word}: ${s.text}`}>{s.letter}</span>)}
      </span>
    );
  }
  return (
    <ol className="esv-rail" aria-label="Automation stages">
      {stages.map((s) => (
        <li key={s.letter} className={`esv-rail__step is-${s.status}`}>
          <span className="esv-rail__letter" aria-hidden="true">{s.letter}</span>
          <span className="esv-rail__text"><strong>{s.word}</strong> {s.text}</span>
        </li>
      ))}
    </ol>
  );
}

function Section({ id, children, aside }) {
  const s = SECTIONS.find((x) => x.id === id);
  return (
    <fieldset className="auto-sec">
      <legend className="auto-sec__head">
        <span className="auto-sec__name">{s?.name ?? id}</span>
        {aside}
      </legend>
      <p className="auto-sec__hint small muted">{sectionHint(id)}</p>
      {children}
    </fieldset>
  );
}

function Toggle({ on, onChange, label }) {
  return (
    <button type="button" className={`switch${on ? " is-on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

export default function ModelAutomationDialog({ model, workspaceId, canRun, onClose, onSaved }) {
  const ref = useRef(null);
  const start = model.automation ?? {};
  const [options, setOptions] = useState(null);
  const [enabled, setEnabled] = useState(Boolean(start.enabled));
  const [brandId, setBrandId] = useState(start.brandId ?? "");
  const [deviceIds, setDeviceIds] = useState(start.deviceIds ?? []);
  const [settings, setSettings] = useState(() => normalizeSettings(start.settings ?? DEFAULT_SETTINGS).settings);
  const [tags, setTags] = useState(() => (start.settings?.captions?.hashtags ?? []).map((h) => `#${h}`).join(" "));
  const [info, setInfo] = useState(start);
  const [busy, setBusy] = useState("");
  useEffect(() => ref.current?.showModal(), []);

  useEffect(() => {
    api(`/workspaces/${workspaceId}/creators/automation-options`)
      .then(setOptions)
      .catch((err) => {
        toast.error("Couldn't load brands and phones", { body: err.message });
        setOptions({ brands: [], devices: [] });
      });
  }, [workspaceId]);

  const set = (section, key) => (value) => setSettings((s) => ({ ...s, [section]: { ...s[section], [key]: value } }));
  const toggleType = (t) => set("content", "mediaTypes")(settings.content.mediaTypes.includes(t) ? settings.content.mediaTypes.filter((x) => x !== t) : [...settings.content.mediaTypes, t]);
  const toggleDevice = (id) => setDeviceIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const draft = useMemo(() => normalizeSettings({ ...settings, captions: { ...settings.captions, hashtags: tags } }), [settings, tags]);
  const preview = styleCaption("Your caption from the Sheet", draft.settings.captions);
  const brand = options?.brands.find((b) => b.id === brandId);

  async function save(e) {
    e?.preventDefault();
    if (draft.errors.length) return toast.error("Check the settings", { body: draft.errors.join(" ") });
    setBusy("save");
    try {
      const r = await api(`/workspaces/${workspaceId}/creators/${model.id}/automation`, {
        method: "PUT",
        body: { enabled: enabled && Boolean(brandId), brandId: brandId || null, deviceIds, settings: draft.settings },
      });
      setInfo(r.automation);
      onSaved(r.automation);
      toast.success(r.automation.enabled ? `${model.name}'s automation is on` : "Automation saved", { body: `Status: ${STATE_LABELS[r.automation.state]}` });
      return r.automation;
    } catch (err) {
      toast.error("Couldn't save the automation", { body: err.message });
      return null;
    } finally {
      setBusy("");
    }
  }

  async function runNow() {
    const saved = await save();
    if (!saved) return;
    setBusy("run");
    try {
      const r = await api(`/workspaces/${workspaceId}/creators/${model.id}/automation/run`, { method: "POST" });
      setInfo(r.automation);
      onSaved(r.automation);
      if (!r.result.ran) toast.info("Not run yet", { body: r.result.reason });
      else if (r.result.error) toast.error("Run finished with an error", { body: r.result.error });
      else toast.success("Run finished", { body: `${r.result.added} new, ${r.result.scheduled} scheduled, ${r.result.skipped} skipped` });
    } catch (err) {
      toast.error("Couldn't run it", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  const brandOptions = (options?.brands ?? []).map((b) => ({
    value: b.id,
    label: b.name,
    hint: b.linkedTo && b.linkedTo.id !== model.id ? `Linked to ${b.linkedTo.name}` : `${b.publisherLabel}${b.paused ? " · paused" : ""}`,
    disabled: Boolean(b.linkedTo && b.linkedTo.id !== model.id),
  }));

  return (
    <dialog ref={ref} className="dlg dlg--lg" onClose={onClose} aria-labelledby="auto-dlg-title">
      <form className="dlg__body" onSubmit={save}>
        <div className="auto-dlg__head">
          <div>
            <h2 id="auto-dlg-title" className="dlg__title">Automation for {model.name}</h2>
            <p className="small muted">Link the model to a scheduler brand and its phones. Once the brand's integration is on, it runs on its own with the settings below.</p>
          </div>
          <label className="auto-dlg__on">
            <span className="label">{enabled ? "On" : "Off"}</span>
            <Toggle on={enabled} onChange={setEnabled} label="Automation on" />
          </label>
        </div>

        {info?.stages && (
          <div className="auto-dlg__status">
            <span className={`tone ${STATE_TONE[info.state]}`}>{STATE_LABELS[info.state]}</span>
            <StageRail stages={info.stages} />
          </div>
        )}

        <fieldset className="auto-sec">
          <legend className="auto-sec__head"><span className="auto-sec__name">Connect</span></legend>
          <div className="field">
            <span className="label">Posts through</span>
            {options && !options.brands.length ? (
              <p className="small muted">No scheduler brands yet. <Link to="/app/scheduler">Add one in the Scheduler</Link> with its Drive folder, caption Sheet and publisher.</p>
            ) : (
              <Select ariaLabel="Scheduler brand" value={brandId} onChange={setBrandId} placeholder={options ? "Pick a brand" : "Loading…"} options={[{ value: "", label: "Not linked" }, ...brandOptions]} disabled={!options} />
            )}
            {brand && (
              <p className="small muted">
                {brand.publisher === "DRY_RUN"
                  ? "Dry run: posts are recorded, nothing is published. Switch the publisher in the Scheduler to go live."
                  : brand.publisher === "META"
                    ? <>Goes live once {brand.networks.map((n) => n[0].toUpperCase() + n.slice(1)).join(" and ")} {brand.networks.length > 1 ? "are" : "is"} on in <Link to="/app/integrations">Integrations</Link>.</>
                    : `Hands posts to ${brand.publisherLabel} ahead of time.`}
              </p>
            )}
          </div>
          <div className="field">
            <span className="label">Phones</span>
            {!options ? (
              <p className="small muted">Loading…</p>
            ) : !options.devices.length ? (
              <p className="small muted">No phones yet. <Link to="/app/devices">Add them in Devices</Link>, or leave this empty to run in the cloud.</p>
            ) : (
              <ul className="auto-phones">
                {options.devices.map((d) => (
                  <li key={d.id}>
                    <label className={`auto-phone${deviceIds.includes(d.id) ? " is-on" : ""}`}>
                      <input type="checkbox" checked={deviceIds.includes(d.id)} onChange={() => toggleDevice(d.id)} />
                      <BrandIcon id={d.brand === "other" ? d.os : d.brand} size={16} />
                      <span className="auto-phone__name">{d.name}<small>{brandById(d.brand)?.name ?? "Other"} · {d.serial}</small></span>
                      <span className={`status-dot status-dot--${d.status}`} title={DEVICE_STATUS[d.status]} />
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </fieldset>

        <Section id="sync" aside={<Toggle on={settings.sync.autoSync} onChange={set("sync", "autoSync")} label="Pull new content" />}>
          <div className="field">
            <span className="label">Run every</span>
            <Select ariaLabel="Run every" value={settings.sync.everyMinutes} onChange={(v) => set("sync", "everyMinutes")(Number(v))} options={RUN_INTERVALS.map((m) => ({ value: m, label: every(m) }))} />
          </div>
        </Section>

        <Section id="content">
          <div className="auto-checks">
            <label className="check"><input type="checkbox" checked={settings.content.mediaTypes.includes("image")} onChange={() => toggleType("image")} /> Photos</label>
            <label className="check"><input type="checkbox" checked={settings.content.mediaTypes.includes("video")} onChange={() => toggleType("video")} /> Videos and reels</label>
            <label className="check"><input type="checkbox" checked={settings.content.skipEmptyCaptions} onChange={(e) => set("content", "skipEmptyCaptions")(e.target.checked)} /> Skip files with an empty caption</label>
          </div>
        </Section>

        <Section id="captions">
          <div className="field-row">
            <label className="field">
              <span className="label">Before the caption</span>
              <input className="input" value={settings.captions.prefix} onChange={(e) => set("captions", "prefix")(e.target.value)} maxLength={300} placeholder="New drop" />
            </label>
            <label className="field">
              <span className="label">After the caption</span>
              <input className="input" value={settings.captions.suffix} onChange={(e) => set("captions", "suffix")(e.target.value)} maxLength={300} placeholder="Link in bio" />
            </label>
          </div>
          <label className="field">
            <span className="label">Hashtags <span className="muted">({draft.settings.captions.hashtags.length}/{MAX_HASHTAGS})</span></span>
            <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#gaming #aiart" />
          </label>
          <pre className="auto-preview" aria-label="Caption preview">{preview}{brand ? "\n\n#AIgenerated · (AI label, if on for the brand)" : ""}</pre>
        </Section>

        <Section id="posting" aside={<Toggle on={settings.posting.autoSchedule} onChange={set("posting", "autoSchedule")} label="Schedule automatically" />}>
          <label className="field auto-num">
            <span className="label">Posts to schedule per run</span>
            <input className="input" type="number" min={1} max={50} value={settings.posting.maxPerRun} onChange={(e) => set("posting", "maxPerRun")(Number(e.target.value))} />
          </label>
          <p className="small muted">Times follow the brand's cadence and ramp in the Scheduler. Each post still waits for its slot.</p>
        </Section>

        <Section id="devices">
          <label className="check"><input type="checkbox" checked={settings.devices.markInUse} onChange={(e) => set("devices", "markInUse")(e.target.checked)} /> Show assigned phones as "In use" while the model runs</label>
        </Section>

        {draft.errors.length > 0 && <p className="alert alert--error">{draft.errors.join(" ")}</p>}

        <div className="dlg__actions">
          {canRun && <button type="button" className="btn-g auto-dlg__run" disabled={Boolean(busy) || !brandId} onClick={runNow}>{busy === "run" ? "Running…" : "Save and run now"}</button>}
          <button type="button" className="btn-g" onClick={() => ref.current?.close()}>Close</button>
          <button type="submit" className="btn-d" disabled={Boolean(busy)}>{busy === "save" ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
