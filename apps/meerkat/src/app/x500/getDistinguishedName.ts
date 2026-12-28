import type { Vertex } from "../types/index.js";
import { asDITDescending, type RDNSequenceDescending } from "@wildboar/dn";

/**
 * @summary Given a vertex, recurses up the internal DIT to produce its distinguished name
 * @description
 *
 * Recurses up the internal DIT starting with a given vertex to obtain its
 * distinguished name.
 *
 * @param entry The DSE whose distinguished name is sought
 * @returns The DSE's distinguished name
 *
 * @function
 */
export
function getDistinguishedName (entry: Vertex): RDNSequenceDescending {
    if (entry.dse.rdn.length === 0 || !entry.immediateSuperior) {
        return asDITDescending([]);
    }
    return asDITDescending([ ...getDistinguishedName(entry.immediateSuperior), entry.dse.rdn ]);
}

export default getDistinguishedName;
