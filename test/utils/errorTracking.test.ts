let errorTracking: typeof import('../../src/utils/errorTracking');

function resetModule() {
  vi.resetModules();
  vi.restoreAllMocks();
}

describe('errorTracking', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    resetModule();
    vi.useFakeTimers();
    global.fetch = vi.fn().mockResolvedValue({});
    errorTracking = await import('../../src/utils/errorTracking');
  });

  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
    resetModule();
  });

  describe('initErrorTracking', () => {
    it('posts reports to the endpoint it was given', () => {
      errorTracking.initErrorTracking('/api/v1/client-errors');
      errorTracking.reportError(new Error('test'));
      vi.advanceTimersByTime(2000);
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/v1/client-errors',
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('does not re-initialize on second call', () => {
      errorTracking.initErrorTracking('/first');
      errorTracking.initErrorTracking('/second');
      errorTracking.reportError(new Error('test'));
      vi.advanceTimersByTime(2000);
      expect(global.fetch).toHaveBeenCalledWith('/first', expect.anything());
    });

    it('flushes the queue when the page is hidden, without waiting for the timer', () => {
      errorTracking.initErrorTracking('/api/v1/client-errors');
      errorTracking.reportError(new Error('leaving'));
      window.dispatchEvent(new Event('pagehide'));
      expect(global.fetch).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(2000);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('registers window error listener', () => {
      const addEventSpy = vi.spyOn(window, 'addEventListener');
      errorTracking.initErrorTracking('https://api.test.com');
      expect(addEventSpy).toHaveBeenCalledWith('error', expect.any(Function));
    });

    it('registers window unhandledrejection listener', () => {
      const addEventSpy = vi.spyOn(window, 'addEventListener');
      errorTracking.initErrorTracking('https://api.test.com');
      expect(addEventSpy).toHaveBeenCalledWith('unhandledrejection', expect.any(Function));
    });
  });

  describe('reportError', () => {
    it('does nothing when not initialized', () => {
      errorTracking.reportError(new Error('should not send'));
      vi.advanceTimersByTime(2000);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('enqueues and flushes error with correct source', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('boom'), 'error-boundary');
      vi.advanceTimersByTime(2000);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.source).toBe('error-boundary');
      expect(body.message).toBe('boom');
    });

    it('defaults source to error-boundary', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('test'));
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.source).toBe('error-boundary');
    });
  });

  describe('deduplication', () => {
    it('ignores duplicate errors with same source:message', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('dup'), 'error-boundary');
      errorTracking.reportError(new Error('dup'), 'error-boundary');
      vi.advanceTimersByTime(2000);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('allows same message with different source', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('same'), 'error-boundary');
      errorTracking.reportError(new Error('same'), 'unhandled-error');
      vi.advanceTimersByTime(2000);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('truncation and metadata', () => {
    it('truncates message to 500 chars', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const longMsg = 'x'.repeat(1000);
      errorTracking.reportError(new Error(longMsg));
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.message.length).toBe(500);
    });

    it('truncates stack to 2000 chars', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const error = new Error('test');
      error.stack = 'y'.repeat(5000);
      errorTracking.reportError(error);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.stack.length).toBe(2000);
    });

    it('says which page, browser and version, and nothing of what the address carried', () => {
      window.history.replaceState(null, '', '/contact?email=ana@example.com#form');
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('meta'));
      vi.advanceTimersByTime(2000);
      window.history.replaceState(null, '', '/');
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.url).toBe(`${window.location.origin}/contact`);
      expect(body.userAgent).toBe(navigator.userAgent.slice(0, 200));
      expect(body.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(typeof body.timestamp).toBe('number');
    });

    it('carries the request behind a failure somebody read', () => {
      const failed = { method: 'POST', path: '/api/v1/contact-me', status: 503 };
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportShownFailure('Error sending. Please try again.', failed);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body).toMatchObject({
        message: 'Error sending. Please try again.',
        source: 'shown-failure',
        failed,
      });
    });
  });

  describe('flush batching', () => {
    it('batches multiple errors into one flush cycle', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('err1'));
      errorTracking.reportError(new Error('err2'));
      vi.advanceTimersByTime(1999);
      expect(global.fetch).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('does not call fetch if queue is empty at flush time', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      vi.advanceTimersByTime(5000);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('silently catches fetch failures', () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('network'));
      errorTracking.initErrorTracking('https://api.test.com');
      errorTracking.reportError(new Error('test'));
      // Should not throw
      expect(() => vi.advanceTimersByTime(2000)).not.toThrow();
    });
  });

  describe('window event handlers', () => {
    it('reports unhandled errors via error event', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const errorEvent = new ErrorEvent('error', {
        error: new Error('unhandled'),
        message: 'unhandled',
      });
      window.dispatchEvent(errorEvent);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.source).toBe('unhandled-error');
      expect(body.message).toBe('unhandled');
    });

    it('ignores error events without error object', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const errorEvent = new ErrorEvent('error', { message: 'no error obj' });
      window.dispatchEvent(errorEvent);
      vi.advanceTimersByTime(2000);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('reports unhandled rejections', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const event = new Event('unhandledrejection') as Event & { reason: Error };
      Object.defineProperty(event, 'reason', { value: new Error('rejected') });
      window.dispatchEvent(event);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.source).toBe('unhandled-rejection');
      expect(body.message).toBe('rejected');
    });

    it('error handler falls back to event.message when error.message is empty', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const errorEvent = new ErrorEvent('error', {
        error: { message: '', stack: undefined },
        message: 'fallback message',
      });
      window.dispatchEvent(errorEvent);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.message).toBe('fallback message');
    });

    it('error handler falls back to Unknown error when no messages available', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const errorEvent = new ErrorEvent('error', {
        error: { message: '', stack: undefined },
        message: '',
      });
      window.dispatchEvent(errorEvent);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.message).toBe('Unknown error');
    });

    it('unhandledrejection with string reason uses String() fallback', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const event = new Event('unhandledrejection');
      Object.defineProperty(event, 'reason', { value: 'string rejection' });
      window.dispatchEvent(event);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      expect(body.message).toBe('string rejection');
    });

    it('unhandledrejection with null reason uses String(null) fallback', () => {
      errorTracking.initErrorTracking('https://api.test.com');
      const event = new Event('unhandledrejection');
      Object.defineProperty(event, 'reason', { value: null });
      window.dispatchEvent(event);
      vi.advanceTimersByTime(2000);
      const body = JSON.parse((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
      // null?.message is undefined, String(null) is "null" which is truthy
      expect(body.message).toBe('null');
    });
  });

  describe('fetch call details', () => {
    it('sends JSON with keepalive and no explicit credentials mode', () => {
      errorTracking.initErrorTracking('/api/v1/client-errors');
      errorTracking.reportError(new Error('test'));
      vi.advanceTimersByTime(2000);
      const init = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1];
      expect(init).toEqual({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: expect.any(String),
        keepalive: true,
      });
    });
  });
});
