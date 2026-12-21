import type { Turn } from '@proton/lumo-api-client/core/types';
import { Role } from '@proton/lumo-api-client/types-api';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { buildTranslationPrompt } from './buildTranslationPrompt';
import { UntranslatedError } from './errors';
import type { Language, SourceLanguage } from './languages';
import { AUTO_DETECT } from './languages';
import { complete } from './lumo';
import type { ParsedTranslation } from './parseTranslationOutput';
import { parseTranslationOutput } from './parseTranslationOutput';
import type { TranslationStyle } from './translationStyle';
import type { Usage } from './usage';

export interface TranslateRequest {
    /** Text to translate. Leave empty to translate the text found in `image`. */
    text: string;
    /** Base64-encoded image whose text should be translated. */
    image?: string;
    source: SourceLanguage;
    target: Language;
    /** The language to translate into instead when the text is in `target` already. Only with a detected source. */
    fallbackTarget?: Language;
    style: TranslationStyle;
    /** The model reasons first: for documents whose careful translation is asked for */
    isCareful?: boolean;
    usage: Usage;
    signal?: AbortSignal;
    onProgress?: (partial: ParsedTranslation) => void;
}

export interface TranslateResult extends ParsedTranslation {
    modelID?: string;
}

export const translate = async (api: Api, request: TranslateRequest): Promise<TranslateResult> => {
    const { text, image, source, target, fallbackTarget, style, isCareful, usage, signal, onProgress } = request;
    const expectsDetectedLanguage = source === AUTO_DETECT;

    const turn: Turn = {
        role: Role.User,
        content: buildTranslationPrompt({
            text,
            source,
            target,
            fallbackTarget,
            style,
            fromImage: image !== undefined,
        }),
        ...(image !== undefined && { images: [{ encrypted: false, image_id: 'translate-source', data: image }] }),
    };

    let modelID: string | undefined;
    const raw = await complete(api, turn, {
        usage,
        characters: text.length,
        signal,
        isCareful,
        onProgress: (partial) => onProgress?.(parseTranslationOutput(partial, expectsDetectedLanguage)),
        onModel: (model) => {
            modelID = model;
        },
    });

    const result = parseTranslationOutput(raw, expectsDetectedLanguage);
    const translation = result.translation.trim();
    // An image may have no text, but a text always has a translation.
    if (!translation && image === undefined) {
        throw new UntranslatedError();
    }
    return { ...result, translation, isPending: false, modelID };
};
