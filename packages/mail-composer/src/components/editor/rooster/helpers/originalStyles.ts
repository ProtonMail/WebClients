import type {
    ContentModelBlockFormat,
    ContentModelHyperLinkFormat,
    ContentModelImageFormat,
    ContentModelListItemFormat,
    ContentModelListItemLevelFormat,
    ContentModelSegmentFormat,
    ContentModelTableCellFormat,
    FormatApplier,
    FormatAppliersPerCategory,
    FormatParser,
    FormatParsersPerCategory,
} from 'roosterjs-content-model-types';

/**
 * The Content Model only keeps the styles it knows, so an element it renders again, for example after a format change,
 * loses the sender's classes and Outlook's `mso-*` styles. A quoted message is sent as shown, so they must be kept.
 * Proton classes are kept by `protonClassNames`.
 */
type OriginalStylesFormat = (
    | ContentModelBlockFormat
    | ContentModelSegmentFormat
    | ContentModelTableCellFormat
    | ContentModelImageFormat
    | ContentModelHyperLinkFormat
    | ContentModelListItemFormat
    | ContentModelListItemLevelFormat
) & {
    originalClassName?: string;
    msoStyle?: string;
};

const isOwnClass = (className: string) => !className.startsWith('protonmail_') && className !== 'proton-embedded';

const getOwnClassNames = (element: HTMLElement) => Array.from(element.classList).filter(isOwnClass);

/** Browsers don't parse `mso-*` declarations, so they are only in the `style` attribute */
const getMsoDeclarations = (style: string | null) =>
    (style ?? '')
        .split(';')
        .map((declaration) => declaration.trim())
        .filter((declaration) => declaration.toLowerCase().startsWith('mso-'));

const getPropertyName = (declaration: string) => declaration.split(':')[0].trim().toLowerCase();

const setOrDelete = (format: OriginalStylesFormat, key: keyof OriginalStylesFormat, value: string) => {
    if (value) {
        format[key] = value;
    } else {
        delete format[key];
    }
};

/** For formats that belong to their element only: paragraphs, containers, tables, images, links and lists */
const elementParser: FormatParser<OriginalStylesFormat> = (format, element) => {
    setOrDelete(format, 'originalClassName', getOwnClassNames(element).join(' '));
    setOrDelete(format, 'msoStyle', getMsoDeclarations(element.getAttribute('style')).join('; '));
};

/** Links and images keep their own, which must not be copied to the span around them */
const ELEMENTS_WITH_OWN_FORMAT = ['A', 'IMG'];

/** Text inherits the format of the inline elements around it, so their classes and styles add up */
const segmentParser: FormatParser<OriginalStylesFormat> = (format, element) => {
    if (ELEMENTS_WITH_OWN_FORMAT.includes(element.tagName)) {
        return;
    }
    const classNames = new Set([...(format.originalClassName?.split(' ') ?? []), ...getOwnClassNames(element)]);
    const declarations = getMsoDeclarations(element.getAttribute('style'));
    const ownProperties = declarations.map(getPropertyName);
    const inherited = getMsoDeclarations(format.msoStyle ?? '').filter(
        (declaration) => !ownProperties.includes(getPropertyName(declaration))
    );
    setOrDelete(format, 'originalClassName', [...classNames].filter(Boolean).join(' '));
    setOrDelete(format, 'msoStyle', [...inherited, ...declarations].join('; '));
};

/**
 * Setting a style through `element.style` writes the `style` attribute again without the declarations the browser
 * doesn't parse, so the `mso-*` styles are added again once the last format of the element is applied
 */
const pendingMsoStyles = new WeakMap<HTMLElement, string>();

const addMsoStyle = (element: HTMLElement, msoStyle: string) => {
    const style = element.getAttribute('style')?.trim().replace(/;$/, '');
    const properties = getMsoDeclarations(style ?? '').map(getPropertyName);
    const missing = getMsoDeclarations(msoStyle).filter(
        (declaration) => !properties.includes(getPropertyName(declaration))
    );
    if (missing.length) {
        element.setAttribute('style', [style, ...missing].filter(Boolean).join('; '));
    }
};

const applyOriginalStyles = (format: OriginalStylesFormat, element: HTMLElement) => {
    if (format.originalClassName) {
        element.classList.add(...format.originalClassName.split(' '));
    }
    if (format.msoStyle) {
        addMsoStyle(element, format.msoStyle);
    }
};

/** Text is written with its styles last, so it needs no second pass */
const segmentApplier: FormatApplier<OriginalStylesFormat> = (format, element) => {
    applyOriginalStyles(format, element);
};

const elementApplier: FormatApplier<OriginalStylesFormat> = (format, element) => {
    applyOriginalStyles(format, element);
    if (format.msoStyle) {
        pendingMsoStyles.set(element, format.msoStyle);
    } else {
        pendingMsoStyles.delete(element);
    }
};

const pendingMsoStyleApplier: FormatApplier<{}> = (_format, element) => {
    const msoStyle = pendingMsoStyles.get(element);
    if (msoStyle) {
        addMsoStyle(element, msoStyle);
        pendingMsoStyles.delete(element);
    }
};

export const originalStylesFormatParsers: Partial<FormatParsersPerCategory> = {
    container: [elementParser],
    table: [elementParser],
    tableRow: [elementParser],
    tableCell: [elementParser],
    image: [elementParser],
    link: [elementParser],
    listItemElement: [elementParser],
    listLevel: [elementParser],
    segment: [segmentParser],
};

const forgetOriginalStylesParser: FormatParser<OriginalStylesFormat> = (format) => {
    delete format.originalClassName;
    delete format.msoStyle;
};

/** roosterjs 8 drops the classes and `mso-*` styles of pasted content, such as Word's `MsoNormal` */
export const forgetOriginalStylesOnPaste = (parsers: Partial<FormatParsersPerCategory>) => {
    Object.keys(originalStylesFormatParsers).forEach((key) => {
        const category = key as keyof FormatParsersPerCategory;
        parsers[category] = [...(parsers[category] ?? []), forgetOriginalStylesParser] as never;
    });
};

/** `segmentOnBlock` and `dataset` are the last formats applied to paragraphs, containers, tables, images, links and lists */
export const originalStylesFormatAppliers: Partial<FormatAppliersPerCategory> = {
    container: [elementApplier],
    table: [elementApplier],
    tableRow: [elementApplier],
    tableCell: [elementApplier],
    image: [elementApplier],
    link: [elementApplier],
    listItemElement: [elementApplier],
    listLevel: [elementApplier],
    styleBasedSegment: [segmentApplier],
    segmentOnBlock: [pendingMsoStyleApplier],
    dataset: [pendingMsoStyleApplier],
};
