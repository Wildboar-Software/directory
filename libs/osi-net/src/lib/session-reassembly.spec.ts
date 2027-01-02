import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import {
    dispatch_CDO,
    dispatch_CN,
    dispatch_SRELreq,
    dispatch_SUABreq,
    dispatch_TDISind,
    dispatch_AA,
    handleInvalidSequence,
    handleInvalidSPDU,
    handle_too_large_ssdu,
    encode_DATA_TRANSFER_SPDU,
    ERR_SSDU_TOO_LARGE,
    handleSPDU,
    newSessionConnection,
    receiveTSDU,
    PGI_USER_DATA,
    PI_ENCLOSURE_ITEM,
    PI_REASON_CODE,
    PI_TRANSPORT_DISCONNECT,
    SI_AB_SPDU,
    SI_AC_SPDU,
    SI_DN_SPDU,
    SI_DT_SPDU,
    SI_FN_SPDU,
    SI_NF_SPDU,
    SI_RF_SPDU,
    SessionServiceTokenPossession,
    SUR_HALF_DUPLEX,
    TableA2SessionConnectionState,
    type SPDU,
} from './session.js';
import { ReassemblyBuffer } from './ReassemblyBuffer.js';

function session(maximum = 16_384) {
    return newSessionConnection(
        { connected: () => true, writeTSDU: () => undefined },
        false, false, 100, maximum,
    );
}

/** Build the parsed SPDU representation supplied to the state machine. */
function segment(si: number, enclosure: number | undefined, data: Buffer): SPDU {
    const parameters: SPDU['parameters'] = enclosure === undefined ? [] : [
        { pi: PI_ENCLOSURE_ITEM, value: Buffer.from([enclosure]) },
    ];
    if (si === SI_RF_SPDU) {
        parameters.push({ pi: PI_REASON_CODE, value: Buffer.concat([Buffer.from([2]), data]) });
    } else if (si !== SI_DT_SPDU) {
        parameters.push({ pgi: PGI_USER_DATA, parameters: [], value: data });
    }
    if (si === SI_AB_SPDU) {
        parameters.push({ pi: PI_TRANSPORT_DISCONNECT, value: Buffer.from([2]) });
    }
    return { si, parameters, userInformation: si === SI_DT_SPDU ? data : undefined };
}

