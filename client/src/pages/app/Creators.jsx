import { useCallback, useEffect, useRef, useState } from "react";
import { CREATOR_STATUSES, GENERATORS, NICHES, PLATFORMS } from "@esvyra/shared/creators";
import { can } from "@esvyra/shared/roles";
import AppShell from "../../components/app/AppShell.jsx";
import BrandIcon from "../../components/app/BrandIcon.jsx";
import Icon from "../../components/app/icons.jsx";
import Select from "../../components/app/Select.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import ImageCropper from "../../components/ImageCropper.jsx";
import { api } from "../../lib/api.js";
import { BUCKETS, friendlyStorageError, publicUrl, uploadWithProgress } from "../../lib/storage.js";
import { useSession } from "../../lib/useSession.js";
import ModelAutomationDialog, { STATE_TONE, StageRail } from "./ModelAutomation.jsx";
import { STATE_LABELS } from "@esvyra/shared/modelAutomation";
import "./Creators.css";

const STATUS_TONE = { active: "tone--live", draft: "tone--info", paused: "tone--muted" };
const platformIcon = (p) => p.toLowerCase().replace(/\s+/g, "");

function ModelDialog({ model, workspaceId, userId, onClose, onSaved }) {
  const ref = useRef(null);
  const fileInput = useRef(null);
  const editing = Boolean(model?.id);
  const [form, setForm] = useState(() => ({
    name: model?.name ?? "",
    platform: model?.platform ?? "Instagram",
    handle: model?.handle ?? "",
    niche: model?.niche ?? "",
    generator: model?.generator ?? "",
    persona: model?.persona ?? "",
    status: model?.status ?? "draft",
    avatarUrl: model?.avatarUrl ?? "",
  }));
  const [file, setFile] = useState(null);
  const [up, setUp] = useState({ busy: false, progress: 0, error: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => ref.current?.showModal(), []);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v?.target ? v.target.value : v }));

  async function saveAvatar(blob) {
    setUp({ busy: true, progress: 0, error: "" });
    try {
      const path = `${userId}/model-${Date.now().toString(36)}.${blob.type === "image/webp" ? "webp" : "jpg"}`;
      await uploadWithProgress({ bucket: BUCKETS.profile, path, file: blob, contentType: blob.type, onProgress: (p) => setUp((u) => ({ ...u, progress: p })) });
      setForm((f) => ({ ...f, avatarUrl: publicUrl(BUCKETS.profile, path) }));
      setFile(null);
      setUp({ busy: false, progress: 0, error: "" });
    } catch (err) {
      setUp({ busy: false, progress: 0, error: friendlyStorageError(err) });
    }
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = editing
        ? await api(`/workspaces/${workspaceId}/creators/${model.id}`, { method: "PATCH", body: form })
        : await api(`/workspaces/${workspaceId}/creators`, { method: "POST", body: form });
      toast.success(editing ? "Model saved" : `${r.creator.name} added`);
      onSaved(r.creator);
      ref.current?.close();
    } catch (err) {
      toast.error("Couldn't save the model", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  const listOptions = (items, current) => [...new Set([...items, ...(current ? [current] : [])])].map((x) => ({ value: x, label: x }));

  return (
    <dialog ref={ref} className="dlg dlg--md" onClose={onClose} aria-labelledby="model-dlg-title">
      <form className="dlg__body" onSubmit={save}>
        <h2 id="model-dlg-title" className="dlg__title">{editing ? `Edit ${model.name}` : "New AI model"}</h2>
        <div className="model-form__head">
          <button type="button" className="model-avatar model-avatar--edit" onClick={() => fileInput.current?.click()} aria-label="Choose a face image">
            {form.avatarUrl ? <img src={form.avatarUrl} alt="" /> : <span>{(form.name || "AI")[0]}</span>}
            <span className="model-avatar__cam"><Icon name="photo" size={14} /></span>
          </button>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && setFile(e.target.files[0]), (e.target.value = ""))} />
          <div className="field grow">
            <span className="label">Name</span>
            <input className="input" value={form.name} onChange={set("name")} maxLength={80} required autoFocus placeholder="Mila Arden" />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <span className="label">Main platform</span>
            <Select ariaLabel="Main platform" value={form.platform} onChange={set("platform")} options={PLATFORMS.map((p) => ({ value: p, label: p, icon: <BrandIcon id={platformIcon(p)} size={15} /> }))} />
          </div>
          <label className="field">
            <span className="label">Handle</span>
            <span className="input-affix"><span>@</span><input className="input" value={form.handle} onChange={set("handle")} maxLength={80} placeholder="mila.arden" /></span>
          </label>
        </div>
        <div className="field-row">
          <div className="field">
            <span className="label">Niche</span>
            <Select ariaLabel="Niche" value={form.niche} onChange={set("niche")} placeholder="Pick a niche" options={listOptions(NICHES, form.niche)} />
          </div>
          <div className="field">
            <span className="label">Generated with</span>
            <Select ariaLabel="Generated with" value={form.generator} onChange={set("generator")} placeholder="Pick a tool" options={listOptions(GENERATORS, form.generator)} searchable />
          </div>
        </div>
        <label className="field">
          <span className="label">Persona</span>
          <textarea className="input" rows={4} value={form.persona} onChange={set("persona")} maxLength={2000} placeholder="Age, look, voice, backstory, what they post and never post. The team writes captions from this." />
        </label>
        <div className="field">
          <span className="label">Status</span>
          <div className="seg" role="radiogroup" aria-label="Status">
            {CREATOR_STATUSES.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={form.status === s.id} className={form.status === s.id ? "is-active" : ""} onClick={() => set("status")(s.id)}>{s.name}</button>
            ))}
          </div>
        </div>
        <div className="dlg__actions">
          <button type="button" className="btn-g" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn-d" disabled={busy || !form.name.trim()}>{busy ? "Saving…" : editing ? "Save" : "Add model"}</button>
        </div>
      </form>
      {file && (
        <ImageCropper file={file} aspect={1} shape="circle" outputWidth={640} title="Position the face" busy={up.busy} progress={up.progress} error={up.error} onCancel={() => setFile(null)} onConfirm={saveAvatar} />
      )}
    </dialog>
  );
}

