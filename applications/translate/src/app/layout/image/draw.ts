import type { Block } from './blocks';
import { getBlockFace } from './blocks';
import { splitForWrapping } from './face';
import { percentile } from './quads';

const getAvailableWidth = ({ box, lines, align, room }: Block) => {
    const width = box.x1 - box.x0;
    // A paragraph keeps its column.
    const most = lines.length > 1 ? width * 0.04 : Infinity;
    const left = Math.min(room.left, most);
    const right = Math.min(room.right, most);
    return width + { left: right, right: left, center: 2 * Math.min(left, right) }[align];
};

/** From the first baseline to the last. */
const getSpread = (block: Block) => block.box.y1 - block.box.y0 - block.lineHeight + block.size * 0.25;

const wrap = (block: Block, text: string, width: number, language: string) => {
    const face = getBlockFace(block, language);
    return text.split('\n').flatMap((paragraph) => {
        const { pieces, glue } = splitForWrapping(paragraph, language);
        const rows: string[] = [];
        for (const piece of pieces) {
            const longer = rows.length ? `${rows[rows.length - 1]}${glue}${piece}` : piece;
            if (rows.length && face.getLength(longer) <= width) {
                rows[rows.length - 1] = longer;
            } else {
                rows.push(piece);
            }
        }
        return rows;
    });
};

const getRows = (block: Block, width: number, language: string) => {
    const running = block.translation.replace(/\s+/g, ' ').trim();
    if (block.lines.length === 1) {
        return [running];
    }
    const rows = wrap(block, block.translation.trim(), width, language);
    return rows.length > block.lines.length ? wrap(block, running, width, language) : rows;
};

const fit = (block: Block, size: number, language: string) => {
    const face = getBlockFace(block, language);
    const width = getAvailableWidth(block) / size;
    block.finalSize = size;
    block.rows = getRows(block, width * 1.01, language);
    if (Math.max(...block.rows.map((row) => face.getLength(row))) > width + Math.min(width * 0.02, 0.2)) {
        return false;
    }
    return block.rows.length <= block.lines.length || (block.rows.length - 1) * size * 1.15 <= getSpread(block);
};

export const chooseSizes = (blocks: Block[], language: string) => {
    const getAlike = (block: Block) =>
        blocks.filter(
            (other) =>
                other.bold === block.bold &&
                other.serif === block.serif &&
                other.italic === block.italic &&
                other.lines.length > 1 === block.lines.length > 1 &&
                Math.abs(other.size - block.size) < block.size * 0.12
        );
    const getLength = (block: Block) => block.lines.reduce((sum, line) => sum + line.text.length, 0);

    // Boxes of short texts are padded, which makes them look bigger: take the size the long ones agree on.
    const sizes = blocks.map((block) => {
        const alike = getAlike(block).sort((a, b) => a.size - b.size);
        const half = alike.reduce((sum, other) => sum + getLength(other), 0) / 2;
        let length = 0;
        return (
            alike.find((other) => {
                length += getLength(other);
                return length >= half;
            })?.size ?? block.size
        );
    });
    blocks.forEach((block, index) => {
        block.size = sizes[index];
    });

    for (const block of blocks) {
        let { size } = block;
        while (!fit(block, size, language) && size > Math.max(6, block.size * 0.5)) {
            size *= 0.96;
        }
    }
    const common = blocks.map((block) =>
        // What most of them can keep. The few that need to be smaller are.
        percentile(
            getAlike(block).map((other) => other.finalSize / other.size),
            25,
            true
        )
    );
    blocks.forEach((block, index) => {
        if (block.finalSize > block.size * common[index]) {
            fit(block, block.size * common[index], language);
        }
    });
};

export const drawBlock = (ctx: OffscreenCanvasRenderingContext2D, block: Block, language: string) => {
    const { box, align, rows, lines, lineHeight, finalSize } = block;
    const face = getBlockFace(block, language);
    const pitch = rows.length > 1 ? Math.min(block.pitch, getSpread(block) / (rows.length - 1)) : 0;
    const x = { left: box.x0, center: (box.x0 + box.x1) / 2, right: box.x1 }[align];
    // Baseline of a row that is centred in the first line
    let y = box.y0 + lineHeight / 2 + ((face.ascent - face.descent) / 2) * finalSize;
    if (rows.length < lines.length && align === 'center') {
        y += ((lines.length - rows.length) * block.pitch) / 2;
    }
    ctx.save();
    ctx.rotate(block.angle);
    face.apply(ctx, finalSize);
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = `rgb(${block.color.map(Math.round).join(' ')})`;
    rows.forEach((row, index) => ctx.fillText(row, x, y + index * pitch));
    ctx.restore();
};
