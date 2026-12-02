import { useMemo } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { NewProjectModal, useProjects } from '../../features/projects';
import { ProjectActionsDropdown } from '../../features/projects/ProjectActionsDropdown';
import { useProjectLimit } from '../../features/projects/hooks/useProjectLimit';
import { ProjectLimitModal } from '../../features/projects/modals/ProjectLimitModal';
import { getGroupAttentionKey, useAttentionKeys } from '../../providers/ConversationAttentionProvider';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { CollapsibleSidebarSection } from './components/CollapsibleSidebarSection';
import { SidebarItem } from './components/SidebarItem';
import { SidebarNavList } from './components/SidebarNavList';

import './ProjectsSidebarSection.scss';

interface ProjectsSidebarSectionProps {
    onItemClick?: () => void;
    isSmallScreen: boolean;
}

const DEFAULT_PROJECT_LIMIT = 5;

export const ProjectsSidebarSection = ({ onItemClick, isSmallScreen }: ProjectsSidebarSectionProps) => {
    const projects = useProjects();
    const history = useHistory();
    const location = useLocation();

    const isGuest = useIsGuest();
    const { checkCanCreateProject } = useProjectLimit();
    const { bySpace: attentionBySpace } = useAttentionKeys();
    const newProjectModal = useModalStateObject();
    const projectLimitModal = useModalStateObject();

    const currentProjectId = useMemo(() => {
        const match = location.pathname.match(/^\/projects\/([^/]+)/);
        return match ? match[1] : null;
    }, [location.pathname]);

    const handleProjectsHeaderClick = () => {
        if (onItemClick) {
            onItemClick();
        }
        history.push('/projects');
    };

    const handleProjectsClick = () => {
        if (onItemClick) {
            onItemClick();
        }
        history.push('/projects');
    };

    const handleCreateProject = (e: React.MouseEvent) => {
        e.stopPropagation();

        const projectLimit = checkCanCreateProject();
        if (projectLimit !== 'allowed') {
            if (projectLimit === 'limit') {
                projectLimitModal.openModal(true);
            }
            return;
        }

        newProjectModal.openModal(true);
    };

    const visibleProjects = projects.filter(
        (project, index) => index < DEFAULT_PROJECT_LIMIT || attentionBySpace.has(project.id)
    );
    const sectionAttentionKey = getGroupAttentionKey(
        visibleProjects.map((project) => attentionBySpace.get(project.id)?.key)
    );

    if (isGuest) {
        return (
            <div className="projects-sidebar-section">
                <button
                    className="sidebar-item flex items-center gap-3 w-full px-3 radius-12 cursor-pointer"
                    onClick={handleProjectsHeaderClick}
                    aria-label={c('collider_2025:Button').t`Projects`}
                >
                    <div className="sidebar-item-icon flex items-center justify-start shrink-0">
                        <LumoIcon name="FolderOpen" size={18} className="rtl:mirror" />
                    </div>
                    <span className="sidebar-item-text flex-1 flex items-center text-nowrap overflow-hidden gap-2">
                        {c('collider_2025:Button').t`Projects`}
                    </span>
                </button>
            </div>
        );
    }

    if (isSmallScreen) {
        return (
            <SidebarItem
                icon="FolderOpen"
                label={c('collider_2025:Button').t`Projects`}
                onClick={handleProjectsHeaderClick}
            />
        );
    }

    return (
        <>
            <CollapsibleSidebarSection
                label={c('collider_2025:Button').t`Projects`}
                onHeaderClick={handleProjectsHeaderClick}
                actionButton={
                    <Button
                        icon
                        onClick={handleCreateProject}
                        aria-label={c('collider_2025:Button').t`Create project`}
                        title={c('collider_2025:Button').t`Create project`}
                        size="small"
                        shape="ghost"
                    >
                        <LumoIcon name="Plus" width={16} height={16} />
                    </Button>
                }
                className="projects-sidebar-section"
                attentionKey={sectionAttentionKey}
            >
                <div className="projects-list">
                    {projects.length > 0 && (
                        <SidebarNavList
                            items={visibleProjects.map((project) => {
                                return {
                                    id: project.id,
                                    to: `/projects/${project.id}`,
                                    label: project.name,
                                    isSelected: currentProjectId === project.id,
                                    trailingContent: <ProjectActionsDropdown project={project} />,
                                    attentionKey: attentionBySpace.get(project.id)?.key,
                                };
                            })}
                            onItemClick={onItemClick}
                        />
                    )}
                    {projects.length > DEFAULT_PROJECT_LIMIT && (
                        <button
                            className="lumo-sidebar-section-more project-sidebar-item-see-all flex items-center justify-center px-3 py-2 lumo-body-medium lumo-color-glyph-mid transition-colors"
                            onClick={handleProjectsClick}
                        >
                            {c('collider_2025:Button').t`See all`}
                        </button>
                    )}
                    {projects.length === 0 && (
                        <div className="px-3 py-2 lumo-body-medium lumo-color-glyph-mid">{c('collider_2025:Info')
                            .t`No projects yet`}</div>
                    )}
                </div>
            </CollapsibleSidebarSection>
            {newProjectModal.render && <NewProjectModal {...newProjectModal.modalProps} />}
            {projectLimitModal.render && <ProjectLimitModal {...projectLimitModal.modalProps} />}
        </>
    );
};
