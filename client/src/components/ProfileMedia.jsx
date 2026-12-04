import { useEffect, useRef, useState } from "react";
import { BANNER_PRESETS, bannerOf, changeAvatar, changeBanner, chooseBannerPreset, removeAvatar } from "../lib/profileMedia.js";
import { friendlyStorageError } from "../lib/storage.js";
import { toast } from "./feedback/toast.js";
import ImageCropper from "./ImageCropper.jsx";
import "./media.css";

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

// Popover menu that closes on outside click or Escape.
function Menu({ label, className = "", iconOnly = false, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div className={`pmenu ${className}`} ref={ref}>
      <button
        type="button"
        className={`pmenu__trigger${iconOnly ? " pmenu__trigger--icon" : ""}`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <CameraIcon />
        {!iconOnly && <span>{label}</span>}
      </button>
      {open && (
        <div className="pmenu__panel" role="menu" onClick={(e) => e.target.closest("[data-close]") && setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

// Shared pick → crop → upload flow for one kind of profile image.
function useImageFlow(kind, user) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  function pick(f) {
    if (!f) return;
    // Any size is fine: the cropper re-encodes it to a small WebP or JPEG.
    if (!f.type.startsWith("image/")) return toast.error("Can't use that file", { body: `${f.name} isn't an image.` });
    setError("");
    setProgress(0);
    setFile(f);
  }

  async function save(blob) {
    setBusy(true);
    setError("");
    try {
      await (kind === "avatar" ? changeAvatar(user, blob, setProgress) : changeBanner(user, blob, setProgress));
      toast.success(kind === "avatar" ? "Profile photo updated" : "Cover image updated");
      setFile(null);
    } catch (err) {
      setError(friendlyStorageError(err));
    } finally {
      setBusy(false);
    }
  }

  const inputEl = (
    <input ref={input} type="file" accept="image/*" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
  );
  const cropper = file && (
    <ImageCropper
      key={file.name + file.size}
      file={file}
      title={kind === "avatar" ? "Position your photo" : "Position your cover"}
      aspect={kind === "avatar" ? 1 : 5}
      shape={kind === "avatar" ? "circle" : "rect"}
      outputWidth={kind === "avatar" ? 512 : 2000}
      busy={busy}
      progress={progress}
      error={error}
      onCancel={() => (setFile(null), setError(""))}
      onConfirm={save}
    />
  );
  return { open: () => input.current?.click(), pick, inputEl, cropper };
}

/**
 * Fills a banner element with the person's cover (uploaded image or a preset
 * backdrop) and adds an "Edit cover" menu. Drag an image onto the banner to use it.
 * Render inside the banner container, e.g. <div className="profile-hero__banner"><CoverEditor user={user} /></div>.
 */
export function CoverEditor({ user }) {
  const flow = useImageFlow("banner", user);
  const [over, setOver] = useState(false);
  const banner = bannerOf(user);

  async function preset(p) {
    try {
      await chooseBannerPreset(user, p.id);
      toast.success("Cover updated", { body: p.label });
    } catch (err) {
      toast.error("Couldn't change the cover", { body: friendlyStorageError(err) });
    }
  }

  return (
    <div
      className={`cover${over ? " is-dragover" : ""}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        flow.pick(e.dataTransfer.files?.[0]);
      }}
    >
      {banner.type === "image" ? (
        <img className="cover__img" src={banner.url} alt="" />
      ) : (
        <span className={`cover__preset cover__preset--${banner.preset.id}`} style={{ backgroundImage: banner.preset.css }} aria-hidden="true" />
      )}
      <span className="cover__drop" aria-hidden="true">Drop to use as your cover</span>
      <Menu label="Edit cover" className="cover__menu">
        <button type="button" role="menuitem" className="pmenu__item" data-close onClick={flow.open}>
          Upload an image
        </button>
        <p className="pmenu__label">Or pick a backdrop</p>
        <div className="pmenu__swatches">
          {BANNER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitemradio"
              aria-checked={banner.type === "preset" && banner.preset.id === p.id}
              className="pmenu__swatch"
              style={{ backgroundImage: p.css }}
              title={p.label}
              aria-label={p.label}
              data-close
              onClick={() => preset(p)}
            />
          ))}
        </div>
      </Menu>
      {flow.inputEl}
      {flow.cropper}
    </div>
  );
}

/** Camera button that sits on an avatar: upload a new photo or go back to the default. */
export function AvatarEditor({ user }) {
  const flow = useImageFlow("avatar", user);
  const hasCustom = Boolean(user?.user_metadata?.esvyra_avatar_url);

  async function remove() {
    try {
      await removeAvatar(user);
      toast.success("Photo removed");
    } catch (err) {
      toast.error("Couldn't remove the photo", { body: friendlyStorageError(err) });
    }
  }

  return (
    <>
      <Menu label="Change profile photo" iconOnly className="avatar-edit">
        <button type="button" role="menuitem" className="pmenu__item" data-close onClick={flow.open}>
          Upload a new photo
        </button>
        {hasCustom && (
          <button type="button" role="menuitem" className="pmenu__item pmenu__item--danger" data-close onClick={remove}>
            Remove photo
          </button>
        )}
      </Menu>
      {flow.inputEl}
      {flow.cropper}
    </>
  );
}
