"use client";
import { useSyncExternalStore } from "react";
import { dismiss, toasts, type Toast } from "@/lib/toast";
import { Check, Close, External, Info } from "./icons";

const EMPTY: Toast[] = [];

export function Toaster() {
  const list = useSyncExternalStore(toasts.subscribe, toasts.get, () => EMPTY);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast" data-kind={t.kind}>
          <div style={{ paddingTop: 2 }}>
            {t.kind === "pending" ? <span className="spinner" /> : t.kind === "success" ? <Check className="up" /> : <Info className={t.kind === "error" ? "down" : "muted"} />}
          </div>
          <div className="grow">
            <div className="toast-title">{t.title}</div>
            {t.body && <div className="toast-body">{t.body}</div>}
            {t.href && (
              <div className="toast-body">
                <a href={t.href} target="_blank" rel="noreferrer">
                  {t.hrefLabel ?? "Open"} <External size={11} />
                </a>
              </div>
            )}
          </div>
          <button className="icon-btn" style={{ width: 20, height: 20 }} aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <Close size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
