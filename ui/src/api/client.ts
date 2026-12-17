// One HTTP helper for every call to the brain. Same origin (the page is served by the brain on 127.0.0.1).
// Headers rules (brain/rise/app.py):
//   - JSON bodies: Content-Type application/json (need_json rejects other types; CSRF guard).
//   - X-Rise: 1 on uploads, profile photo, file browser (/api/fs/*), computer (/api/vm*) and the Files iframe calls.

import { t } from '../i18n';

function translateDetail(m: string): string {
  try {
    if (!/[\uac00-\ud7a3]/.test(m)) return m;
    const whole = t(m);
    if (whole !== m) return whole;
    const only = /^(.+) 화면에서만 (볼|올릴) 수 있음$/.exec(m);
    if (only) return t(only[2] === '볼' ? '{app} 화면에서만 볼 수 있음' : '{app} 화면에서만 올릴 수 있음').split('{app}').join(only[1]);
    const late = /^로그인 시간 초과\. (.+)에서 다시 연결하세요$/.exec(m);
    if (late) return t('로그인 시간 초과. {app}에서 다시 연결하세요').split('{app}').join(late[1]);
    // "<known sentence>: detail" or "<known sentence> (detail)": translate the known head, keep the detail as it came
    const head = /^(.+?)(:\s*| \()(.*)$/s.exec(m);
    if (head) {
      const h = t(head[1]) !== head[1] ? t(head[1]) : t(head[1] + ':');
      if (h !== head[1] && h !== head[1] + ':') return head[2].startsWith(':') ? `${h.replace(/:$/, '')}: ${head[3]}` : `${h} (${head[3]}`;
    }
    return m;
  } catch { return m; }
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    // The brain writes its error details in Korean (e.g. "대화를 찾을 수 없음"): show them in the screen language when the
    // tables know the sentence; anything else (a plugin's own error text) stays as it came.
    super(translateDetail(message));
    this.status = status;
  }
}

export interface RequestOptions {
  body?: unknown;          // JSON-encoded when not a Blob/FormData/string
  rise?: boolean;          // send X-Rise: 1
  raw?: BodyInit;          // send as-is (e.g. a JPEG blob); overrides body
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export async function request<T = unknown>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.rise) headers['X-Rise'] = '1';
  let body: BodyInit | undefined = opts.raw;
  if (body === undefined && opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(path, { method, headers, body, signal: opts.signal });
  if (!res.ok) throw new ApiError(res.status, await errorText(res));
  if (res.status === 204) return undefined as T;
  const type = res.headers.get('content-type') ?? '';
  return (type.includes('application/json') ? res.json() : res.text()) as Promise<T>;
}

// FastAPI error bodies are {"detail": "..."}; fall back to the raw text or the status code.
async function errorText(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const d = JSON.parse(text) as { detail?: unknown };
    if (typeof d.detail === 'string') return d.detail;
  } catch { /* not JSON */ }
  return text || `HTTP ${res.status}`;
}

export const api = {
  get: <T = unknown>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
  post: <T = unknown>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  patch: <T = unknown>(path: string, body: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body }),
  del: <T = unknown>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
  put: <T = unknown>(path: string, body: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
};

// DELETE that returns one response header (plugin disconnect reads X-Revoked). The body is not needed.
export async function delHeader(path: string, name: string): Promise<string | null> {
  const res = await fetch(path, { method: 'DELETE' });
  if (!res.ok) throw new ApiError(res.status, await errorText(res));
  return res.headers.get(name);
}

// Query-string helper that drops empty values.
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
}
