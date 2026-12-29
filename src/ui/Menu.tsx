/** A button that opens a list to choose one entry from: places in the template list, themes in the header. */

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "../i18n";
import { fold } from "../templates/library";

export interface MenuOption<T extends string> {
  value: T;
  label: string;
  /** Decoration before the label. */
  icon?: ReactNode;
  count?: number;
  /** More words that the filter box finds it by. */
  search?: string;
}

/** Longer lists get a box to filter them by typing. */
const FILTER_FROM = 13;
const PAGE = 8;

export function Menu<T extends string>({ label, value, options, onChange, className = "", testId }: {
  /** What is chosen here. Screen readers hear it with the current choice. */
  label: string;
  value: T;
  options: MenuOption<T>[];
  onChange(value: T): void;
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("pointerdown", outside);
    return () => removeEventListener("pointerdown", outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  return (
    <div
      ref={box}
      className={`menu ${className}`}
      data-testid={testId}
      onBlur={(e) => {
        // Safari names no new place when a button is clicked; clicks are dealt with above.
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          e.stopPropagation(); // the arrows would move the selected layer
          setOpen(true);
        }}
      >
        {current?.icon}
        <span className="menu-now">{current?.label}</span>
        <Chevron />
      </button>
      {open ? (
        <>
          <div className="menu-scrim" aria-hidden="true" onClick={close} />
          <Popup id={id} label={label} value={value} options={options} onClose={close} onPick={(next) => {
            close();
            if (next !== value) onChange(next);
          }} />
        </>
      ) : null}
    </div>
  );
}

function Popup<T extends string>({ id, label, value, options, onPick, onClose }: {
  id: string;
  label: string;
  value: T;
  options: MenuOption<T>[];
  onPick(value: T): void;
  onClose(): void;
}) {
  const { t } = useT();
  const filtered = options.length >= FILTER_FROM;
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return options.filter((o) => {
      const text = fold(`${o.label} ${o.search ?? ""}`);
      return words.every((w) => text.includes(w));
    });
  }, [options, query]);
  const [active, setActive] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const list = useRef<HTMLUListElement>(null);
  // Where the pointer last was. A list that scrolls under a resting pointer reports a move in some browsers,
  // and that must not take the place away from the keyboard.
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const filter = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // On a touch screen the filter box would bring up the keyboard, which hides half of the list.
    const field = matchMedia("(pointer: coarse)").matches ? null : filter.current;
    (field ?? list.current)?.focus({ preventScroll: true });
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, []);

  const move = (to: number) => {
    const index = Math.min(shown.length - 1, Math.max(0, to));
    setActive(index);
    list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // The end of a word composed with an input method is no choice.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    // The editor has shortcuts of its own: arrows move the selected layer, Delete removes it.
    if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
    const typing = e.target === filter.current;
    const steps: Record<string, number> = { ArrowDown: active + 1, ArrowUp: active - 1, PageDown: active + PAGE, PageUp: active - PAGE, Home: 0, End: shown.length - 1 };
    const to = steps[e.key];
    if (to !== undefined) move(to);
    else if (e.key === "Escape") onClose();
    else if ((e.key === "Enter" || (e.key === " " && !typing)) && !(e.target instanceof HTMLButtonElement)) {
      const option = shown[active];
      if (option) onPick(option.value);
    } else if (!typing && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // A letter goes to the next entry that starts with it.
      const next = [...shown.keys()].map((i) => (active + 1 + i) % shown.length).find((i) => fold(shown[i]!.label).startsWith(fold(e.key)));
      if (next !== undefined) move(next);
      return;
    } else return;
    e.preventDefault();
  };

  const activeId = shown[active] ? `${id}-${active}` : undefined;
  return (
    <div className="menu-pop" onKeyDown={onKeyDown}>
      <div className="menu-head">
        <b>{label}</b>
        <button type="button" aria-label={t("action.dismiss")} onClick={onClose}>×</button>
      </div>
      {filtered ? (
        <input
          ref={filter}
          className="search"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={id}
          aria-activedescendant={activeId}
          aria-label={t("menu.filter")}
          placeholder={t("menu.filter")}
          value={query}
          autoComplete="off"
          spellCheck={false}
          autoCorrect="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
        />
      ) : null}
      <ul ref={list} id={id} role="listbox" tabIndex={-1} aria-label={label} aria-activedescendant={activeId}>
        {shown.map((o, i) => (
          <li
            key={o.value}
            id={`${id}-${i}`}
            role="option"
            aria-selected={o.value === value}
            data-value={o.value}
            className={i === active ? "active" : undefined}
            onPointerMove={(e) => {
              const was = pointer.current;
              pointer.current = { x: e.clientX, y: e.clientY };
              if (was && (was.x !== e.clientX || was.y !== e.clientY) && i !== active) setActive(i);
            }}
            onClick={() => onPick(o.value)}
          >
            {o.icon}
            <span className="menu-name">{o.label}</span>
            {o.count === undefined ? null : <small>{o.count}</small>}
            <svg className="check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.500 6.500 12 13 4.500" /></svg>
          </li>
        ))}
      </ul>
      {shown.length === 0 ? <p className="empty">{t("menu.none")}</p> : null}
    </div>
  );
}

/** Points down; the style sheet turns it. */
export function Chevron() {
  return <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>;
}
