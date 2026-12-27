import { DER, _encodeUTF8String } from "@wildboar/asn1/functional";
import { AttributeTypeAndValue } from "@wildboar/pki-stub";
import {
    ACDFTuple,
    ACDFTupleExtended,
    PERMISSION_CATEGORY_BROWSE,
    PERMISSION_CATEGORY_READ,
} from "@wildboar/x500";
import {
    AuthenticationLevel_basicLevels,
    AuthenticationLevel_basicLevels_level_none,
    AuthenticationLevel_basicLevels_level_strong,
    ProtectedItems,
    UserClasses,
    basicAccessControlScheme,
} from "@wildboar/x500/BasicAccessControl";
import { NameAndOptionalUID, commonName } from "@wildboar/x500/SelectedAttributeTypes";
import { caseIgnoreMatch } from "@wildboar/x500/matching/equality";
import { describe, expect, it, vi } from "vitest";
import preprocessTuples from "./preprocessTuples.js";

const authLevel = { basicLevels: new AuthenticationLevel_basicLevels(AuthenticationLevel_basicLevels_level_none) };
const strongAuthLevel = { basicLevels: new AuthenticationLevel_basicLevels(AuthenticationLevel_basicLevels_level_strong) };
const protectedItems = new ProtectedItems(null);
const grantRead = 1 << (PERMISSION_CATEGORY_READ * 2);
const denyBrowse = 1 << (PERMISSION_CATEGORY_BROWSE * 2 + 1);
const getNamingRuleMatcher = () => caseIgnoreMatch;
const rdn = (text: string) => [ new AttributeTypeAndValue(commonName["&id"], _encodeUTF8String(text, DER)) ];

describe("preprocessTuples", () => {
    it("splits mixed permission masks while preserving the original ACI properties", async () => {
        const allUsers = new UserClasses(null);
        const mixed = new ACDFTuple(allUsers, authLevel, protectedItems, grantRead | denyBrowse, 15);
        const requiresStrong = new ACDFTuple(allUsers, strongAuthLevel, protectedItems, grantRead, 20);
        const tuples = await preprocessTuples(
            basicAccessControlScheme, [ mixed, requiresStrong ], undefined, authLevel, [],
            async () => false, getNamingRuleMatcher,
        );
        expect(tuples).toHaveLength(2);
        expect(tuples).toEqual([
            new ACDFTupleExtended(allUsers, authLevel, protectedItems, grantRead, 15, 1),
            new ACDFTupleExtended(allUsers, authLevel, protectedItems, denyBrowse, 15, 1),
        ]);
        expect(mixed.grantsAndDenials).toBe(grantRead | denyBrowse);
    });

    it("matches the thisEntry user class with a v3 naming rule and a root-first DN", async () => {
        const tuple = new ACDFTuple(new UserClasses(undefined, null), authLevel, protectedItems, grantRead, 2);
        const user = new NameAndOptionalUID([ rdn("People"), rdn("Alice") ]);
        const match = await preprocessTuples(
            basicAccessControlScheme, [ tuple ], user, authLevel, [ rdn("PEOPLE"), rdn("alice") ],
            async () => false, getNamingRuleMatcher,
        );
        const miss = await preprocessTuples(
            basicAccessControlScheme, [ tuple ], user, authLevel, [ rdn("People"), rdn("Bob") ],
            async () => false, getNamingRuleMatcher,
        );
        expect(match).toEqual([ new ACDFTupleExtended(tuple, 4) ]);
        expect(miss).toEqual([]);
    });

    it("uses the supplied group callback to determine user-class specificity", async () => {
        const group = new NameAndOptionalUID([ rdn("People"), rdn("Editors") ]);
        const user = new NameAndOptionalUID([ rdn("People"), rdn("Alice") ]);
        const tuple = new ACDFTuple(
            new UserClasses(undefined, undefined, undefined, [ group ]),
            authLevel, protectedItems, grantRead, 2,
        );
        const isMemberOfGroup = vi.fn(async () => true);
        const match = await preprocessTuples(
            basicAccessControlScheme, [ tuple ], user, authLevel, user.dn, isMemberOfGroup, getNamingRuleMatcher,
        );
        expect(isMemberOfGroup).toHaveBeenCalledExactlyOnceWith(group, user);
        expect(match).toEqual([ new ACDFTupleExtended(tuple, 3) ]);
    });
});
