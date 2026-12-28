/** Dialogs and short messages. */

import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { shorten } from "../model/names";
import { dismissToast, useDialog, useToasts, useUi, type DialogRequest } from "../state/ui";

export function DialogHost() {
  const request = useDialog((s) => s.request);
  return request ? <Dialog key={request.title + (request.input ?? "")} request={request} /> : null;
}

function Dialog({ request }: { request: DialogRequest }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(request.input ?? "");
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    el?.querySelector("input")?.select();
  }, []);
  return (
    <dialog ref={ref} aria-label={request.title} onCancel={(e) => { e.preventDefault(); request.resolve(null); }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          request.resolve(value);
        }}
      >
        <h2>{request.title}</h2>
        {request.message ? <p>{request.message}</p> : null}
        {request.input !== undefined ? <input aria-label={request.title} value={value} maxLength={200} onChange={(e) => setValue(e.target.value)} /> : null}
        <div className="dialog-btns">
          {request.cancelLabel ? <button type="button" className="ghost" onClick={() => request.resolve(null)}>{request.cancelLabel}</button> : null}
          <button type="submit" className={request.danger ? "primary danger" : "primary"} disabled={request.input !== undefined && !value.trim()}>{request.confirmLabel}</button>
        </div>
      </form>
    </dialog>
  );
}

export function Toasts() {
  const { t } = useT();
  const toasts = useToasts((s) => s.toasts);
  const opening = useUi((s) => s.opening);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {opening ? <div className="toast late" data-testid="opening"><span>{t("templates.opening", { name: shorten(opening) })}</span></div> : null}
      {toasts.map((x) => (
        <div key={x.id} className={`toast ${x.kind}`}>
          <span>{x.text}</span>
          {x.action ? (
            <button
              type="button"
              className="act"
              onClick={() => {
                x.action?.run();
                dismissToast(x.id);
              }}
            >
              {x.action.label}
            </button>
          ) : null}
          <button type="button" aria-label={t("action.dismiss")} onClick={() => dismissToast(x.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