describe('session fragment reassembly', () => {
    it('preserves all DATA fragments and resets before delivering the SSDU', () => {
        const state = session();
        state.state = TableA2SessionConnectionState.STA713;
        const received = vi.fn((_data: Buffer) => {
            expect(state.in_progress_spdu).toBeUndefined();
            expect(state.spduDataReassembly).toBeUndefined();
        });
        state.outgoingEvents.on('SDTind', received);
        for (let i = 0; i < 4096; i++) {
            const enclosure = i === 0 ? 1 : i === 4095 ? 2 : 0;
            expect(handleSPDU(state, segment(SI_DT_SPDU, enclosure, Buffer.from([i & 255])))[1])
                .toBeUndefined();
        }
        expect(received).toHaveBeenCalledOnce();
        expect(received.mock.calls[0][0]).toEqual(Buffer.from(
            Array.from({ length: 4096 }, (_, i) => i & 255),
        ));
    });

    it.each([
        ['AC', SI_AC_SPDU, 'ac', 'userData'],
        ['RF', SI_RF_SPDU, 'rf', 'reasonData'],
        ['FN', SI_FN_SPDU, 'fn', 'userData'],
        ['DN', SI_DN_SPDU, 'dn', 'userData'],
        ['NF', SI_NF_SPDU, 'nf', 'userData'],
        ['AB', SI_AB_SPDU, 'ab', 'userData'],
        ['DT', SI_DT_SPDU, 'dt', 'userInformation'],
    ] as const)('assembles %s continuations without losing the first segment', (_, si, kind, field) => {
        const state = session();
        const take = vi.spyOn(ReassemblyBuffer.prototype, 'take');
        try {
            // In STA16 these events do not emit data indications; this test
            // inspects the saved first SPDU before the final dispatch.
            state.state = TableA2SessionConnectionState.STA16;
            state.cn = {};
            expect(handleSPDU(state, segment(si, 1, Buffer.from('a')))[1]).toBeUndefined();
            expect(handleSPDU(state, segment(si, 0, Buffer.from('b')))[1]).toBeUndefined();
            const saved = state.in_progress_spdu as unknown as Record<string, Record<string, Buffer>>;
            expect(saved[kind][field]).toEqual(Buffer.from('ab'));
            expect(handleSPDU(state, segment(si, 2, Buffer.from('c')))[1]).toBeUndefined();
            expect(take).toHaveReturnedWith(Buffer.from('abc'));
            expect(state.in_progress_spdu).toBeUndefined();
            expect(state.spduDataReassembly).toBeUndefined();
        } finally {
            take.mockRestore();
        }
    });

    it.each([
        ['AC', SI_AC_SPDU],
        ['RF', SI_RF_SPDU],
        ['FN', SI_FN_SPDU],
        ['DN', SI_DN_SPDU],
        ['NF', SI_NF_SPDU],
        ['AB', SI_AB_SPDU],
        ['DT', SI_DT_SPDU],
    ])('rejects an oversized initial %s SSDU before buffering or dispatch', (_, si) => {
        for (const enclosure of [undefined, 1]) {
            const state = session(3);
            state.state = TableA2SessionConnectionState.STA713;
            const indication = vi.fn();
            state.outgoingEvents.on('SDTind', indication);

            expect(handleSPDU(state, segment(si, enclosure, Buffer.alloc(4)))[1])
                .toBe(ERR_SSDU_TOO_LARGE);
            expect(state.in_progress_spdu).toBeUndefined();
            expect(state.spduDataReassembly).toBeUndefined();
            expect(indication).not.toHaveBeenCalled();
        }
    });

    it.each([
        ['normal', { userData: Buffer.alloc(4) }],
        ['extended', { extendedUserData: Buffer.alloc(4) }],
        ['overflow', { extendedUserData: Buffer.alloc(4), dataOverflow: 1 }],
    ])('rejects oversized %s CONNECT data before indication', (_, cn) => {
        const state = session(3);
        state.state = TableA2SessionConnectionState.STA01C;
        state.Vtca = true;
        const indication = vi.fn();
        const abort = vi.fn();
        state.outgoingEvents.on('SCONind', indication);
        state.outgoingEvents.on('AB_nr', abort);
        try {
            dispatch_CN(state, cn);
            expect(indication).not.toHaveBeenCalled();
            expect(abort).toHaveBeenCalledOnce();
            expect(state.cn).toBeUndefined();
            expect(state.userDataBuffer).toHaveLength(0);
        } finally {
            if (state.TIM) state.timers.cancel(state.TIM);
        }
    });

    it('accepts CONNECT and DATA SSDUs exactly at the limit', () => {
        const dataState = session(3);
        dataState.state = TableA2SessionConnectionState.STA713;
        const dataIndication = vi.fn();
        dataState.outgoingEvents.on('SDTind', dataIndication);
        expect(handleSPDU(dataState, segment(SI_DT_SPDU, undefined, Buffer.from('abc')))[1])
            .toBeUndefined();
        expect(dataIndication).toHaveBeenCalledWith(Buffer.from('abc'));

        const connectState = session(3);
        connectState.state = TableA2SessionConnectionState.STA01C;
        connectState.Vtca = true;
        const connectIndication = vi.fn();
        connectState.outgoingEvents.on('SCONind', connectIndication);
        dispatch_CN(connectState, { userData: Buffer.from('abc') });
        expect(connectIndication).toHaveBeenCalledOnce();
    });

    it('reports an oversized unsegmented DATA SSDU through receiveTSDU', () => {
        const state = session(3);
        state.state = TableA2SessionConnectionState.STA713;
        const indication = vi.fn();
        state.outgoingEvents.on('SDTind', indication);
        const tsdu = Buffer.concat([
            Buffer.from([1, 0]), // GIVE TOKENS, followed by DATA TRANSFER.
            encode_DATA_TRANSFER_SPDU({ userInformation: Buffer.alloc(4) }),
        ]);
        expect(receiveTSDU(state, tsdu)).toBe(ERR_SSDU_TOO_LARGE);
        expect(indication).not.toHaveBeenCalled();
    });

    it('honours the SSDU limit for a continuation and clears on disconnect', () => {
        const state = session(3);
        state.state = TableA2SessionConnectionState.STA713;
        handleSPDU(state, segment(SI_DT_SPDU, 1, Buffer.from('ab')));
        expect(handleSPDU(state, segment(SI_DT_SPDU, 0, Buffer.from('c')))[1])
            .toBeUndefined();
        expect(handleSPDU(state, segment(SI_DT_SPDU, 2, Buffer.from('d')))[1])
            .toBe(ERR_SSDU_TOO_LARGE);
        dispatch_TDISind(state);
        expect(state.in_progress_spdu).toBeUndefined();
        expect(state.spduDataReassembly).toBeUndefined();
    });

    it('preserves an incomplete SSDU across an orderly release request', () => {
        const state = session();
        state.state = TableA2SessionConnectionState.STA713;
        const received = vi.fn();
        state.outgoingEvents.on('SDTind', received);

        expect(handleSPDU(state, segment(SI_DT_SPDU, 1, Buffer.from('a')))[1])
            .toBeUndefined();
        expect(handleSPDU(state, segment(SI_DT_SPDU, 0, Buffer.from('b')))[1])
            .toBeUndefined();
        const reassembly = state.spduDataReassembly;
        expect(reassembly).toBeDefined();

        dispatch_SRELreq(state, {});

        expect(state.state).toBe(TableA2SessionConnectionState.STA03);
        expect(state.spduDataReassembly).toBe(reassembly);
        expect(handleSPDU(state, segment(SI_DT_SPDU, 2, Buffer.from('c')))[1])
            .toBeUndefined();
        expect(received).toHaveBeenCalledOnce();
        expect(received).toHaveBeenCalledWith(Buffer.from('abc'));
    });

    it('discards an incomplete SSDU when the local user aborts', () => {
        const state = session();
        state.state = TableA2SessionConnectionState.STA713;
        const received = vi.fn();
        state.outgoingEvents.on('SDTind', received);

        handleSPDU(state, segment(SI_DT_SPDU, 1, Buffer.from('a')));
        handleSPDU(state, segment(SI_DT_SPDU, 0, Buffer.from('b')));
        expect(state.spduDataReassembly).toBeDefined();

        try {
            dispatch_SUABreq(state, {});

            expect(state.state).toBe(TableA2SessionConnectionState.STA16);
            expect(state.in_progress_spdu).toBeUndefined();
            expect(state.spduDataReassembly).toBeUndefined();
            handleSPDU(state, segment(SI_DT_SPDU, 2, Buffer.from('c')));
            expect(received).not.toHaveBeenCalled();
        } finally {
            dispatch_TDISind(state);
        }
    });

    it('reassembles CONNECT overflow separately and preserves the CN data', () => {
        const state = session(5);
        state.state = TableA2SessionConnectionState.STA01C;
        state.Vtca = true;
        const indication = vi.fn();
        state.outgoingEvents.on('SCONind', indication);
        const cn = { dataOverflow: 1, extendedUserData: Buffer.from('a') };
        dispatch_CN(state, cn);
        dispatch_CDO(state, cn, { enclosureItem: 0, userData: Buffer.from('bc') });
        expect(state.userDataBuffer).toEqual(Buffer.from('abc'));
        dispatch_CDO(state, cn, { enclosureItem: 2, userData: Buffer.from('de') });
        expect(indication).toHaveBeenCalledOnce();
        expect(indication.mock.calls[0][0].userData).toEqual(Buffer.from('abcde'));
        expect(state.connectOverflowReassembly).toBeUndefined();
    });
});

