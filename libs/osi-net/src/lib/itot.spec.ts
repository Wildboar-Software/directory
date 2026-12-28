import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import type { Socket } from 'node:net';
import { BERElement, ObjectIdentifier } from '@wildboar/asn1';
import { _encode_User_data } from '@wildboar/copp';
import { BER } from '@wildboar/asn1/functional';
import { create_itot_stack } from './itot.js';
import { PresentationLayerState } from './presentation.js';

class TestSocket extends EventEmitter {
    public writable = true;
    public readable = true;
    public connecting = false;
    public end = vi.fn();
    public destroy = vi.fn();
    public cork = vi.fn();
    public uncork = vi.fn();
    public write = vi.fn(() => true);
}

function newStack() {
    const socket = new TestSocket();
    const stack = create_itot_stack(socket as unknown as Socket);
    return { stack, socket };
}

describe('ITOT peer ASN.1 decoding', () => {
    it('turns malformed presentation BER into a presentation abort', () => {
        const { stack } = newStack();
        const providerAborts = vi.fn();
        stack.acse.outgoingEvents.on('P-PABind', providerAborts);

        expect(() => stack.session.outgoingEvents.emit('SCONind', {
            userData: Buffer.from([0x30, 0x01, 0xFF]),
        })).not.toThrow();

        expect(providerAborts).toHaveBeenCalledOnce();
    });

    it('contains exceptions from a generated presentation decoder', () => {
        const { stack } = newStack();
        const providerAborts = vi.fn();
        stack.acse.outgoingEvents.on('P-PABind', providerAborts);

        expect(() => stack.session.outgoingEvents.emit('SCONind', {
            userData: Buffer.from([0x05, 0x00]), // Valid BER NULL, not a CP PPDU.
        })).not.toThrow();

        expect(providerAborts).toHaveBeenCalledOnce();
    });

    it('aborts the association when an ACSE APDU decoder rejects peer data', () => {
        const { stack } = newStack();
        const protocolAborts = vi.fn();
        stack.acse.outgoingEvents.on('ABRT', protocolAborts);
        const acseElement = new BERElement();
        acseElement.fromBytes(Buffer.from([0x05, 0x00]), true);

        expect(() => stack.presentation.outgoingEvents.emit('P-CONind', {
            normal_mode_parameters: {
                user_data: {
                    fully_encoded_data: [{
                        transfer_syntax_name: ObjectIdentifier.fromParts([2, 1, 1]),
                        presentation_context_identifier: 1,
                        presentation_data_values: {
                            single_ASN1_type: acseElement,
                        },
                    }],
                },
            },
        } as never)).not.toThrow();

        expect(protocolAborts).toHaveBeenCalledOnce();
    });

    it('forwards the configured authenticator into the ACSE state', () => {
        const authenticate = vi.fn(() => true);
        const socket = new TestSocket();

        const stack = create_itot_stack(socket as unknown as Socket, {
            acse_authenticate: authenticate,
        });

        expect(stack.acse.acse_authenticate).toBe(authenticate);
    });

    it('does not swallow exceptions raised by application event listeners', () => {
        const { stack } = newStack();
        stack.presentation.state = PresentationLayerState.STAt0;
        stack.presentation.outgoingEvents.on('P-DTind', () => {
            throw new Error('application callback failure');
        });
        const encoded = Buffer.from(
            _encode_User_data({ fully_encoded_data: [] }, BER).toBytes(),
        );

        expect(() => stack.session.outgoingEvents.emit('SDTind', encoded))
            .toThrow('application callback failure');
    });
});
