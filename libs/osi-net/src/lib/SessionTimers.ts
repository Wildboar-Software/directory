/** Timer operations supplied by the environment, not by the session machine. */
export interface SessionTimers {
    start(callback: () => void, delayMs: number): unknown;
    cancel(handle: unknown): void;
}

/** Node.js timer adapter used by the socket-based stack. */
export const nodeSessionTimers: SessionTimers = {
    start: (callback, delayMs) => setTimeout(callback, delayMs),
    cancel: (handle) => clearTimeout(handle as NodeJS.Timeout),
};
