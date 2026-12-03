import { useEffect, useRef, useState } from "react";

// confirmAction({ title, body, action, danger, input }) → Promise<boolean | string>
// A styled replacement for window.confirm. With `input`, the person types a
// value (for example the workspace name) and the promise resolves to it.
let push = null;

export function confirmAction(opts) {
  return new Promise((resolve) => {
    if (!push) return resolve(window.confirm(opts.title));
    push({ ...opts, resolve });
  });
}

export function ConfirmHost() {
  const [req, setReq] = useState(null);
  const [value, setValue] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    push = (r) => {
      setValue("");
      setReq(r);
    };
    return () => {
      push = null;
    };
  }, []);

  useEffect(() => {
    if (req && !ref.current?.open) ref.current?.showModal();
  }, [req]);

  function close(result) {
    ref.current?.close();
    req?.resolve(result);
    setReq(null);
  }

  const needs = req?.input?.match;
  const ok = needs ? value.trim() === needs : !req?.input || value.trim().length > 0;

  return (
    <dialog ref={ref} className="confirm" onCancel={(e) => { e.preventDefault(); close(false); }}>
      {req && (
        <form method="dialog" onSubmit={(e) => { e.preventDefault(); if (ok) close(req.input ? value.trim() : true); }}>
          <h2 className="confirm__title">{req.title}</h2>
          {req.body && <p className="confirm__body">{req.body}</p>}
          {req.input && (
            <label className="confirm__field">
              <span>{req.input.label}</span>
              <input className="input" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={req.input.placeholder} />
            </label>
          )}
          <div className="confirm__actions">
            <button type="button" className="btn-g" onClick={() => close(false)}>Cancel</button>
            <button type="submit" className={req.danger ? "btn-d btn-d--danger" : "btn-d"} disabled={!ok} autoFocus={!req.input}>
              {req.action ?? "Confirm"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