export default function Creators() {
  const session = useSession();
  const { me, workspace, error: meError } = useWorkspace(Boolean(session));
  const [models, setModels] = useState(null);
  const [filter, setFilter] = useState("all");
  const [dialog, setDialog] = useState(null);
  const [automating, setAutomating] = useState(null);
  const canEdit = workspace && can(workspace.role, "creators.manage");
  const canRun = workspace && can(workspace.role, "scheduler.publish");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/creators`)
      .then((d) => setModels(d.creators))
      .catch((err) => {
        toast.error("Couldn't load models", { body: err.message });
        setModels([]);
      });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);

  async function remove(m) {
    if (!(await confirmAction({ title: `Remove ${m.name}?`, body: "Her profile and persona are deleted from Esvyra. Content already in Drive stays where it is.", action: "Remove", danger: true }))) return;
    try {
      await api(`/workspaces/${workspace.id}/creators/${m.id}`, { method: "DELETE" });
      setModels((ms) => ms.filter((x) => x.id !== m.id));
      toast.info(`${m.name} removed`);
    } catch (err) {
      toast.error("Couldn't remove", { body: err.message });
    }
  }

  const upsert = (c) => setModels((ms) => (ms.some((x) => x.id === c.id) ? ms.map((x) => (x.id === c.id ? c : x)) : [c, ...ms]));

  const shell = (children) => (
    <AppShell
      eyebrow={workspace?.name ?? "Creators"}
      title="AI models"
      actions={canEdit ? <button type="button" className="btn-d" onClick={() => setDialog({})}><Icon name="plus" size={15} /> New model</button> : null}
    >
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!me || !models) return shell(<div className="model-grid">{[0, 1, 2].map((n) => <div key={n} className="box"><Skeleton h={64} w={64} /><Skeleton h={14} w="50%" style={{ marginTop: 14 }} /></div>)}</div>);

  const counts = Object.fromEntries(CREATOR_STATUSES.map((s) => [s.id, models.filter((m) => m.status === s.id).length]));
  const shown = models.filter((m) => filter === "all" || m.status === filter);

  return shell(
    <>
      <div className="toolbar rise">
        <div className="seg" role="group" aria-label="Show">
          <button type="button" className={filter === "all" ? "is-active" : ""} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All <span className="seg__count">{models.length}</span></button>
          {CREATOR_STATUSES.map((s) => (
            <button key={s.id} type="button" className={filter === s.id ? "is-active" : ""} aria-pressed={filter === s.id} onClick={() => setFilter(s.id)}>{s.name} <span className="seg__count">{counts[s.id]}</span></button>
          ))}
        </div>
      </div>

      {models.length === 0 ? (
        <div className="box empty-hero rise">
          <span className="empty-hero__icon"><Icon name="profile" size={22} /></span>
          <h2>No AI models yet</h2>
          <p className="muted">Each model gets a face, a persona the team writes from, and the platforms it posts on.</p>
          {canEdit ? <button type="button" className="btn-d" onClick={() => setDialog({})}>Create the first model</button> : <p className="small muted">A Manager or above adds models.</p>}
        </div>
      ) : (
        <div className="model-grid">
          {shown.map((m, i) => (
            <article key={m.id} className="model rise" style={{ "--i": i }}>
              <div className="model__top">
                <span className="model-avatar">{m.avatarUrl ? <img src={m.avatarUrl} alt="" loading="lazy" /> : <span>{m.name[0]}</span>}</span>
                <div className="model__id">
                  <h2 className="model__name">{m.name}</h2>
                  <p className="model__handle">
                    <BrandIcon id={platformIcon(m.platform)} size={13} />
                    {m.handle ? `@${m.handle}` : m.platform}
                  </p>
                </div>
                <span className={`tone ${STATUS_TONE[m.status]}`}>{CREATOR_STATUSES.find((s) => s.id === m.status)?.name}</span>
              </div>
              {m.persona ? <p className="model__persona">{m.persona}</p> : <p className="model__persona is-empty">No persona written yet.</p>}
              <dl className="model__facts">
                <div><dt>Niche</dt><dd>{m.niche || "—"}</dd></div>
                <div><dt>Generated with</dt><dd>{m.generator || "—"}</dd></div>
              </dl>
              {m.automation && (
                <div className="model__auto">
                  <div className="model__auto-top">
                    <span className={`tone ${STATE_TONE[m.automation.state]}`}>{STATE_LABELS[m.automation.state]}</span>
                    <StageRail stages={m.automation.stages} compact />
                  </div>
                  <p className="small muted model__auto-line">
                    {m.automation.brandName ? `Posts through ${m.automation.brandName}` : "Not linked to a brand"}
                    {" · "}
                    {m.automation.deviceIds.length ? `${m.automation.deviceIds.length} phone${m.automation.deviceIds.length === 1 ? "" : "s"}` : "No phones"}
                  </p>
                </div>
              )}
              {canEdit && (
                <div className="model__actions">
                  <button type="button" className="btn-g btn-sm" onClick={() => setDialog(m)}>Edit</button>
                  <button type="button" className="btn-g btn-sm" onClick={() => setAutomating(m)}>Automation</button>
                  <button type="button" className="btn-q" onClick={() => remove(m)}>Remove</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {automating && (
        <ModelAutomationDialog
          model={automating}
          workspaceId={workspace.id}
          canRun={canRun}
          onClose={() => setAutomating(null)}
          onSaved={(automation) => setModels((ms) => ms.map((x) => (x.id === automating.id ? { ...x, automation } : x)))}
        />
      )}
      {dialog && <ModelDialog model={dialog} workspaceId={workspace.id} userId={me.user.id} onClose={() => setDialog(null)} onSaved={upsert} />}
    </>,
  );
}
