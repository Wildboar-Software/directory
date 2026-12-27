import { createEqualityMatcher } from "@wildboar/x500";
import {
    _decode_PwdEncAlg,
} from "@wildboar/x500/PasswordPolicy";
import {
    UserPwd,
    _decode_UserPwd,
} from "@wildboar/x500/PasswordPolicy";

export
const pwdEncAlgMatch = createEqualityMatcher(
    _decode_PwdEncAlg,
    (a, value) => {
        const v: UserPwd = _decode_UserPwd(value);
        if (!("encrypted" in v)) {
            return false;
        }
        const alg = v.encrypted.algorithmIdentifier;
        return (alg.algorithm.isEqualTo(a.algorithm));
    },
    undefined,
    true,
);

export default pwdEncAlgMatch;
