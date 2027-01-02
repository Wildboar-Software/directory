import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { create_sans_io_stack, type OSIAction } from './sans-io.js';
import { encode_CR, TransportConnectionState } from './transport.js';
import { handleInvalidSPDU, TableA2SessionConnectionState } from './session.js';
import { AARQ_apdu, _encode_AARQ_apdu } from '@wildboar/acse';
import { Context_list_Item, PDV_list } from '@wildboar/copp';
import { ObjectIdentifier } from '@wildboar/asn1';
import { BER } from '@wildboar/asn1/functional';
import { dispatch_A_ASCreq } from './acse.js';

const randomBytes = (size: number) => Buffer.alloc(size, 1);

describe('sans-I/O OSI stack', () => {
    it('carries an AARQ between two machines using only NSDU actions', () => {
        const leftActions: OSIAction[] = [];
        const rightActions: OSIAction[] = [];
        const left = create_sans_io_stack((action) => leftActions.push(action), randomBytes);
        const right = create_sans_io_stack((action) => rightActions.push(action), randomBytes, {
            sessionCaller: false, transportCaller: false,
        });
        const ber = ObjectIdentifier.fromParts([2, 1, 1]);
        const acse = ObjectIdentifier.fromParts([2, 2, 1, 0, 1]);
        const context = ObjectIdentifier.fromParts([2, 5, 9, 1]);
        left.acse.outgoingEvents.on('AARQ', (aarq) => {
            left.acse.presentation.request_P_CONNECT({
                presentation_context_definition_list: [new Context_list_Item(1, acse, [ber])],
                user_data: { fully_encoded_data: [new PDV_list(ber, 1, {
                    single_ASN1_type: _encode_AARQ_apdu(aarq, BER),
                })] },
            });
        });
        const indication = vi.fn();
        right.acse.outgoingEvents.on('A-ASCind', indication);
        dispatch_A_ASCreq(left.acse, new AARQ_apdu(undefined, context));

        // Actions are deliberately pumped after each dispatch, not reentrantly.
        for (let steps = 0; steps < 20 && !indication.mock.calls.length; steps++) {
            const toRight = leftActions.splice(0);
            const toLeft = rightActions.splice(0);
            for (const action of toRight) if (action.type === 'sendNSDU') right.receiveNSDU(action.data);
            for (const action of toLeft) if (action.type === 'sendNSDU') left.receiveNSDU(action.data);
        }
        expect(indication).toHaveBeenCalledOnce();
        expect(indication.mock.calls[0][0].aSO_context_name.isEqualTo(context)).toBe(true);
    });

    it('accepts an NSDU and exposes the transport response as an action', () => {
        const actions: OSIAction[] = [];
        const stack = create_sans_io_stack((action) => actions.push(action), randomBytes, {
            sessionCaller: false,
            transportCaller: false,
        });
        stack.receiveNSDU(encode_CR({
            cdt: 0, class_option: 0, dstRef: 0, srcRef: 42,
            user_data: Buffer.alloc(0),
        }));
        const response = actions.find((action) => action.type === 'sendNSDU');
        expect(response?.type).toBe('sendNSDU');
        if (response?.type === 'sendNSDU') {
            expect(response.data[1] & 0xf0).toBe(0xd0); // CC TPDU
        }
        expect(stack.transport.state).toBe(TransportConnectionState.OPEN);
    });

    it('requests timers without starting one and accepts an explicit expiration', () => {
        vi.useFakeTimers();
        try {
            const actions: OSIAction[] = [];
            const stack = create_sans_io_stack((action) => actions.push(action), randomBytes);
            stack.transport.state = TransportConnectionState.OPEN;
            stack.session.state = TableA2SessionConnectionState.STA713;
            handleInvalidSPDU(stack.session);
            const timer = actions.find((action) => action.type === 'startTimer');
            expect(timer?.type).toBe('startTimer');
            expect(vi.getTimerCount()).toBe(0);
            if (timer?.type !== 'startTimer') throw new Error('Timer was not requested');
            expect(stack.timerExpired(timer.id)).toBe(true);
            expect(stack.timerExpired(timer.id)).toBe(false);
            expect(actions.some((action) => action.type === 'disconnectNetwork')).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it('requests cancellation and ignores a subsequently expired timer', () => {
        const actions: OSIAction[] = [];
        const stack = create_sans_io_stack((action) => actions.push(action), randomBytes);
        stack.transport.state = TransportConnectionState.OPEN;
        stack.session.state = TableA2SessionConnectionState.STA713;
        handleInvalidSPDU(stack.session);
        const timer = actions.find((action) => action.type === 'startTimer');
        if (timer?.type !== 'startTimer') throw new Error('Timer was not requested');
        stack.networkDisconnected();
        expect(actions).toContainEqual({ type: 'cancelTimer', id: timer.id });
        expect(stack.timerExpired(timer.id)).toBe(false);
    });
});
