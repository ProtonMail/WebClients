import { getServerLoad } from './serverLoad';
import { HOUR_SECONDS, START, readyWith, reporting } from './serverLoadFixtures';

describe('getServerLoad', () => {
    it('is loading while the timelines are on their way', () => {
        expect(getServerLoad({ status: 'loading' }, 's1')).toEqual({ status: 'loading' });
    });

    it('labels each reading with its weekday', () => {
        expect(getServerLoad(readyWith([reporting([30, 45, 60])]), 's1')).toMatchObject({
            status: 'ready',
            points: [
                { label: 'Wed', value: 30 },
                { label: 'Wed', value: 45 },
                { label: 'Wed', value: 60 },
            ],
        });
    });

    it.each([
        { when: 'the response sends one', CapacityThreshold: 90, capacityThreshold: 90 },
        { when: 'the response sends none', CapacityThreshold: null, capacityThreshold: 80 },
    ])('draws the capacity line where $when', ({ CapacityThreshold, capacityThreshold }) => {
        expect(getServerLoad(readyWith([reporting([30])], CapacityThreshold), 's1')).toMatchObject({
            status: 'ready',
            capacityThreshold,
        });
    });

    it.each([
        { when: 'the last slot was recorded', averages: [30, 45, 60], currentLoad: 60 },
        { when: 'the server missed the last slot', averages: [30, 45, null], currentLoad: 45 },
        { when: 'the server missed every slot', averages: [null, null, null], currentLoad: null },
    ])('reads the current load off the last reading when $when', ({ averages, currentLoad }) => {
        expect(getServerLoad(readyWith([reporting(averages)]), 's1')).toMatchObject({ status: 'ready', currentLoad });
    });

    it('starts the chart when the server started recording', () => {
        expect(getServerLoad(readyWith([reporting([null, 45, 60], START + HOUR_SECONDS)]), 's1')).toMatchObject({
            status: 'ready',
            points: [
                { label: 'Wed', value: 45 },
                { label: 'Wed', value: 60 },
            ],
        });
    });

    it.each([
        { when: 'mid-way through the first slot', DataSince: START + HOUR_SECONDS / 2, values: [30, 45, 60] },
        { when: 'mid-way through the last slot', DataSince: START + 2.5 * HOUR_SECONDS, values: [60] },
    ])('keeps the slot the server started recording in when it started $when', ({ DataSince, values }) => {
        const serverLoad = getServerLoad(readyWith([reporting([30, 45, 60], DataSince)]), 's1');

        expect(serverLoad).toMatchObject({ status: 'ready', points: values.map((value) => ({ value })) });
    });

    it.each([
        { when: 'no slot has been recorded for the server', servers: [reporting([], null)] },
        {
            when: 'the server started recording after the last slot',
            servers: [reporting([null, null, null], START + 3 * HOUR_SECONDS)],
        },
        { when: 'the response says nothing of the server', servers: [] },
    ])('is still collecting when $when', ({ servers }) => {
        expect(getServerLoad(readyWith(servers), 's1')).toEqual({ status: 'collecting' });
    });
});
