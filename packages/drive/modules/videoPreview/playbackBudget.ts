const MAX_FRAGMENT_BYTES = 32 * 1024 * 1024;

// An unindexed seek can scan clusters without yielding a packet. A long GOP can
// instead yield packets continuously while the muxer holds them until the next keyframe.
export function createPlaybackBudget() {
    let readBytesLeft = 16 * 1024 * 1024;
    let packetBytesLeft = MAX_FRAGMENT_BYTES;
    return {
        read(bytes: number) {
            readBytesLeft -= bytes;
            if (readBytesLeft < 0) {
                throw new Error('Video exceeded the read budget');
            }
        },
        addPacket(bytes: number) {
            packetBytesLeft -= bytes;
            if (packetBytesLeft < 0) {
                throw new Error('Video fragment too large');
            }
        },
        startFragment() {
            readBytesLeft = MAX_FRAGMENT_BYTES;
            packetBytesLeft = MAX_FRAGMENT_BYTES;
        },
    };
}
