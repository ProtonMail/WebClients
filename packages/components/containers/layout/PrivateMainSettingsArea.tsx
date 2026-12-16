import { Children, type ReactNode, cloneElement, isValidElement, useRef } from 'react';

import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import clsx from '@proton/utils/clsx';

import useAppTitle from '../../hooks/useAppTitle';
import SettingsPageTitle from '../account/SettingsPageTitle';
import SettingsParagraph from '../account/SettingsParagraph';
import ErrorBoundary from '../app/ErrorBoundary';
import BackToMenuButton from './BackToMenuButton';
import PrivateMainArea from './PrivateMainArea';
import SubSettingsSection from './SubSettingsSection';
import {
    SETTINGS_CARD_MAIN_AREA_CLASS,
    SETTINGS_CARD_MAIN_AREA_CLASS_NGC,
    SETTINGS_CARD_WRAPPER_CLASS,
} from './constants';
import { getIsSubsectionAvailable } from './helper';
import type { SettingsAreaConfig } from './interface';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from './interface';
import { useFocusMainOnNavigation } from './useFocusMainOnNavigation';
import { useScrollRestoration } from './useScrollRestoration';

interface PrivateMainSettingsAreaBaseProps {
    breadcrumbs?: ReactNode;
    backButton?: ReactNode;
    title?: string;
    /** Rendered next to the title, e.g. a `Beta` badge. Kept separate from `title` so the document title stays plain text. */
    titleBadge?: ReactNode;
    noTitle?: boolean;
    description?: ReactNode;
    children?: ReactNode;
    wrapperClass?: string;
    mainAreaClass?: string;
    style?: React.CSSProperties;
    variant?: SettingsLayoutVariant;
    maxWidth?: SettingsCardMaxWidth;
}

export const PrivateMainSettingsAreaBase = ({
    breadcrumbs,
    backButton,
    title,
    titleBadge,
    noTitle,
    description,
    children,
    variant = SettingsLayoutVariant.Default,
    wrapperClass = 'container-section-sticky',
    mainAreaClass,
    style,
    maxWidth,
}: PrivateMainSettingsAreaBaseProps) => {
    const mainAreaRef = useRef<HTMLDivElement>(null);
    const titleRef = useRef<HTMLHeadingElement>(null);
    const isNgc = useIsNgc();

    const settingsCardClass = isNgc ? SETTINGS_CARD_MAIN_AREA_CLASS_NGC : SETTINGS_CARD_MAIN_AREA_CLASS;

    useAppTitle(title);

    useScrollRestoration(mainAreaRef);
    useFocusMainOnNavigation(mainAreaRef, titleRef);

    const wrappedSections = Children.toArray(children).map((child) => {
        if (!isValidElement(child)) {
            return null;
        }

        return cloneElement(child);
    });

    return (
        <PrivateMainArea ref={mainAreaRef} className={clsx(variant === 'card' && settingsCardClass, mainAreaClass)}>
            <div
                // A new wrapper when the layout changes, so the spacing doesn't animate between pages
                key={variant}
                className={clsx(variant === 'card' && SETTINGS_CARD_WRAPPER_CLASS, wrapperClass)}
                style={{ '--max-w-custom': maxWidth, ...style }}
            >
                <BackToMenuButton />
                {breadcrumbs && <div className="mt-6 md:mt-0">{breadcrumbs}</div>}
                {noTitle ? (
                    backButton && <div className="mt-6 md:mt-0">{backButton}</div>
                ) : (
                    <SettingsPageTitle
                        ref={titleRef}
                        tabIndex={-1}
                        className={clsx(
                            'flex items-center gap-2 outline-none--at-all',
                            variant === SettingsLayoutVariant.Mobile && 'text-xl',
                            variant === SettingsLayoutVariant.Default && 'mt-14',
                            variant === SettingsLayoutVariant.Card && 'text-5xl',
                            description ||
                                variant === SettingsLayoutVariant.Card ||
                                variant === SettingsLayoutVariant.Mobile
                                ? 'mb-5'
                                : 'mb-14'
                        )}
                    >
                        {backButton}
                        {title}
                        {titleBadge}
                    </SettingsPageTitle>
                )}
                {description && <SettingsParagraph className="mb-6">{description}</SettingsParagraph>}
                <ErrorBoundary>{wrappedSections}</ErrorBoundary>
            </div>
        </PrivateMainArea>
    );
};

interface PrivateMainSettingsAreaProps {
    children: ReactNode;
    config: SettingsAreaConfig;
    wrapperClass?: string;
    mainAreaClass?: string;
    style?: React.CSSProperties;
    variant?: SettingsLayoutVariant;
    maxWidth?: SettingsCardMaxWidth;
}

const PrivateMainSettingsArea = ({
    children,
    config,
    wrapperClass,
    mainAreaClass,
    style,
    variant = SettingsLayoutVariant.Default,
    maxWidth = SettingsCardMaxWidth.Wide,
}: PrivateMainSettingsAreaProps) => {
    const { text, title, noTitle, description, subsections } = config;

    const wrappedSections = Children.toArray(children).map((child, i) => {
        if (!isValidElement(child)) {
            return null;
        }
        const subsectionConfig = subsections?.[i];
        if (!subsectionConfig) {
            throw new Error('Missing subsection');
        }
        if (!getIsSubsectionAvailable(subsectionConfig)) {
            return null;
        }

        return (
            <SubSettingsSection
                key={subsectionConfig.id}
                id={subsectionConfig.id}
                title={subsectionConfig.text}
                invisibleTitle={subsectionConfig.invisibleTitle}
                beta={subsectionConfig.beta}
                variant={subsectionConfig.variant}
                hasOwnCard={subsectionConfig.hasOwnCard}
                className="container-section-sticky-section"
            >
                {child}
            </SubSettingsSection>
        );
    });

    return (
        <PrivateMainSettingsAreaBase
            title={title || text}
            description={description}
            wrapperClass={wrapperClass}
            mainAreaClass={mainAreaClass}
            style={style}
            noTitle={noTitle}
            variant={variant}
            maxWidth={maxWidth}
        >
            {wrappedSections}
        </PrivateMainSettingsAreaBase>
    );
};

export default PrivateMainSettingsArea;
