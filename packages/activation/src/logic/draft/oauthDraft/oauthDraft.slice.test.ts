import { EASY_SWITCH_SOURCES, ImportProvider, ImportType } from '../../../interface';
import { createImporterThunk } from './createImporter.action';
import { resetOauthDraft, setOAuthError, startOauthDraft } from './oauthDraft.actions';
import reducer from './oauthDraft.slice';

const startDraft = (provider: ImportProvider, products: ImportType[]) =>
    reducer(
        { step: 'idle' },
        startOauthDraft({ provider, products, source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS })
    );

const reject = (state: ReturnType<typeof reducer>, handlesOAuthError?: boolean) =>
    reducer(state, createImporterThunk.rejected(new Error('failed'), 'request-id', { handlesOAuthError } as any));

describe('oauthDraft slice', () => {
    it('keeps the draft and flags the error when the importer creation is rejected and the views handle it', () => {
        const pending = reducer(
            startDraft(ImportProvider.GOOGLE, [ImportType.DRIVE]),
            createImporterThunk.pending('request-id', {} as any)
        );
        expect(pending.mailImport?.isCreatingImporter).toBe(true);

        const state = reject(pending, true);

        expect(state.step).toBe('started');
        expect(state.mailImport?.hasOAuthError).toBe(true);
        expect(state.mailImport?.isCreatingImporter).toBe(false);
        expect(state.mailImport?.products).toEqual([ImportType.DRIVE]);
    });

    it('resets the draft when the importer creation is rejected and the views do not handle it, even for a Drive-only draft', () => {
        const drive = reject(startDraft(ImportProvider.GOOGLE, [ImportType.DRIVE]), false);
        expect(drive.step).toBe('idle');
        expect(drive.mailImport).toBeUndefined();
        const mail = reject(startDraft(ImportProvider.GOOGLE, [ImportType.MAIL]));
        expect(mail.step).toBe('idle');
        expect(mail.mailImport).toBeUndefined();
    });

    it('sets the OAuth error and clears it on reset', () => {
        const state = reducer(startDraft(ImportProvider.GOOGLE, [ImportType.DRIVE]), setOAuthError(true));
        expect(state.mailImport?.hasOAuthError).toBe(true);

        expect(reducer(state, resetOauthDraft()).mailImport).toBeUndefined();
    });

    it('ignores the OAuth error when the draft was already reset', () => {
        const reset = reducer(startDraft(ImportProvider.GOOGLE, [ImportType.DRIVE]), resetOauthDraft());

        expect(() => reducer(reset, setOAuthError(true))).not.toThrow();
        expect(reducer(reset, setOAuthError(true)).mailImport).toBeUndefined();
    });
});
