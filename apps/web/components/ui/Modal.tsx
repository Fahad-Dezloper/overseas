"use client";
import { useEffect, useRef } from "react";
import { Close } from "./icons";

/**
 * Dialog on the browser's own <dialog>: focus stays inside, Escape closes it and focus returns to
 * the button that opened it. A sheet from the bottom on phones.
 */
export function Modal({ open, onClose, label, title, className, children }: { open: boolean; onClose: () => void; label: string; title?: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`modal ${className ?? ""}`} aria-label={label} onClose={onClose} onMouseDown={(e) => e.target === ref.current && onClose()}>
      {open && (
        <div className="modal-inner">
          {title && (
            <div className="modal-head">
              <h2>{title}</h2>
              <button className="icon-btn" aria-label="Close" onClick={onClose}>
                <Close size={16} />
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </dialog>
  );
}
