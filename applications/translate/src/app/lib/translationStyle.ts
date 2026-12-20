import spec from './translationSpec.json';

export type TranslationType = 'natural' | 'literal';

/** `standard` lets the model follow the register of the original. */
export type Formality = 'standard' | 'formal' | 'informal';

/**
 * Grammatical gender of the person speaking or spoken to, for languages that mark it (French "content" or
 * "contente"). `unknown` lets the model follow the text; `neutral` asks for wording that marks no gender.
 */
export type Gender = 'unknown' | 'neutral' | 'feminine' | 'masculine';

export const TRANSLATION_TYPES: readonly TranslationType[] = ['natural', 'literal'];
export const FORMALITIES: readonly Formality[] = ['standard', 'formal', 'informal'];

export interface TranslationStyle {
    type: TranslationType;
    formality: Formality;
    speaker: Gender;
    addressee: Gender;
    /** Free-text hint about the situation, such as "email to my landlord". */
    context: string;
}

export const CONTEXT_MAX_LENGTH = spec.contextMaxLength;

export const DEFAULT_STYLE: TranslationStyle = {
    type: 'natural',
    formality: 'standard',
    speaker: 'unknown',
    addressee: 'unknown',
    context: '',
};

export const isDefaultStyle = (style: TranslationStyle): boolean =>
    style.type === DEFAULT_STYLE.type &&
    style.formality === DEFAULT_STYLE.formality &&
    style.speaker === DEFAULT_STYLE.speaker &&
    style.addressee === DEFAULT_STYLE.addressee &&
    style.context.trim() === '';
