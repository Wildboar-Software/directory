import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { ReassemblyBuffer } from './ReassemblyBuffer.js';

describe('ReassemblyBuffer', () => {
    it('copies fragments, enforces the limit, and transfers its storage', () => {
        const buffer = new ReassemblyBuffer();
        const fragment = Buffer.from([1, 2]);
        expect(buffer.append(fragment, 4)).toBe(true);
        fragment[0] = 9;
        expect(buffer.append(Buffer.from([3, 4]), 4)).toBe(true);
        expect(buffer.append(Buffer.from([5]), 4)).toBe(false);
        expect(buffer.length).toBe(4);
        expect(buffer.view()).toEqual(Buffer.from([1, 2, 3, 4]));

        const view = buffer.view();
        const result = buffer.take();
        expect(result.buffer).toBe(view.buffer);
        expect(result.byteOffset).toBe(view.byteOffset);
        expect(result).toEqual(Buffer.from([1, 2, 3, 4]));
        expect(buffer.length).toBe(0);
        expect(buffer.append(Buffer.from([8]), 4)).toBe(true);
        expect(result).toEqual(Buffer.from([1, 2, 3, 4]));
    });

    it('treats empty fragments as a no-op while still enforcing the limit', () => {
        const empty = Buffer.alloc(0);
        const buffer = new ReassemblyBuffer();
        expect(buffer.append(empty, 0)).toBe(true);
        expect(buffer.append(Buffer.from([1, 2]), 2)).toBe(true);
        const copy = vi.spyOn(Buffer.prototype, 'copy');
        try {
            expect(buffer.append(empty, 2)).toBe(true);
            expect(buffer.append(empty, 1)).toBe(false);
            expect(copy).not.toHaveBeenCalled();
            expect(buffer.view()).toEqual(Buffer.from([1, 2]));
        } finally {
            copy.mockRestore();
        }
    });

    it('copies only a linear amount of data for many small fragments', () => {
        const buffer = new ReassemblyBuffer();
        const fragment = Buffer.from([0x5a]);
        const copy = vi.spyOn(Buffer.prototype, 'copy');
        try {
            for (let i = 0; i < 16_384; i++) {
                expect(buffer.append(fragment, 16_384)).toBe(true);
            }
            const copiedBytes = copy.mock.results.reduce(
                (total, result) => total + (result.value ?? 0),
                0,
            );
            // One copy of each input byte, plus a geometric series of
            // capacity-growth copies smaller than twice the final length.
            expect(copiedBytes).toBeLessThan(3 * buffer.length);
        } finally {
            copy.mockRestore();
        }
    });
});
