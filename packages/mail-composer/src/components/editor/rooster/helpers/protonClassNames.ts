import type {
    ContentModelFormatContainerFormat,
    ContentModelImageFormat,
    DomToModelOption,
    ElementProcessor,
    FormatApplier,
    FormatParser,
    ModelToDomOption,
} from 'roosterjs-content-model-types';

import { originalStylesFormatAppliers, originalStylesFormatParsers } from './originalStyles';

/**
 * Mail finds the signature, the quote and embedded images by these classes, but the Content Model only keeps
 * classes on links, and unwraps a div that has nothing but a class
 */
const PROTON_CLASS_PREFIX = 'protonmail_';
const EMBEDDED_IMAGE_CLASS = 'proton-embedded';

type ClassNameFormat = (ContentModelFormatContainerFormat | ContentModelImageFormat) & { protonClassName?: string };

const isProtonClass = (className: string) =>
    className.startsWith(PROTON_CLASS_PREFIX) || className === EMBEDDED_IMAGE_CLASS;

const hasProtonClass = (element: HTMLElement) => Array.from(element.classList).some(isProtonClass);

/**
 * A pasted signature or quote must not become a second one that mail would find first
 */
export const removeProtonClassNames = (fragment: DocumentFragment) => {
    fragment.querySelectorAll<HTMLElement>('[class]').forEach((element) => {
        element.classList.remove(...Array.from(element.classList).filter(isProtonClass));
    });
};

const getDivProcessor =
    (formatContainerProcessor: ElementProcessor<HTMLElement>): ElementProcessor<HTMLDivElement> =>
    (group, element, context) => {
        if (!hasProtonClass(element)) {
            context.defaultElementProcessors.div?.(group, element, context);
            return;
        }

        const skipFallback = context.skipFormatContainerFallbackCheck;
        context.skipFormatContainerFallbackCheck = true;
        formatContainerProcessor(group, element, context);
        context.skipFormatContainerFallbackCheck = skipFallback;
    };

const classNameParser: FormatParser<ClassNameFormat> = (format, element) => {
    if (hasProtonClass(element)) {
        format.protonClassName = element.className;
    }
};

const classNameApplier: FormatApplier<ClassNameFormat> = (format, element) => {
    if (format.protonClassName) {
        element.className = format.protonClassName;
    }
};

/**
 * A remote image's `src` is the proxy URL and `proton-src` its original URL, which replaces `src` when the draft is saved.
 * The Content Model drops attributes it does not know, so an image it renders again, for example after a click,
 * would be saved with the proxy URL only
 */
const PROTON_ATTRIBUTE_PREFIX = 'proton-';

/** Format values must be primitives, so the attributes are kept as JSON `[name, value]` pairs */
type ProtonAttributesFormat = ContentModelImageFormat & { protonAttributes?: string };

const protonAttributesParser: FormatParser<ProtonAttributesFormat> = (format, element) => {
    const attributes = Array.from(element.attributes).filter(({ name }) => name.startsWith(PROTON_ATTRIBUTE_PREFIX));
    if (attributes.length) {
        format.protonAttributes = JSON.stringify(attributes.map(({ name, value }) => [name, value]));
    }
};

const protonAttributesApplier: FormatApplier<ProtonAttributesFormat> = (format, element) => {
    if (format.protonAttributes) {
        const attributes: [string, string][] = JSON.parse(format.protonAttributes);
        attributes.forEach(([name, value]) => element.setAttribute(name, value));
    }
};

export const getProtonClassNamesDomToModelOption = (
    formatContainerProcessor: ElementProcessor<HTMLElement>
): DomToModelOption => ({
    processorOverride: { div: getDivProcessor(formatContainerProcessor) },
    additionalFormatParsers: {
        ...originalStylesFormatParsers,
        container: [classNameParser, ...(originalStylesFormatParsers.container ?? [])],
        image: [classNameParser, protonAttributesParser, ...(originalStylesFormatParsers.image ?? [])],
    },
});

/** `classNameApplier` replaces the class attribute, so the original classes are added after it */
export const protonClassNamesModelToDomOption: ModelToDomOption = {
    additionalFormatAppliers: {
        ...originalStylesFormatAppliers,
        container: [classNameApplier, ...(originalStylesFormatAppliers.container ?? [])],
        image: [classNameApplier, protonAttributesApplier, ...(originalStylesFormatAppliers.image ?? [])],
    },
};
