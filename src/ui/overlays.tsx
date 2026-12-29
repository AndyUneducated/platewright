/** Dialogs and short messages. */

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useT } from "../i18n";
import { shorten } from "../model/names";
import { dismissToast, useDialog, useToasts, useUi, type DialogRequest } from "../state/ui";

export function DialogHost() {
  const request = useDialog((s) => s.request);
  return request ? <Dialog key={request.title + (request.input ?? "")} request={request} /> : null;
}

/** The second click of a double click on a tile lands beside the dialog that the first one has opened, and does not mean it. */
const SETTLE_MS = 500;

function Dialog({ request }: { request: DialogRequest }) {
  const ref = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const openedAt = useRef(0);
  const [value, setValue] = useState(request.input ?? "");
  const choice = request.otherLabel !== undefined;
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    el?.querySelector("input")?.select();
    if (choice) confirm.current?.focus();
    openedAt.current = performance.now();
  }, [choice]);
  /** The backdrop belongs to the dialog element, and so does its padding: only the place tells them apart. */
  const onClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (!choice || e.target !== e.currentTarget || performance.now() - openedAt.current < SETTLE_MS) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) request.resolve(null);
  };
  return (
    <dialog ref={ref} aria-label={request.title} onClick={onClick} onCancel={(e) => { e.preventDefault(); request.resolve(null); }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          request.resolve({ button: "confirm", value });
        }}
      >
        <h2>{request.title}</h2>
        {request.message ? <p>{request.message}</p> : null}
        {request.input !== undefined ? <input aria-label={request.title} value={value} maxLength={200} onChange={(e) => setValue(e.target.value)} /> : null}
        <div className="dialog-btns">
          {request.cancelLabel ? <button type="button" className="ghost" onClick={() => request.resolve(null)}>{request.cancelLabel}</button> : null}
          {request.otherLabel ? <button type="button" className="ghost" onClick={() => request.resolve({ button: "other", value })}>{request.otherLabel}</button> : null}
          <button type="submit" ref={confirm} className={request.danger ? "primary danger" : "primary"} disabled={request.input !== undefined && !value.trim()}>{request.confirmLabel}</button>
        </div>
      </form>
    </dialog>
  );
}

export function Toasts() {
  const { t } = useT();
  const toasts = useToasts((s) => s.toasts);
  const opening = useUi((s) => s.opening);
  const asking = useDialog((s) => s.request !== null); // nothing opens before the answer
  return (
    <div className="toasts" role="status" aria-live="polite">
      {opening && !asking ? <div className="toast late" data-testid="opening"><span>{t("templates.opening", { name: shorten(opening) })}</span></div> : null}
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
