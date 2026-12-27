import { createEqualityMatcher } from "@wildboar/x500";
import {
    AlgorithmIdentifier,
    _decode_AlgorithmIdentifier,
} from "@wildboar/x500/AuthenticationFramework";

export
const algorithmIdentifierMatch = createEqualityMatcher(
    _decode_AlgorithmIdentifier,
    (a, value) => {
        const probablyAnAlgorithmIdentifier = value.sequence[1];
        const algId: AlgorithmIdentifier = _decode_AlgorithmIdentifier(probablyAnAlgorithmIdentifier);
        return (a.algorithm.isEqualTo(algId.algorithm));
    },
    undefined,
    true,
);

export default algorithmIdentifierMatch;
