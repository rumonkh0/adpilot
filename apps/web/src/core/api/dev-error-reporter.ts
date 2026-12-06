interface DevClientErrorPayload {
  source: string;
  message: string;
  requestId?: string;
  details?: unknown;
  stack?: string;
}

/**
 * In Vite dev mode, forwards client-side errors (such as CONTRACT_MISMATCH or
 * uncaught React/runtime errors) to the Vite dev server so they appear in the
 * `pnpm dev` terminal alongside backend logs.
 */
export function reportDevClientError(payload: DevClientErrorPayload): void {
  if (!import.meta.env.DEV) return;
  try {
    void fetch('/__dev/client-error', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Never let dev logging interfere with app execution
  }
}

export function installDevErrorListeners(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return;

  window.addEventListener('error', (event) => {
    const err = event.error instanceof Error ? event.error : undefined;
    reportDevClientError({
      source: 'window.error',
      message: event.message || err?.message || 'Uncaught window error',
      stack: err?.stack,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
    reportDevClientError({
      source: 'unhandledrejection',
      message,
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}
