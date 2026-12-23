"use client";
import { useSyncExternalStore } from "react";
import { dismiss, toasts, type Toast } from "@/lib/toast";
import { Check, Close, External, Info, Warning } from "./icons";

const EMPTY: Toast[] = [];

const ICON = {
  pending: <span className="spinner" />,
  success: <Check size={16} className="up" />,
  error: <Warning size={16} className="down" />,
  info: <Info size={16} className="muted" />,
};

export function Toaster() {
  const list = useSyncExternalStore(toasts.subscribe, toasts.get, () => EMPTY);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast">
          <span className="toast-icon">{ICON[t.kind]}</span>
          <div className="grow">
            <div className="toast-title">{t.title}</div>
            {t.body && <div className="toast-body">{t.body}</div>}
            {t.href && (
              <a className="link" href={t.href} target="_blank" rel="noreferrer">
                {t.hrefLabel ?? "Open"} <External size={11} />
              </a>
            )}
          </div>
          <button className="icon-btn sm" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <Close size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
