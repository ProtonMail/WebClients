import { createFakeDriveVolume } from '../../../modules/testing';
import { resolveCopyScope } from './resolveCopyScope';

const config = {
    a: { name: 'A', children: { b: { name: 'B', children: { file: { name: 'Report.pdf' } } } } },
    other: { name: 'Other.txt' },
};
const root = 'volume~root';
const signal = new AbortController().signal;

it('opens in the original folder and restricts neither the location nor the folder', async () => {
    const { drive } = createFakeDriveVolume(config);
    const scope = await resolveCopyScope(drive, ['volume~a.b.file'], root, signal);
    expect(scope.initial?.crumbs.map(({ name }) => name)).toEqual(['A', 'B']);
    expect(scope.locations).toBeUndefined();
    expect(scope.getDisabledReason).toBeUndefined();
});

it('opens at the location root when the items come from several folders', async () => {
    const { drive } = createFakeDriveVolume(config);
    const scope = await resolveCopyScope(drive, ['volume~a.b.file', 'volume~other'], root, signal);
    expect(scope.initial?.crumbs).toEqual([]);
});

it('falls back to the default folder when the original one cannot be resolved', async () => {
    const { drive } = createFakeDriveVolume(config);
    drive.getNodeHierarchy = () => Promise.reject(new Error('Unavailable'));
    expect(await resolveCopyScope(drive, ['volume~a.b.file'], root, signal)).toEqual({});
});
