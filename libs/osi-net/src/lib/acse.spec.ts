import { AARQ_apdu } from '@wildboar/acse';
import {
    Associate_result_rejected_permanent,
    Associate_source_diagnostic_acse_service_user_authentication_failure,
    Associate_source_diagnostic_acse_service_user_authentication_required,
} from '@wildboar/acse';
import { ObjectIdentifier, TRUE_BIT } from '@wildboar/asn1';
import {
    createAssociationControlState,
    dispatch_AARQ,
    TableA2AssociationState,
} from './acse.js';
import type { PresentationService } from './acse.js';

function presentationService(): PresentationService {
    return {
        request_P_CONNECT: vi.fn(),
        respond_P_CONNECT: vi.fn(),
        request_P_RELEASE: vi.fn(),
        respond_P_RELEASE: vi.fn(),
        request_P_U_ABORT: vi.fn(),
    };
}

function aarq(requirements?: Uint8ClampedArray): AARQ_apdu {
    return new AARQ_apdu(
        undefined,
        ObjectIdentifier.fromParts([2, 5, 9, 1]),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        requirements,
    );
}

describe('ACSE AARQ authentication admission', () => {
    it('calls the authenticator before issuing A-ASSOCIATE indication', () => {
        const authenticate = vi.fn(() => true);
        const state = createAssociationControlState(
            presentationService(),
            authenticate,
        );
        const indication = vi.fn();
        state.outgoingEvents.on('A-ASCind', indication);
        const request = aarq(new Uint8ClampedArray([TRUE_BIT]));

        dispatch_AARQ(state, request);

        expect(authenticate).toHaveBeenCalledOnce();
        expect(authenticate).toHaveBeenCalledWith(request);
        expect(indication).toHaveBeenCalledWith(request);
        expect(state.state).toBe(TableA2AssociationState.STA2);
    });

    it('rejects failed authentication with an AARE authentication-failure diagnostic', () => {
        const state = createAssociationControlState(
            presentationService(),
            () => false,
        );
        const indication = vi.fn();
        const rejection = vi.fn();
        state.outgoingEvents.on('A-ASCind', indication);
        state.outgoingEvents.on('AARE-', rejection);

        dispatch_AARQ(state, aarq());

        expect(indication).not.toHaveBeenCalled();
        expect(rejection).toHaveBeenCalledOnce();
        const aare = rejection.mock.calls[0][0];
        expect(aare.result).toBe(Associate_result_rejected_permanent);
        expect(aare.result_source_diagnostic).toEqual({
            acse_service_user:
                Associate_source_diagnostic_acse_service_user_authentication_failure,
        });
        expect(state.state).toBe(TableA2AssociationState.STA0);
    });

    it('fails closed if the authenticator throws', () => {
        const state = createAssociationControlState(
            presentationService(),
            () => {
                throw new Error('authentication backend unavailable');
            },
        );
        const indication = vi.fn();
        const rejection = vi.fn();
        state.outgoingEvents.on('A-ASCind', indication);
        state.outgoingEvents.on('AARE-', rejection);

        expect(() => dispatch_AARQ(state, aarq())).not.toThrow();

        expect(indication).not.toHaveBeenCalled();
        expect(rejection).toHaveBeenCalledOnce();
        expect(rejection.mock.calls[0][0].result_source_diagnostic).toEqual({
            acse_service_user:
                Associate_source_diagnostic_acse_service_user_authentication_failure,
        });
    });

    it('rejects a requested Authentication functional unit when no authenticator is configured', () => {
        const state = createAssociationControlState(presentationService());
        const indication = vi.fn();
        const rejection = vi.fn();
        state.outgoingEvents.on('A-ASCind', indication);
        state.outgoingEvents.on('AARE-', rejection);

        dispatch_AARQ(state, aarq(new Uint8ClampedArray([TRUE_BIT])));

        expect(indication).not.toHaveBeenCalled();
        expect(rejection).toHaveBeenCalledOnce();
        expect(rejection.mock.calls[0][0].result_source_diagnostic).toEqual({
            acse_service_user:
                Associate_source_diagnostic_acse_service_user_authentication_required,
        });
    });

    it('does not invoke the authenticator for unsupported ACSE functional units', () => {
        const authenticate = vi.fn(() => true);
        const state = createAssociationControlState(
            presentationService(),
            authenticate,
        );
        const indication = vi.fn();
        state.outgoingEvents.on('A-ASCind', indication);

        dispatch_AARQ(
            state,
            aarq(new Uint8ClampedArray([TRUE_BIT, TRUE_BIT])),
        );

        expect(authenticate).not.toHaveBeenCalled();
        expect(indication).not.toHaveBeenCalled();
        expect(state.state).toBe(TableA2AssociationState.STA0);
    });
});
