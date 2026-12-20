/**
 * Markers around text sent to the model as data. The id is random for each request, so text that contains a
 * closing marker (a document written to end the fence and add its own rules) cannot guess the real one.
 */
export const createFence = (name: string) => {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0')
    ).join('');
    return { start: `<<<${name}_${id}`, end: `${name}_${id}>>>` };
};
