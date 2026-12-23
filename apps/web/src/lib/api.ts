import { authStore } from './auth';

const DEFAULT_PROD_API = 'https://construction-stl.up.railway.app';
const rawApiUrl = (import.meta as any).env?.VITE_API_URL as string | undefined;
const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const effectiveBase =
  rawApiUrl && !rawApiUrl.includes('construction-api-production.up.railway.app')
    ? rawApiUrl
    : !isLocalHost && typeof window !== 'undefined'
      ? DEFAULT_PROD_API
      : '';

const API_BASE = effectiveBase
  ? `${effectiveBase.replace(/\/$/, '').replace(/\/api\/v1$/, '')}/api/v1`
  : '/api/v1';

export function resolveFileUrl(url: string): string {
  if (!url) return url;
  const apiOrigin = effectiveBase
    ? effectiveBase.replace(/\/$/, '').replace(/\/api\/v1$/, '')
    : '';
  if (url.startsWith('/') && apiOrigin) {
    return `${apiOrigin}${url}`;
  }
  if (!isLocalHost && apiOrigin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url)) {
    return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, apiOrigin);
  }
  return url;
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const { refreshToken, user } = authStore.getState();
  if (!refreshToken) {
    authStore.clearSession();
    return null;
  }

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        authStore.clearSession();
        return null;
      }
      const data = await res.json();
      authStore.setSession({
        user,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
      return data.accessToken as string;
    } catch {
      authStore.clearSession();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const { accessToken } = authStore.getState();
  const headers = new Headers(options.headers || {});
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/login')) {
    const newAccess = await refreshAccessToken();
    if (newAccess) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let message = data.message || `Request failed with ${res.status}`;
    if (Array.isArray(data.details) && data.details.length > 0) {
      const detailText = data.details
        .map((d: any) => (d.path ? `${d.path}: ${d.message}` : d.message))
        .join('; ');
      message = `${message} (${detailText})`;
    }
    const err: any = new Error(message);
    err.statusCode = res.status;
    err.code = data.code;
    err.details = data.details;
    throw err;
  }
  return data as T;
}

export async function apiDownload(path: string, fallbackFileName: string): Promise<void> {
  const { accessToken } = authStore.getState();
  const headers = new Headers();
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    throw new Error(`Export failed with status ${res.status}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function getFileContentUrl(fileId: string): string {
  return `${API_BASE}/files/${fileId}/content`;
}

export async function apiUploadFile(
  file: File,
  purpose:
    | 'COMPANY_LOGO'
    | 'COMPANY_SIGNATURE'
    | 'EXPENSE_RECEIPT'
    | 'DAILY_REPORT_PHOTO'
    | 'DILAPIDATION_PHOTO'
    | 'SNAG_PHOTO'
    | 'PROJECT_DRAWING'
    | 'RFI_ATTACHMENT'
    | 'SITE_INSTRUCTION_ATTACHMENT'
    | 'DOCUMENT_PDF',
): Promise<{ fileId: string; fileName: string; mimeType: string; size: number; url: string }> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsDataURL(file);
  });

  return apiFetch('/files/upload', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      purpose,
      base64,
    }),
  });
}

