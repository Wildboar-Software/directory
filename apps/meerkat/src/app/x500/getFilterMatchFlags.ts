import type { Context } from "../types/index.js";
import {
    MATCH_FLAG_DEBUG,
    MATCH_FLAG_READ_ASSERTION_CACHE,
    MATCH_FLAG_WRITE_ASSERTION_CACHE,
    type MatchFlags,
} from "@wildboar/x500";

/**
 * @summary Match flags used when Meerkat evaluates directory filters
 * @description
 *
 * Search filter evaluation and Basic Access Control both call
 * `@wildboar/x500`'s `evaluateFilter()`. The same assertion is matched
 * against many entries, so this enables reading and writing the matcher's
 * decoded-assertion cache. `MATCH_FLAG_DEBUG` is added when the DSA logger
 * is emitting debug records.
 *
 * @param ctx The context object
 * @returns The match flags to pass as `EvaluateFilterSettings.matchFlags`
 *
 * @function
 */
export
function getFilterMatchFlags (ctx: Context): MatchFlags {
    let flags: MatchFlags = (
        MATCH_FLAG_READ_ASSERTION_CACHE
        | MATCH_FLAG_WRITE_ASSERTION_CACHE
    );
    if (ctx.log.isEnabledFor("debug")) {
        flags |= MATCH_FLAG_DEBUG;
    }
    return flags;
}

export default getFilterMatchFlags;
