// AVChannelLayout uses the ascending bit order of AVChannel for its audio planes.
export const dolbyChannel = {
    frontLeft: 0x001,
    frontRight: 0x002,
    frontCenter: 0x004,
    lfe: 0x008,
    backLeft: 0x010,
    backRight: 0x020,
    frontLeftOfCenter: 0x040,
    frontRightOfCenter: 0x080,
    backCenter: 0x100,
    sideLeft: 0x200,
    sideRight: 0x400,
} as const;

export const dolbyChannelOrder = Object.values(dolbyChannel);
export const supportedDolbyChannelMask = dolbyChannelOrder.reduce<number>((mask, channel) => mask | channel, 0);
