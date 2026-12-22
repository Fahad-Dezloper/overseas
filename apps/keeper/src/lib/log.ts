/** Structured one-line JSON logs: `{"t":"…","level":"info","svc":"relayer","msg":"…",…}`. */
export type Fields = Record<string, unknown>;

export interface Logger {
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields): void;
  error(msg: string, fields?: Fields): void;
  child(svc: string): Logger;
}

function write(level: string, svc: string, msg: string, fields: Fields = {}): void {
  const line = JSON.stringify({ t: new Date().toISOString(), level, svc, msg, ...fields }, (_k, v) =>
    typeof v === "bigint" ? v.toString() : v instanceof Error ? v.message : v,
  );
  (level === "error" ? process.stderr : process.stdout).write(line + "\n");
}

export function logger(svc: string): Logger {
  return {
    info: (m, f) => write("info", svc, m, f),
    warn: (m, f) => write("warn", svc, m, f),
    error: (m, f) => write("error", svc, m, f),
    child: (s) => logger(`${svc}.${s}`),
  };
}
