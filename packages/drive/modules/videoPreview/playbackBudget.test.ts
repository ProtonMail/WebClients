import { createPlaybackBudget } from './playbackBudget';

const MiB = 1024 * 1024;

it('limits metadata reads and then bounds a seek even if it never finds a keyframe', () => {
    const budget = createPlaybackBudget();
    budget.read(16 * MiB);
    expect(() => budget.read(1)).toThrow();
    budget.startFragment();
    budget.read(32 * MiB);
    expect(() => budget.read(1)).toThrow();
});

it('limits the combined packet payload until the muxer emits another fragment', () => {
    const budget = createPlaybackBudget();
    budget.startFragment();
    budget.addPacket(30 * MiB);
    budget.startFragment();
    budget.addPacket(31 * MiB);
    expect(() => budget.addPacket(2 * MiB)).toThrow();
});