describe('session protocol-error abort', () => {
    it('does not deliver a trailing fragment after an invalid local release', () => {
        vi.useFakeTimers();
        try {
            const state = session();
            state.state = TableA2SessionConnectionState.STA713;
            state.FU = SUR_HALF_DUPLEX;
            state.dataToken = SessionServiceTokenPossession.remote;
            const received = vi.fn();
            state.outgoingEvents.on('SDTind', received);
            handleSPDU(state, segment(SI_DT_SPDU, 1, Buffer.from('a')));

            dispatch_SRELreq(state, {}); // The local user does not own the data token.
            expect(state.state).toBe(TableA2SessionConnectionState.STA16);
            handleSPDU(state, segment(SI_DT_SPDU, 2, Buffer.from('b')));

            expect(received).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it.each([handleInvalidSequence, handleInvalidSPDU, handle_too_large_ssdu])(
        'notifies once, sends a protocol-error abort, and disconnects on expiry',
        (handleError) => {
            vi.useFakeTimers();
            try {
                const writes: Buffer[] = [];
                const state = newSessionConnection({
                    connected: () => true,
                    writeTSDU: (tsdu) => writes.push(tsdu),
                }, false, false, 100);
                state.state = TableA2SessionConnectionState.STA713;
                const indications = vi.fn(() => {
                    expect(state.state).toBe(TableA2SessionConnectionState.STA16);
                    // An error reported by a synchronous listener must not
                    // send another AB or replace the original timer.
                    handleError(state);
                });
                const disconnect = vi.fn();
                state.outgoingEvents.on('SPABind', indications);
                state.outgoingEvents.on('TDISreq', disconnect);

                handleError(state);
                handleError(state);

                expect(indications).toHaveBeenCalledOnce();
                expect(writes).toEqual([Buffer.from([25, 3, 17, 1, 5])]);
                expect(vi.getTimerCount()).toBe(1);
                vi.advanceTimersByTime(100);
                expect(disconnect).toHaveBeenCalledOnce();
                expect(state.state).toBe(TableA2SessionConnectionState.STA01);
                expect(state.TIM).toBeUndefined();
            } finally {
                vi.useRealTimers();
            }
        },
    );

    it.each(['disconnect', 'abort accept'])(
        'cancels the error timer on %s',
        (event) => {
            vi.useFakeTimers();
            try {
                const state = session();
                state.state = TableA2SessionConnectionState.STA713;
                const disconnect = vi.fn();
                state.outgoingEvents.on('TDISreq', disconnect);
                handleInvalidSPDU(state);
                if (event === 'disconnect') {
                    dispatch_TDISind(state);
                } else {
                    dispatch_AA(state);
                }
                vi.advanceTimersByTime(1000);
                expect(disconnect).toHaveBeenCalledTimes(event === 'disconnect' ? 0 : 1);
            } finally {
                vi.useRealTimers();
            }
        },
    );
});
