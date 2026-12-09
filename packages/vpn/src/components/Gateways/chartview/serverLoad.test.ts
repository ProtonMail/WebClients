import { type ServerLoad, getServerLoad } from './serverLoad';
import { HOUR_SECONDS, START, readyWith, reporting } from './serverLoadFixtures';

const axisLabels = (serverLoad: ServerLoad) =>
    serverLoad.status === 'ready' ? serverLoad.readings.map(({ axisLabel }) => axisLabel) : [];

describe('getServerLoad', () => {
    it('is loading while the timelines are on their way', () => {
        expect(getServerLoad({ status: 'loading' }, 's1', '7d')).toEqual({ status: 'loading' });
    });

    it.each([
        { when: 'the response sends one', CapacityThreshold: 90, capacityThreshold: 90 },
        { when: 'the response sends none', CapacityThreshold: null, capacityThreshold: 80 },
    ])('draws the capacity line where $when', ({ CapacityThreshold, capacityThreshold }) => {
        expect(getServerLoad(readyWith([reporting([30])], CapacityThreshold), 's1', '7d')).toMatchObject({
            status: 'ready',
            capacityThreshold,
        });
    });

    it.each([
        { when: 'the last slot was recorded', averages: [30, 45, 60], currentLoad: 60 },
        { when: 'the server missed the last slot', averages: [30, 45, null], currentLoad: 45 },
        { when: 'the server missed every slot', averages: [null, null, null], currentLoad: null },
    ])('reads the current load off the last reading when $when', ({ averages, currentLoad }) => {
        expect(getServerLoad(readyWith([reporting(averages)]), 's1', '7d')).toMatchObject({
            status: 'ready',
            currentLoad,
        });
    });

    it('starts the chart when the server started recording', () => {
        expect(getServerLoad(readyWith([reporting([null, 45, 60], START + HOUR_SECONDS)]), 's1', '24h')).toMatchObject({
            status: 'ready',
            readings: [{ value: 45 }, { value: 60 }],
        });
    });

    it.each([
        { when: 'mid-way through the first slot', DataSince: START + HOUR_SECONDS / 2, values: [30, 45, 60] },
        { when: 'mid-way through the last slot', DataSince: START + 2.5 * HOUR_SECONDS, values: [60] },
    ])('keeps the slot the server started recording in when it started $when', ({ DataSince, values }) => {
        const serverLoad = getServerLoad(readyWith([reporting([30, 45, 60], DataSince)]), 's1', '24h');

        expect(serverLoad).toMatchObject({ status: 'ready', readings: values.map((value) => ({ value })) });
    });

    it.each([
        { when: 'no slot has been recorded for the server', servers: [reporting([], null)] },
        {
            when: 'the server started recording after the last slot',
            servers: [reporting([null, null, null], START + 3 * HOUR_SECONDS)],
        },
        { when: 'the response says nothing of the server', servers: [] },
    ])('is still collecting when $when', ({ servers }) => {
        expect(getServerLoad(readyWith(servers), 's1', '7d')).toEqual({ status: 'collecting' });
    });

    it('keeps only the readings inside the range, counted back from the end of the window', () => {
        const thirtyHours = Array.from({ length: 30 }, (_, hour) => hour);

        expect(getServerLoad(readyWith([reporting(thirtyHours)], null, 30), 's1', '24h')).toMatchObject({
            status: 'ready',
            readings: thirtyHours.slice(6).map((value) => ({ value })),
        });
    });

    it.each([
        { when: 'every slot was recorded', averages: [30, 45, 60], peakLoad: 60, averageLoad: 45 },
        { when: 'a slot was missed', averages: [30, null, 61], peakLoad: 61, averageLoad: 45.5 },
        { when: 'every slot was missed', averages: [null, null, null], peakLoad: null, averageLoad: null },
    ])('reads the peak and average load off the readings when $when', ({ averages, peakLoad, averageLoad }) => {
        expect(getServerLoad(readyWith([reporting(averages)]), 's1', '24h')).toMatchObject({
            status: 'ready',
            peakLoad,
            averageLoad,
        });
    });

    describe('one reading per hour over 24 hours', () => {
        it('names each hour by when it ended, and the hour in progress "Now"', () => {
            expect(getServerLoad(readyWith([reporting([1, 2, 3, 4, 5, 6])], null, 6), 's1', '24h')).toMatchObject({
                status: 'ready',
                readings: [
                    { label: '01:00', value: 1 },
                    { label: '02:00', value: 2 },
                    { label: '03:00', value: 3 },
                    { label: '04:00', value: 4 },
                    { label: '05:00', value: 5 },
                    { label: 'Now', value: 6 },
                ],
            });
        });

        it("writes every third o'clock on the axis, and nothing under the hour in progress", () => {
            const serverLoad = getServerLoad(readyWith([reporting([1, 2, 3, 4, 5, 6])], null, 6), 's1', '24h');

            expect(axisLabels(serverLoad)).toEqual(['', '', '03:00', '', '', '']);
        });
    });

    describe('one reading per 3 hours over 7 days', () => {
        const blocks = [[10, 20, 30], [40, null, 60], [null, null, null], ...Array(7).fill([5, 5, 5])];
        const serverLoad = getServerLoad(readyWith([reporting(blocks.flat())], null, 30), 's1', '7d');

        it('averages the hours of each block, leaving out the missed ones', () => {
            expect(serverLoad).toMatchObject({
                status: 'ready',
                readings: [20, 50, null, 5, 5, 5, 5, 5, 5, 5].map((value) => ({ value })),
            });
        });

        it('names each block by when it ended, and the block in progress "Now"', () => {
            expect(serverLoad).toMatchObject({
                status: 'ready',
                readings: [
                    'Wed 03:00',
                    'Wed 06:00',
                    'Wed 09:00',
                    'Wed 12:00',
                    'Wed 15:00',
                    'Wed 18:00',
                    'Wed 21:00',
                    'Thu 00:00',
                    'Thu 03:00',
                    'Now',
                ].map((label) => ({ label })),
            });
        });

        it('writes the weekday on the axis where a day starts', () => {
            expect(axisLabels(serverLoad)).toEqual(['Wed', '', '', '', '', '', '', '', 'Thu', '']);
        });

        it('writes nothing under a first day the range opens partway through', () => {
            const partial = getServerLoad(
                readyWith([reporting([1, 2, 3, 4, 5, 6], START + HOUR_SECONDS)], null, 6),
                's1',
                '7d'
            );

            expect(axisLabels(partial)).toEqual(['', '']);
        });

        it('reads the current and peak load off the hours, not the blocks drawn', () => {
            expect(getServerLoad(readyWith([reporting([30, 45, 60])]), 's1', '7d')).toMatchObject({
                status: 'ready',
                readings: [{ value: 45 }],
                currentLoad: 60,
                peakLoad: 60,
                averageLoad: 45,
            });
        });
    });

    describe('two readings per day over 30 days', () => {
        const halfDays = [...Array(12).fill(10), ...Array(12).fill(20), ...Array(24).fill(30), 40, 40];
        const serverLoad = getServerLoad(readyWith([reporting(halfDays)], null, 50), 's1', '30d');

        it('averages the hours of each half-day, names it by when it ended, and the one in progress "Now"', () => {
            expect(serverLoad).toMatchObject({
                status: 'ready',
                readings: [
                    { label: 'Nov 15, 12:00', value: 10 },
                    { label: 'Nov 16, 00:00', value: 20 },
                    { label: 'Nov 16, 12:00', value: 30 },
                    { label: 'Nov 17, 00:00', value: 30 },
                    { label: 'Now', value: 40 },
                ],
            });
        });

        it('writes the date on the axis where a day starts, every fifth day of the month', () => {
            expect(axisLabels(serverLoad)).toEqual(['Nov 15', '', '', '', '']);
        });
    });
});
