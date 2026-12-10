import { useMemo } from 'react';

import { clsx } from 'clsx';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import lumoLogov6Dark from '@proton/styles/assets/img/lumo/lumo-logo-v6-dark.svg';
import lumoLogov6 from '@proton/styles/assets/img/lumo/lumo-logo-v6.svg';

import type { LumoTier } from '../../features/plan/lumoTier';
import { useLumoPlan } from '../../providers/LumoPlanProvider';
import { ThemeTypes, useLumoTheme } from '../../providers/LumoThemeProvider';

import './LumoLogoWithTierTag.scss';

export const LOGO_HEIGHT = '18px';

export type LumoTierTag = 'pro' | 'basic' | 'plus' | 'ultra' | 'visionary';

/** Tag labels are plan names, which are not translated. */
const TIER_TAG_LABELS: Record<LumoTierTag, string> = {
    pro: 'Pro',
    basic: 'Basic',
    plus: 'Plus',
    ultra: 'Ultra',
    visionary: 'Visionary',
};

export const getLogoSrc = (theme: ThemeTypes) => {
    return theme === ThemeTypes.LumoDark ? lumoLogov6Dark : lumoLogov6;
};

const getTierTag = (lumoTier: LumoTier, hasLumoSeat: boolean): LumoTierTag | null => {
    switch (lumoTier) {
        case 'business':
            return 'pro';
        case 'basic':
        case 'ultra':
            return lumoTier;
        case 'plus':
            return 'plus';
        case 'visionary':
            // As before the Lumo 2026 plans: tagged only with a Lumo seat.
            return hasLumoSeat ? 'visionary' : null;
        default:
            return null;
    }
};

const getAltText = (tierTag: LumoTierTag | null) => {
    if (tierTag === 'pro') {
        return `${LUMO_SHORT_APP_NAME} Business`;
    }
    if (tierTag) {
        return `${LUMO_SHORT_APP_NAME} ${TIER_TAG_LABELS[tierTag]}`;
    }
    return LUMO_SHORT_APP_NAME;
};

interface LumoLogoWithTierTagProps {
    /** When set, overrides plan-derived tier. Pass `null` to hide the tag. */
    tierTag?: LumoTierTag | null;
    height?: string;
    className?: string;
    alt?: string;
}

export const LumoLogoWithTierTag = ({ tierTag, height = LOGO_HEIGHT, className, alt }: LumoLogoWithTierTagProps) => {
    const { theme } = useLumoTheme();
    const { lumoTier, hasLumoSeat } = useLumoPlan();

    const logoSrc = useMemo(() => {
        return getLogoSrc(theme);
    }, [theme]);

    const resolvedTierTag = useMemo(() => {
        if (tierTag !== undefined) {
            return tierTag;
        }
        return getTierTag(lumoTier, hasLumoSeat);
    }, [tierTag, lumoTier, hasLumoSeat]);

    const resolvedAlt = alt ?? getAltText(resolvedTierTag);

    return (
        <div className={clsx('flex flex-row flex-nowrap items-center gap-2', className)}>
            <img src={logoSrc} alt={resolvedAlt} height={height} />
            {resolvedTierTag && (
                <span
                    className={clsx(
                        'tier-tag block px-1 py-0.5 radius-4 lumo-label-small',
                        // Basic, Plus, Ultra and Visionary share one grey tag (Figma "Web/Logo with plan tag"); only Pro has its own colors.
                        resolvedTierTag === 'pro' ? 'pro' : 'plus'
                    )}
                >
                    {TIER_TAG_LABELS[resolvedTierTag]}
                </span>
            )}
        </div>
    );
};
