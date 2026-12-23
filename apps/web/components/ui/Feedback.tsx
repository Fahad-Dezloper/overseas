import { Info, Refresh, Warning } from "./icons";

/** Message box used for every problem on screen. `role` follows the tone so errors are read out. */
export function Note({ tone = "info", children, action }: { tone?: "info" | "warn" | "bad" | "good"; children: React.ReactNode; action?: { label: string; onClick: () => void } }) {
  return (
    <div className={`note ${tone}`} role={tone === "bad" ? "alert" : undefined}>
      {tone === "info" || tone === "good" ? <Info size={16} /> : <Warning size={16} />}
      <div className="grow">{children}</div>
      {action && (
        <button className="btn sm" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}

/** Centred text for lists and panels with nothing to show, or that failed to load. */
export function Empty({ title, children, error, onRetry }: { title: string; children?: React.ReactNode; error?: boolean; onRetry?: () => void }) {
  return (
    <div className="empty" role={error ? "alert" : undefined}>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {onRetry && (
        <button className="btn sm" onClick={onRetry}>
          <Refresh size={13} /> Try again
        </button>
      )}
    </div>
  );
}

export const Skeleton = ({ width, height = 14 }: { width: number | string; height?: number }) => <span className="skel" style={{ width, height }} aria-hidden />;
