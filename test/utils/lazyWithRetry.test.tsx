import { Component, Suspense, type ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import lazyWithRetry from '../../src/utils/lazyWithRetry';
import { trackEvent } from '../../src/utils/analytics';
import { reportError } from '../../src/utils/errorTracking';

vi.mock('../../src/utils/analytics', () => ({
  trackEvent: vi.fn(),
  initAnalytics: vi.fn(),
}));

vi.mock('../../src/utils/errorTracking', () => ({
  reportError: vi.fn(),
  initErrorTracking: vi.fn(),
}));

const CHUNK_ERROR = 'Failed to fetch dynamically imported module: /assets/Home-abc123.js';

class Catch extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <p>caught: {this.state.error.message}</p> : this.props.children;
  }
}

/** sessionStorage as a browser with site data blocked exposes it: every call throws. */
function blockSessionStorage() {
  const denied = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(denied);
}

function renderLazy(importFn: () => Promise<never>) {
  const Page = lazyWithRetry(importFn);
  render(
    <Catch>
      <Suspense fallback={<p>loading</p>}>
        <Page />
      </Suspense>
    </Catch>
  );
}

describe('lazyWithRetry', () => {
  const originalLocation = window.location;
  const reload = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(window, 'location', {
      value: { ...originalLocation, pathname: '/projects', reload },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it('reloads once on a stale chunk, without an error report, and keeps the page waiting meanwhile', async () => {
    renderLazy(() => Promise.reject(new Error(CHUNK_ERROR)));

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem('chunk-retry')).toMatch(/^\d{13}$/);
    expect(trackEvent).toHaveBeenCalledWith('error:chunk-load', {
      message: CHUNK_ERROR.slice(0, 100),
      retry: 'first',
      path: '/projects',
    });
    // The reload recovers it: an error report here would page for a page that healed itself.
    expect(reportError).not.toHaveBeenCalled();
    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('gives up after the reload, handing the error to the boundary and keeping the marker', async () => {
    sessionStorage.setItem('chunk-retry', String(Date.now()));
    renderLazy(() => Promise.reject(new Error(CHUNK_ERROR)));

    expect(await screen.findByText(`caught: ${CHUNK_ERROR}`)).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    // Kept, so a reload from the boundary's button that fails again does not start a loop.
    expect(sessionStorage.getItem('chunk-retry')).not.toBeNull();
    expect(trackEvent).toHaveBeenCalledWith('error:chunk-load', expect.objectContaining({ retry: 'second' }));
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), 'unhandled-error');
  });

  it.each([
    ['ChunkLoadError name', Object.assign(new Error('Loading chunk 7 failed'), { name: 'ChunkLoadError' })],
    ['Safari wording', new Error('Importing a module script failed.')],
    ['Firefox wording', new Error('error loading dynamically imported module: /assets/x.js')],
  ])('treats the %s as a stale chunk', async (_name, error) => {
    renderLazy(() => Promise.reject(error));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  // A visitor who blocks site data: sessionStorage throws, so the one reload cannot be remembered.
  it('without sessionStorage, hands a stale chunk to the boundary instead of risking a reload loop', async () => {
    blockSessionStorage();
    renderLazy(() => Promise.reject(new Error(CHUNK_ERROR)));

    expect(await screen.findByText(`caught: ${CHUNK_ERROR}`)).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenCalledWith(
      'error:chunk-load',
      expect.objectContaining({ retry: 'no-storage' })
    );
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), 'unhandled-error');
  });

  it.each([
    ['older than the window', () => String(Date.now() - 61_000)],
    ['written by an earlier build', () => '1'],
    ['unreadable', () => 'not-a-date'],
  ])('grants one reload again when the marker is %s', async (_name, marker) => {
    sessionStorage.setItem('chunk-retry', marker());
    renderLazy(() => Promise.reject(new Error(CHUNK_ERROR)));

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(reportError).not.toHaveBeenCalled();
  });

  it('passes any other error straight to the boundary, without reloading or tracking', async () => {
    renderLazy(() => Promise.reject(new Error('boom')));

    expect(await screen.findByText('caught: boom')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();
  });
});

describe('lazyWithRetry: a chunk that loads', () => {
  const originalLocation = window.location;
  const reload = vi.fn();
  const Loaded = { default: () => <p>page</p> };

  function renderLoaded() {
    const Page = lazyWithRetry(() => Promise.resolve(Loaded));
    const view = render(
      <Catch>
        <Suspense fallback={<p>loading</p>}>
          <Page />
        </Suspense>
      </Catch>
    );
    return view;
  }

  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(window, 'location', {
      value: { ...originalLocation, pathname: '/projects', reload },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it('announces nothing when no reload preceded it', async () => {
    renderLoaded();
    expect(await screen.findByText('page')).toBeInTheDocument();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('announces the recovery once after the automatic reload, and keeps the marker', async () => {
    const reloadedAt = Date.now();
    sessionStorage.setItem('chunk-retry', String(reloadedAt));

    renderLoaded().unmount();
    renderLoaded();
    expect(await screen.findByText('page')).toBeInTheDocument();

    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith('error:chunk-load-recovered', { path: '/projects' });
    expect(sessionStorage.getItem('chunk-retry')).toBe(`${reloadedAt}:recovered`);
  });

  // The loop this guards: one chunk loads, another never does. If a loaded chunk (or the app
  // mounting) dropped the marker, every load would be granted a reload of its own.
  it('does not grant another reload to a chunk that keeps failing', async () => {
    sessionStorage.setItem('chunk-retry', String(Date.now()));

    renderLoaded();
    expect(await screen.findByText('page')).toBeInTheDocument();
    renderLazy(() => Promise.reject(new Error(CHUNK_ERROR)));

    expect(await screen.findByText(`caught: ${CHUNK_ERROR}`)).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), 'unhandled-error');
  });

  it('still renders where sessionStorage throws', async () => {
    blockSessionStorage();
    renderLoaded();
    expect(await screen.findByText('page')).toBeInTheDocument();
    expect(trackEvent).not.toHaveBeenCalled();
  });
});
