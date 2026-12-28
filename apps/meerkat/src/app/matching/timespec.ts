import { createEqualityMatcher } from "@wildboar/x500";
import {
    _decode_TimeSpecification,
    TimeSpecification,
} from "@wildboar/x500/SelectedAttributeTypes";

/**
 * This is not to be confused with `timeSpecificationMatch` used for matching
 * attribute certificates. This just compares two `TimeSpecification`
 * assertions.
 */
export
const timeSpecificationMatch = createEqualityMatcher(
    _decode_TimeSpecification,
    (tsa, value) => {
        const tsb = _decode_TimeSpecification(value);
        const ntta = tsa.notThisTime
            ?? TimeSpecification._default_value_for_notThisTime;
        const nttb = tsb.notThisTime
            ?? TimeSpecification._default_value_for_notThisTime;
        if (ntta != nttb || tsa.timeZone !== tsb.timeZone) {
            return false;
        }
        if ("absolute" in tsa.time && "absolute" in tsb.time) {
            const absa = tsa.time.absolute;
            const absb = tsb.time.absolute;
            return (
                (absa.startTime?.valueOf() === absb.startTime?.valueOf())
                || (absa.endTime?.valueOf() === absb.endTime?.valueOf())
            );
        }
        return false; // Periodic or unrecognized syntax.
    },
);

export default timeSpecificationMatch;
