import type { SectionConfig, SubSectionConfig, SubrouteConfig, SubrouteGroup } from './interface';

export const getIsSubsectionAvailable = (section: SubSectionConfig) => {
    return section.available !== false;
};

export const getIsSubrouteAvailable = (subroute: SubrouteConfig) => {
    return subroute.available !== false;
};

export const getIsSubrouteGroupAvailable = (group: SubrouteGroup) => {
    return Object.values(group.subroutes).some(getIsSubrouteAvailable);
};

/**
 * A section is available unless it's turned off, or it has content (subsections, subroutes or grouped subroutes)
 * and none of it is available, e.g. a page made only of subpages the user can't use. A section with no content
 * at all is available.
 */
export const getIsSectionAvailable = (section: SectionConfig) => {
    if (section.available === false) {
        return false;
    }

    const { subsections = [], subroutes = {}, subrouteGroups = {} } = section;
    const allSubroutes = [
        ...Object.values(subroutes),
        ...Object.values(subrouteGroups).flatMap((group) => Object.values(group.subroutes)),
    ];

    if (!subsections.length && !allSubroutes.length) {
        return true;
    }

    return subsections.some(getIsSubsectionAvailable) || allSubroutes.some(getIsSubrouteAvailable);
};

export const getSectionPath = (path: string, section: SectionConfig) => {
    return `${path}${section.to}`;
};

export const getSubroutePath = (sectionPath: string, subroute: SubrouteConfig) => {
    return `${sectionPath}${subroute.to}`;
};

export const getRoutePaths = (prefix: string, sectionConfigs: SectionConfig[]) => {
    return sectionConfigs.map((section) => getSectionPath(prefix, section));
};
