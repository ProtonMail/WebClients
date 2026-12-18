const MAX_SAMPLE_BYTES = 64 * 1024;

// A sample is one timed piece of a track's data. For a text track, it may
// contain a subtitle or mark a gap with no text. The sample tables give us
// its byte size, where its chunk starts in the file, and when it is displayed.
type Table = ReadonlyMap<string, DataView>;

function required(table: Table, name: string) {
    const data = table.get(name);
    if (!data) {
        throw new Error('Missing MP4 sample table');
    }
    return data;
}

function rowCount(data: DataView, width: number, limit: number) {
    const count = data.getUint32(4);
    if (count > limit || data.byteLength !== 8 + count * width) {
        throw new Error('Invalid MP4 table length');
    }
    return count;
}

function sampleSizes(table: Table, budget: number) {
    const compact = table.get('stz2');
    const data = compact ?? required(table, 'stsz');
    const count = data.getUint32(8);
    if (count > budget) {
        return;
    }
    const fixed = compact ? 0 : data.getUint32(4);
    const bits = compact ? data.getUint8(7) : 32;
    if (
        (compact && (table.has('stsz') || ![4, 8, 16].includes(bits))) ||
        data.byteLength !== 12 + (fixed ? 0 : Math.ceil((count * bits) / 8))
    ) {
        throw new Error('Invalid MP4 sample sizes');
    }
    function sizeAt(index: number) {
        if (fixed) {
            return fixed;
        }
        const offset = 12 + Math.floor((index * bits) / 8);
        switch (bits) {
            case 4:
                // Two sizes per byte, high nibble first.
                return index % 2 ? data.getUint8(offset) & 15 : data.getUint8(offset) >>> 4;
            case 8:
                return data.getUint8(offset);
            case 16:
                return data.getUint16(offset);
            default:
                return data.getUint32(offset);
        }
    }
    return { count, sizeAt };
}

function timing(data: DataView, count: number) {
    const rows = rowCount(data, 8, count);
    const signed = data.getUint8(0) === 1;
    const values = new Float64Array(count);
    let index = 0;
    for (let row = 0; row < rows; row++) {
        const offset = 8 + row * 8;
        const length = data.getUint32(offset);
        if (!length || length > count - index) {
            throw new Error('Invalid MP4 timing run');
        }
        const value = signed ? data.getInt32(offset + 4) : data.getUint32(offset + 4);
        values.fill(value, index, index + length);
        index += length;
    }
    if (index !== count) {
        throw new Error('Incomplete MP4 timing table');
    }
    return values;
}

function* chunks(table: Table, count: number) {
    const wide = table.get('co64');
    const offsets = wide ?? required(table, 'stco');
    const chunkCount = rowCount(offsets, wide ? 8 : 4, count);
    const mapping = required(table, 'stsc');
    const rows = rowCount(mapping, 12, chunkCount);
    // stsc runs use one-based chunk numbers and sample description IDs.
    if ((wide && table.has('stco')) || !rows || mapping.getUint32(8) !== 1) {
        throw new Error('Invalid MP4 chunk table');
    }
    for (let row = 0; row < rows; row++) {
        const position = 8 + row * 12;
        const first = mapping.getUint32(position);
        const samples = mapping.getUint32(position + 4);
        const next = row + 1 < rows ? mapping.getUint32(position + 12) : chunkCount + 1;
        if (next <= first || next > chunkCount + 1 || !samples || mapping.getUint32(position + 8) !== 1) {
            throw new Error('Invalid MP4 chunk run');
        }
        for (let chunk = first - 1; chunk < next - 1; chunk++) {
            const offset = wide ? Number(wide.getBigUint64(8 + chunk * 8)) : offsets.getUint32(8 + chunk * 4);
            yield { samples, offset };
        }
    }
}

export type IndexedCue = { offset: number; size: number; startTime: number; endTime: number };

export function indexSamples(table: Table, budget: number, fileSize: number, timescale: number, editOffset: number) {
    const sizes = sampleSizes(table, budget);
    if (!sizes) {
        // Leave the shared budget available for other subtitle tracks.
        return;
    }
    const { count, sizeAt } = sizes;
    const cues: IndexedCue[] = [];
    if (!count) {
        return { count, cues };
    }
    const durations = timing(required(table, 'stts'), count);
    const composition = table.get('ctts');
    const shifts = composition && timing(composition, count);
    let index = 0;
    let decodeTime = 0;
    for (const chunk of chunks(table, count)) {
        if (chunk.samples > count - index) {
            throw new Error('Too many MP4 samples in chunk');
        }
        let offset = chunk.offset;
        for (let i = 0; i < chunk.samples; i++) {
            const size = sizeAt(index);
            if (!Number.isSafeInteger(offset) || offset > fileSize - size) {
                throw new Error('Invalid MP4 subtitle range');
            }
            const time = (decodeTime + (shifts?.[index] ?? 0)) / timescale + editOffset;
            const startTime = Math.max(0, time);
            const endTime = time + durations[index] / timescale;
            if (size >= 2 && size <= MAX_SAMPLE_BYTES && endTime > startTime) {
                cues.push({ offset, size, startTime, endTime });
            }
            decodeTime += durations[index];
            offset += size;
            index++;
        }
    }
    if (index !== count) {
        throw new Error('Incomplete MP4 chunk table');
    }
    return { count, cues: cues.sort((a, b) => a.startTime - b.startTime) };
}
