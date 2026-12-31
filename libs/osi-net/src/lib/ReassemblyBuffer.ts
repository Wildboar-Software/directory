import { Buffer, constants } from 'node:buffer';

/**
 * Accumulates the bytes of one partially received protocol data unit.
 *
 * Capacity grows geometrically, so appending many small fragments takes
 * amortized linear time rather than copying the entire prefix each time.
 * Only the initialized prefix is exposed. The buffer owns its storage and
 * copies input fragments, which callers may therefore reuse after `append`.
 */
export class ReassemblyBuffer {
    private storage: Buffer = Buffer.alloc(0);
    private used: number = 0;

    /** Number of initialized bytes currently held. */
    public get length(): number {
        return this.used;
    }

    /**
     * Append a fragment if the resulting length fits `maximumLength`.
     *
     * Returns false without modifying the buffer when the limit is exceeded.
     * New capacity is capped by that limit and Node's maximum buffer size.
     */
    public append(fragment: Buffer, maximumLength: number): boolean {
        const requiredLength = this.used + fragment.length;
        if (
            !Number.isSafeInteger(requiredLength)
            || !(requiredLength <= maximumLength)
            || requiredLength > constants.MAX_LENGTH
        ) {
            return false;
        }
        // An empty fragment contributes no data, but the current length must
        // still satisfy the caller's limit (which may have changed).
        if (fragment.length === 0) {
            return true;
        }
        if (requiredLength > this.storage.length) {
            const capacity = Math.min(
                Math.floor(maximumLength),
                constants.MAX_LENGTH,
                Math.max(requiredLength, this.storage.length * 2, 256),
            );
            const replacement = Buffer.allocUnsafe(capacity);
            this.storage.copy(replacement, 0, 0, this.used);
            this.storage = replacement;
        }
        fragment.copy(this.storage, this.used);
        this.used = requiredLength;
        return true;
    }

    /**
     * Return a view of the initialized bytes, for inspecting an incomplete
     * unit. Treat the view as read-only; it shares this buffer's storage.
     */
    public view(): Buffer {
        return this.storage.subarray(0, this.used);
    }

    /**
     * Transfer the initialized bytes and release this object's reference to
     * the storage. The result may retain unused capacity and shares storage
     * with any earlier views; those views must remain read-only. Reset before
     * notifying listeners so a reentrant event can assemble the next unit.
     */
    public take(): Buffer {
        const result = this.view();
        this.clear();
        return result;
    }

    /** Discard an incomplete unit and release its storage. */
    public clear(): void {
        this.storage = Buffer.alloc(0);
        this.used = 0;
    }
}
