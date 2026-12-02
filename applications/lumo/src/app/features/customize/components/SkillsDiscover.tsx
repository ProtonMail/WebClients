import { useId, useRef, useState } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { useElementSizeMatch } from '../../../hooks/useElementSizeMatch';
import { shouldShowColumnLayout } from '../../schedules/components/utils/layout';
import type { ProtonPlugin, ProtonPluginGroup } from '../../skills/protonCatalog';
import type { SkillUpgradePath } from '../../skills/useSkillLimit';
import { PluginsUpsellHero } from './PluginsUpsellHero';
import { ProtonPluginCard } from './ProtonPluginCard';
import { ProtonPluginPreviewModal } from './ProtonPluginPreviewModal';

interface SkillsDiscoverProps {
    plugins: ProtonPlugin[];
    /** Plugin id → id of the user's copy, for plugins already added. */
    addedSkillIds: ReadonlyMap<string, string>;
    addingId: string | undefined;
    onAdd: (plugin: ProtonPlugin) => void;
    onOpen: (skillId: string) => void;
    onUpgrade: () => void;
    /** When false, skill sets are shown with an upgrade action instead of Add. */
    canAddSkillSets: boolean;
    /** Hides the upgrade hero while the plan is loading. */
    isPlanLoading: boolean;
    maxActiveSkills: number;
    upgradePath: SkillUpgradePath;
}

const getGroups = (): { id: ProtonPluginGroup; title: string; description: string }[] => [
    {
        id: 'everyday',
        title: c('collider_2025:Title').t`Everyday`,
        description: c('collider_2025:Info').t`Write, plan, learn and stay safe online.`,
    },
    {
        id: 'work',
        title: c('collider_2025:Title').t`Work`,
        description: c('collider_2025:Info').t`Research, analyze data, build decks, design and ship code.`,
    },
    {
        id: 'business',
        title: c('collider_2025:Title').t`Business and product`,
        description: c('collider_2025:Info').t`Run a small business and decide what to build next.`,
    },
];

const getCatalogueSummary = (plugins: ProtonPlugin[]) => {
    const pluginCount = plugins.length;
    const skillCount = plugins.reduce((total, plugin) => total + plugin.skills.length, 0);
    const pluginText = c('collider_2025:Info').ngettext(
        msgid`${pluginCount} skill set`,
        `${pluginCount} skill sets`,
        pluginCount
    );
    const skillText = c('collider_2025:Info').ngettext(msgid`${skillCount} skill`, `${skillCount} skills`, skillCount);
    return `${pluginText} · ${skillText}`;
};

export const SkillsDiscover = ({
    plugins,
    addedSkillIds,
    addingId,
    onAdd,
    onOpen,
    onUpgrade,
    canAddSkillSets,
    isPlanLoading,
    maxActiveSkills,
    upgradePath,
}: SkillsDiscoverProps) => {
    const headingId = useId();
    const containerRef = useRef<HTMLElement>(null);
    const enableColumnLayout = useElementSizeMatch(containerRef, shouldShowColumnLayout);
    const columnCount = enableColumnLayout ? 1 : 2;
    const isLumoPlans2026 = useFlag('LumoPlans2026');
    // With LumoPlans2026 on, users with nothing to buy (e.g. delinquent) don't see the skill sets upsell.
    const showUpsell = !isPlanLoading && !canAddSkillSets && !(isLumoPlans2026 && upgradePath === 'none');
    const previewModal = useModalStateObject();
    const [previewed, setPreviewed] = useState<ProtonPlugin>();
    const [filter, setFilter] = useState<ProtonPluginGroup | 'all'>('all');

    const actionsFor = (plugin: ProtonPlugin) => {
        const skillId = addedSkillIds.get(plugin.id);
        return {
            added: skillId !== undefined,
            adding: addingId === plugin.id,
            onAdd: canAddSkillSets ? () => onAdd(plugin) : undefined,
            onUpgrade: showUpsell ? onUpgrade : undefined,
            onOpen: () => skillId && onOpen(skillId),
        };
    };

    const groups = getGroups();
    const sections = groups
        .filter((group) => filter === 'all' || group.id === filter)
        .map((group) => ({ ...group, plugins: plugins.filter((plugin) => plugin.group === group.id) }))
        .filter((group) => group.plugins.length > 0);

    const filters = [{ id: 'all' as const, title: c('collider_2025:Action').t`All` }, ...groups];

    return (
        <section ref={containerRef} className="flex flex-column flex-nowrap gap-8" aria-labelledby={headingId}>
            {showUpsell ? (
                <PluginsUpsellHero headingId={headingId} maxActiveSkills={maxActiveSkills} upgradePath={upgradePath} />
            ) : (
                <header className="customize-discover-hero flex flex-column flex-nowrap gap-4 p-6 border radius-16">
                    <div className="flex flex-column flex-nowrap gap-2">
                        <span className="lumo-label-small text-uppercase lumo-color-glyph-mid">
                            {getCatalogueSummary(plugins)}
                        </span>
                        <h2 className="m-0 lumo-title-large" id={headingId}>
                            {c('collider_2025:Title').t`Skill sets from ${BRAND_NAME}`}
                        </h2>
                        <p className="max-w-custom m-0 lumo-color-glyph-mid" style={{ '--max-w-custom': '36rem' }}>
                            {c('collider_2025:Info')
                                .t`Each skill set brings together related skills. Use them with / in any chat, or let ${LUMO_SHORT_APP_NAME} pick the right one for you.`}
                        </p>
                    </div>
                </header>
            )}
            <div className="flex flex-wrap gap-2">
                {filters.map((option) => {
                    const active = filter === option.id;
                    return (
                        <Button
                            key={option.id}
                            size="small"
                            pill
                            shape={active ? 'solid' : 'outline'}
                            color={active ? 'norm' : 'weak'}
                            aria-pressed={active}
                            onClick={() => setFilter(option.id)}
                        >
                            {option.title}
                        </Button>
                    );
                })}
            </div>

            {sections.length === 0 ? (
                <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('collider_2025:Info')
                    .t`No skills match your search.`}</p>
            ) : (
                sections.map((section) => (
                    <section
                        key={section.id}
                        className="flex flex-column flex-nowrap gap-4"
                        aria-labelledby={`${headingId}-${section.id}`}
                    >
                        <div className="flex flex-column flex-nowrap gap-0.5">
                            <h3 className="m-0 lumo-title-medium" id={`${headingId}-${section.id}`}>
                                {section.title}
                            </h3>
                            <span className="lumo-body-small lumo-color-glyph-mid">{section.description}</span>
                        </div>
                        <div
                            className="customize-discover-grid gap-4"
                            style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
                        >
                            {section.plugins.map((plugin) => (
                                <ProtonPluginCard
                                    key={plugin.id}
                                    plugin={plugin}
                                    {...actionsFor(plugin)}
                                    onPreview={() => {
                                        setPreviewed(plugin);
                                        previewModal.openModal(true);
                                    }}
                                />
                            ))}
                        </div>
                    </section>
                ))
            )}
            {previewModal.render && previewed && (
                <ProtonPluginPreviewModal {...previewModal.modalProps} plugin={previewed} {...actionsFor(previewed)} />
            )}
        </section>
    );
};
