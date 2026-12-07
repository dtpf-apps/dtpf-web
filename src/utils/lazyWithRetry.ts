import { lazy, type ComponentType } from 'react';
import { trackEvent } from 'utils/analytics';
import { reportError } from 'utils/errorTracking';
import { isChunkError } from 'utils/chunkError';

const RETRY_KEY = 'chunk-retry';
const RECOVERED_SUFFIX = ':recovered';

/**
 * How long after the automatic reload a chunk that fails again counts as "the reload did not
 * fix it". The marker expires by age and is never cleared when the app mounts: the app mounts
 * before the chunk can fail a second time, so clearing it there granted a fresh reload to every
 * load, and a client that could never fetch the chunk reloaded without end.
 */
const RETRY_WINDOW_MS = 60_000;

interface RetryMarker {
  at: number;
  recovered: boolean;
}

// sessionStorage throws where the visitor blocks site data. The marker is what stops a second
// reload, so when it cannot be kept the error goes to the boundary, whose Reload button is the
// same way out, instead of risking a reload loop.

function readMarker(): RetryMarker | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(RETRY_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  const at = Number.parseInt(raw, 10);
  if (!Number.isFinite(at) || Date.now() - at > RETRY_WINDOW_MS) return null;
  return { at, recovered: raw.endsWith(RECOVERED_SUFFIX) };
}

function writeMarker(value: string): boolean {
  try {
    sessionStorage.setItem(RETRY_KEY, value);
    return true;
  } catch {
    return false;
  }
}

/** A chunk that loads after the automatic reload is the recovery: said once per reload. */
function noteRecovery(): void {
  const marker = readMarker();
  if (!marker || marker.recovered) return;
  writeMarker(`${marker.at}${RECOVERED_SUFFIX}`);
  trackEvent('error:chunk-load-recovered', { path: window.location.pathname });
}

export default function lazyWithRetry(importFn: () => Promise<{ default: ComponentType<object> }>) {
  return lazy(() =>
    importFn().then(
      (loaded) => {
        noteRecovery();
        return loaded;
      },
      (error: unknown) => {
        if (!(error instanceof Error) || !isChunkError(error)) throw error;

        const reloaded = readMarker() !== null;
        const reloading = !reloaded && writeMarker(String(Date.now()));

        trackEvent('error:chunk-load', {
          message: error.message.slice(0, 100),
          retry: reloading ? 'first' : reloaded ? 'second' : 'no-storage',
          path: window.location.pathname,
        });

        if (reloading) {
          // The reload recovers a stale chunk hash: not an error anyone can act on.
          window.location.reload();
          return new Promise(() => {});
        }

        // The reload did not fix it, or could not be attempted: the visitor is left with the
        // boundary. The marker stays, so nothing reloads by itself again inside the window.
        reportError(error, 'unhandled-error');
        throw error;
      }
    )
  );
}
