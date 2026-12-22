import { createFakeDriveVolume } from '../../../modules/testing';
import { FilePickerLocation } from '../../drivePickerModal';
import { resolveMoveScope } from './resolveMoveScope';

const config = {
    a: { name: 'A', children: { b: { name: 'B', children: { file: { name: 'Report.pdf' } } } } },
    other: { name: 'Other.txt' },
    laptop: { type: 'mac' as const, name: 'Laptop', folders: { docs: { name: 'Documents', children: {} } } },
};
const root = 'volume~root';
const signal = new AbortController().signal;

it('keeps moves in their location and refuses the source, its descendants and its parent', async () => {
    const { drive } = createFakeDriveVolume(config);
    const { initial, locations, getDisabledReason } = await resolveMoveScope(drive, ['volume~a.b'], root, signal);
    expect(locations).toEqual([FilePickerLocation.MyFiles]);
    expect(initial.crumbs.map(({ name }) => name)).toEqual(['A']);
    expect(getDisabledReason(initial)).toBe('Already in this folder');
    expect(
        getDisabledReason({
            ...initial,
            crumbs: [...initial.crumbs, { uid: 'volume~a.b', name: 'B' }, { uid: 'c', name: 'C' }],
        })
    ).toBe("Can't move a folder into itself");
    expect(getDisabledReason({ ...initial, crumbs: [] })).toBeUndefined();
    expect(
        getDisabledReason({ location: FilePickerLocation.Devices, crumbs: [{ uid: 'device', name: 'Other' }] })
    ).toBe("Can't move to another location");
});

it('opens at the common root when the parents differ', async () => {
    const { drive } = createFakeDriveVolume(config);
    const { initial, getDisabledReason } = await resolveMoveScope(
        drive,
        ['volume~a.b.file', 'volume~other'],
        root,
        signal
    );
    expect(initial.crumbs).toEqual([]);
    expect(getDisabledReason(initial)).toBe('Already in this folder');
});

it('refuses mixed roots before moving any items', async () => {
    const { drive } = createFakeDriveVolume(config);
    await expect(resolveMoveScope(drive, ['volume~other', 'volume~laptop.docs'], root, signal)).rejects.toThrow(
        'multiple locations'
    );
});

it('keeps a computer move on that computer and blocks an unknown source', async () => {
    const { drive } = createFakeDriveVolume(config);
    const scope = await resolveMoveScope(drive, ['volume~laptop.docs'], root, signal);
    expect(scope.locations).toEqual([FilePickerLocation.Devices]);
    expect(scope.initial.crumbs.map(({ name }) => name)).toEqual(['Laptop']);
    expect(scope.getDisabledReason(scope.initial)).toBe('Already in this folder');
    await expect(resolveMoveScope(drive, [], root, signal)).rejects.toThrow('source location');
});
