import { featureFlagStore } from '@proton/drive/modules/flags';
import { SupportedProtonDocsMimeTypes } from '@proton/shared/lib/drive/constants';
import { PROTON_DOCS_DOCUMENT_MIMETYPE, PROTON_DOCS_SPREADSHEET_MIMETYPE } from '@proton/shared/lib/helpers/mimetype';
import type { FeatureFlag } from '@proton/unleash/Flags';

import { getOpenInDocsInfo, openDocsOrSheetsDocument } from './openInDocs';

type UnleashClient = Parameters<ReturnType<typeof featureFlagStore.getState>['setClient']>[0];

// As the Unleash client of the app, with only `enabled` turned on.
const setFlags = (...enabled: FeatureFlag[]) => {
    const client = { isEnabled: (name: FeatureFlag) => enabled.includes(name) };
    featureFlagStore.getState().setClient(client as unknown as UnleashClient);
};

const document = (isNative: boolean) => ({ type: 'document', isNative });
const spreadsheet = (isNative: boolean) => ({ type: 'spreadsheet', isNative });

const { docx, odt, xlsx, ods } = SupportedProtonDocsMimeTypes;

describe('getOpenInDocsInfo', () => {
    afterEach(() => {
        featureFlagStore.setState({ client: null });
    });

    // Decision table: file type × the four flags, one row per rule whose outcome differs.
    it.each([
        {
            rule: 'Proton doc → opens natively',
            mime: PROTON_DOCS_DOCUMENT_MIMETYPE,
            flags: [],
            expected: document(true),
        },
        {
            rule: 'Docs disabled, Proton doc → not openable',
            mime: PROTON_DOCS_DOCUMENT_MIMETYPE,
            flags: ['DriveDocsDisabled'],
            expected: undefined,
        },
        {
            rule: 'Proton sheet → opens natively',
            mime: PROTON_DOCS_SPREADSHEET_MIMETYPE,
            flags: [],
            expected: spreadsheet(true),
        },
        {
            rule: 'Sheets disabled, Proton sheet → not openable',
            mime: PROTON_DOCS_SPREADSHEET_MIMETYPE,
            flags: ['DocsSheetsDisabled'],
            expected: undefined,
        },
        { rule: '.docx → converts to a doc', mime: docx, flags: [], expected: document(false) },
        { rule: 'Docs disabled, .docx → not openable', mime: docx, flags: ['DriveDocsDisabled'], expected: undefined },
        {
            rule: 'Sheets disabled, .docx → still converts to a doc',
            mime: docx,
            flags: ['DocsSheetsDisabled'],
            expected: document(false),
        },
        { rule: '.xlsx → converts to a sheet', mime: xlsx, flags: [], expected: spreadsheet(false) },
        {
            rule: 'Sheets disabled, .xlsx → not openable',
            mime: xlsx,
            flags: ['DocsSheetsDisabled'],
            expected: undefined,
        },
        {
            rule: 'Docs disabled, .xlsx → still converts to a sheet',
            mime: xlsx,
            flags: ['DriveDocsDisabled'],
            expected: spreadsheet(false),
        },
        { rule: 'ODT off, .odt → not openable', mime: odt, flags: [], expected: undefined },
        { rule: 'ODT on, .odt → converts to a doc', mime: odt, flags: ['DocsODTEnabled'], expected: document(false) },
        {
            rule: 'ODS import on only, .odt → not openable',
            mime: odt,
            flags: ['SheetsODSImportEnabled'],
            expected: undefined,
        },
        {
            rule: 'ODT on and Docs disabled, .odt → not openable',
            mime: odt,
            flags: ['DocsODTEnabled', 'DriveDocsDisabled'],
            expected: undefined,
        },
        { rule: 'ODS import off, .ods → not openable', mime: ods, flags: [], expected: undefined },
        {
            rule: 'ODS import on, .ods → converts to a sheet',
            mime: ods,
            flags: ['SheetsODSImportEnabled'],
            expected: spreadsheet(false),
        },
        { rule: 'ODT on only, .ods → not openable', mime: ods, flags: ['DocsODTEnabled'], expected: undefined },
        {
            rule: 'ODS import on and Sheets disabled, .ods → not openable',
            mime: ods,
            flags: ['SheetsODSImportEnabled', 'DocsSheetsDisabled'],
            expected: undefined,
        },
        {
            rule: 'every format flag on, .pdf → not openable',
            mime: 'application/pdf',
            flags: ['DocsODTEnabled', 'SheetsODSImportEnabled'],
            expected: undefined,
        },
    ] satisfies { rule: string; mime: string; flags: FeatureFlag[]; expected: object | undefined }[])(
        '$rule',
        ({ mime, flags, expected }) => {
            setFlags(...flags);

            expect(getOpenInDocsInfo(mime)).toEqual(expected);
        }
    );
});

describe('openDocsOrSheetsDocument', () => {
    let opened: URL[];

    beforeEach(() => {
        opened = [];
        vi.spyOn(window, 'open').mockImplementation((url) => {
            opened.push(new URL(String(url)));
            return {} as Window;
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Equivalence partition: a native document opens in Docs, in a new tab.
    it('opens a native document in Docs', async () => {
        await openDocsOrSheetsDocument({ uid: 'volume-1~node-1', type: 'document', isNative: true });

        expect(opened).toHaveLength(1);
        expect(opened[0].pathname).toMatch(/\/doc$/);
        expect(Object.fromEntries(opened[0].searchParams)).toEqual({
            mode: 'open',
            volumeId: 'volume-1',
            linkId: 'node-1',
        });
    });

    // Equivalence partition: an imported file opens in Docs to be converted, as a sheet for a spreadsheet.
    it('opens an imported spreadsheet in Sheets for conversion', async () => {
        await openDocsOrSheetsDocument({ uid: 'volume-1~node-2', type: 'spreadsheet', isNative: false });

        expect(opened).toHaveLength(1);
        expect(opened[0].pathname).toMatch(/\/sheet$/);
        expect(Object.fromEntries(opened[0].searchParams)).toEqual({
            mode: 'convert',
            volumeId: 'volume-1',
            linkId: 'node-2',
        });
    });
});
