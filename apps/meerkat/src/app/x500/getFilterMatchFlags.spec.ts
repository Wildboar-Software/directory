import {
    MATCH_FLAG_DEBUG,
    MATCH_FLAG_READ_ASSERTION_CACHE,
    MATCH_FLAG_WRITE_ASSERTION_CACHE,
} from "@wildboar/x500";
import type { Context } from "../types/index.js";
import getFilterMatchFlags from "./getFilterMatchFlags.js";

function ctxWithDebug (enabled: boolean): Context {
    return {
        log: {
            isEnabledFor: (level: string) => enabled && (level === "debug" || level === "trace"),
        },
    } as unknown as Context;
}

describe("getFilterMatchFlags", () => {
    it("always enables reading and writing the decoded assertion cache", () => {
        const flags = getFilterMatchFlags(ctxWithDebug(false));
        expect(flags & MATCH_FLAG_READ_ASSERTION_CACHE).toBe(MATCH_FLAG_READ_ASSERTION_CACHE);
        expect(flags & MATCH_FLAG_WRITE_ASSERTION_CACHE).toBe(MATCH_FLAG_WRITE_ASSERTION_CACHE);
        expect(flags & MATCH_FLAG_DEBUG).toBe(0);
    });

    it("sets MATCH_FLAG_DEBUG when debug logging is enabled", () => {
        const flags = getFilterMatchFlags(ctxWithDebug(true));
        expect(flags & MATCH_FLAG_READ_ASSERTION_CACHE).toBe(MATCH_FLAG_READ_ASSERTION_CACHE);
        expect(flags & MATCH_FLAG_WRITE_ASSERTION_CACHE).toBe(MATCH_FLAG_WRITE_ASSERTION_CACHE);
        expect(flags & MATCH_FLAG_DEBUG).toBe(MATCH_FLAG_DEBUG);
    });
});
