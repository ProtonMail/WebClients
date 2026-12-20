/** A canvas that works in a worker. Safari has them since 16.4: `canKeepLayout` checks before any of this code runs. */
export const createCanvas = (width: number, height: number) => {
    // eslint-disable-next-line compat/compat
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
        throw new Error('This browser has no canvas in workers');
    }
    return { canvas, context };
};
