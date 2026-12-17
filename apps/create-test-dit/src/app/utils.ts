import process from "node:process";
import type { Connection, Context } from "./types.js";
import {
    addEntry,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    AddEntryArgument,
    _encode_AddEntryArgument,
} from "@wildboar/x500/DirectoryAbstractService";
import print from "./printCode.js";
import { DER } from "@wildboar/asn1/functional";
import { compareCode } from "@wildboar/x500";
import {
    updateError,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    UpdateProblem_entryAlreadyExists,
} from "@wildboar/x500/DirectoryAbstractService";
import { getOptionallyProtectedValue } from "@wildboar/x500";

/**
 * How often a successful add is written to the console.
 *
 * Logging every entry dominates the runtime of the large seed loops (about
 * ten thousand adds). `CREATE_TEST_DIT_LOG_EVERY=1` (the default) keeps the
 * historical per-entry line. `100` logs every 100th success. `0` logs none.
 * Errors and "already exists" warnings are always logged.
 */
const addLogEvery: number = (() => {
    const raw = process.env.CREATE_TEST_DIT_LOG_EVERY;
    if (raw === undefined || raw === "") {
        return 1;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isInteger(n) || n < 0) {
        return 1;
    }
    return n;
})();

let successfulAdds = 0;

/**
 * @summary Whether the bulk-seed loops should emit a progress line
 * @description
 *
 * Interval `1` is the historical per-entry add log, so preparation loops stay
 * quiet in that mode. A larger interval (the bulk-insert benchmark uses 100)
 * reports preparation progress on that same cadence.
 */
export
function shouldLogPreparedEntry (index: number): boolean {
    return addLogEvery > 1 && index > 0 && (index % addLogEvery === 0);
}

export
function bulkAddLogInterval (): number {
    return addLogEvery;
}

export
async function idempotentAddEntry (
    ctx: Context,
    conn: Connection,
    dnStr: string,
    arg: AddEntryArgument,
): Promise<void> {
    const outcome = await conn.writeOperation({
        opCode: addEntry["&operationCode"],
        argument: _encode_AddEntryArgument(arg, DER),
    });
    if ("error" in outcome) {
        if (outcome.errcode) {
            if (compareCode(outcome.errcode, updateError["&errorCode"]!)) {
                const param = updateError.decoderFor["&ParameterType"]!(outcome.error);
                const data = getOptionallyProtectedValue(param);
                if (data.problem === UpdateProblem_entryAlreadyExists) {
                    ctx.log.warn(`Entry ${dnStr} already exists.`);
                    return;
                }
            }
            ctx.log.error("Error code: " + print(outcome.errcode));
            process.exit(12);
        } else {
            ctx.log.error("Uncoded error.");
            process.exit(23);
        }
    }
    successfulAdds += 1;
    if (addLogEvery === 1) {
        ctx.log.info(`Added entry ${dnStr}.`);
    } else if (addLogEvery > 0 && (successfulAdds % addLogEvery === 0)) {
        ctx.log.info(`Added entry ${dnStr}. (${successfulAdds} entries added)`);
    }
}

/**
 * @summary Sleeps a specified number of milliseconds
 * @description
 *
 * This function sleeps a specified number of milliseconds. Specifically, it
 * returns a `Promise` that resolves once the sleep is over.
 *
 * @param ms The number of milliseconds to sleep.
 * @returns A promise that resolves once the sleep finishes.
 *
 * @function
 */
 export
 function sleep (ms: number): Promise<void> {
     return new Promise(resolve => setTimeout(resolve, ms));
 }

 export default sleep;
