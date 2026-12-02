import { useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import lumoEmptyProjects from '@proton/styles/assets/img/lumo/lumo-empty-projects.svg';
import lumoProjects from '@proton/styles/assets/img/lumo/lumo-projects.svg';

import { useNativeComposerVisibilityApi } from '../../components/Composer/hooks/useNativeComposerVisibilityApi';
import { GuestSignInState } from '../../components/Guest/GuestSignInState/GuestSignInState';
import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { useIsLumoSmallScreen } from '../../hooks/useIsLumoSmallScreen';
import { LumoLayoutWithDrawer } from '../../layouts/LumoLayout';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { ProjectCard } from './ProjectCard';
import { getExampleProjects } from './exampleProjects';
import { useProjectLimit } from './hooks/useProjectLimit';
import { useProjects } from './hooks/useProjects';
import { NewProjectModal } from './modals/NewProjectModal';
import { ProjectLimitModal } from './modals/ProjectLimitModal';

import './ProjectsView.scss';

const getRandomProjects = (count: number) => {
    const projects = getExampleProjects();
    const take = Math.min(count, projects.length);
    const indices = new Set<number>();
    while (indices.size < take) {
        const [random] = crypto.getRandomValues(new Uint32Array(1));
        indices.add(random % projects.length);
    }
    return [...indices].map((index) => projects[index]);
};

export const ProjectsView = () => {
    const history = useHistory();
    const isGuest = useIsGuest();
    const { checkCanCreateProject } = useProjectLimit();
    const newProjectModal = useModalStateObject();
    const projectLimitModal = useModalStateObject();
    const myProjects = useProjects();
    const [templateData, setTemplateData] = useState<{ name: string; instructions: string; icon: string } | null>(null);
    const randomProjects = useMemo(() => getRandomProjects(3), []);
    const { isSmallScreen } = useIsLumoSmallScreen();

    const handleCreateProject = () => {
        if (isGuest) {
            return;
        }

        const projectLimit = checkCanCreateProject();
        if (projectLimit !== 'allowed') {
            if (projectLimit === 'limit') {
                projectLimitModal.openModal(true);
            }
            return;
        }

        setTemplateData(null);
        newProjectModal.openModal(true);
    };

    const handleOpenTemplateModal = (name: string, instructions: string, icon: string) => {
        setTemplateData({ name, instructions, icon });
        newProjectModal.openModal(true);
    };

    const handleProjectCreated = (projectId: string) => {
        if (projectId) {
            history.push(`/projects/${projectId}`);
        }
    };

    useNativeComposerVisibilityApi({ hideComposer: true });

    const renderContent = () => {
        if (isGuest) {
            return (
                <GuestSignInState
                    image={lumoProjects}
                    imageAlt={
                        // translator: Accessible description of the project illustration. Projects organize chats, instructions, and files.
                        c('collider_2025:Label').t`Projects`
                    }
                    title={c('collider_2025:Title').t`Sign in to create projects`}
                    description={c('collider_2025:Info')
                        .t`Projects help you organize conversations with custom instructions and files. Sign in or create a free account to get started.`}
                />
            );
        }

        if (myProjects.length > 0) {
            return (
                <>
                    <div className="projects-list-wrapper">
                        <div className="projects-list-header p-2 hidden lumo-label-small lumo-color-glyph-mid md:flex">
                            <span>{c('collider_2025:Label').t`Name`}</span>
                            <span>{c('collider_2025:Label').t`Created`}</span>
                        </div>
                        <div className="projects-list gap-1">
                            {myProjects.map((project) => (
                                <ProjectCard key={project.id} project={project} listRow={!isSmallScreen} />
                            ))}
                        </div>
                    </div>
                    <div className="projects-inspiration-section projects-inspiration-section--with-projects overflow-x-auto py-2">
                        <h2 className="m-0 mb-3 lumo-title-medium lumo-color-glyph">{c('collider_2025:Title')
                            .t`Inspiration`}</h2>
                        <div className="projects-grid mt-0.5 projects-grid--inspiration">
                            {randomProjects.map((project) => (
                                <ProjectCard
                                    key={project.id}
                                    project={project}
                                    onOpenNewProjectModal={handleOpenTemplateModal}
                                />
                            ))}
                        </div>
                    </div>
                </>
            );
        }

        return (
            <>
                <div className="projects-empty-state-wrapper">
                    <div className="projects-empty-state px-5 py-10">
                        <div className="projects-empty-icon mb-6">
                            <img
                                src={lumoEmptyProjects}
                                alt={
                                    // translator: Accessible description of the project illustration. Projects organize chats, instructions, and files.
                                    c('collider_2025:Label').t`Projects`
                                }
                                width={300}
                            />
                        </div>
                        <h2 className="m-0 mb-3 lumo-title-large lumo-color-glyph">
                            {c('collider_2025:Title').t`Get started by creating a new project`}
                        </h2>
                        <p className="projects-empty-description m-0 lumo-body-medium lumo-color-glyph-mid">
                            {c('collider_2025:Info')
                                .t`Projects help you organize conversations with custom instructions and files.`}
                        </p>
                    </div>
                </div>
                <div className="projects-inspiration-section pt-8">
                    <h2 className="m-0 mb-3 lumo-title-medium lumo-color-glyph">{c('collider_2025:Title')
                        .t`Inspiration`}</h2>
                    <div className="projects-grid mt-0.5 projects-grid--inspiration overflow-x-auto py-2">
                        {randomProjects.map((project) => (
                            <ProjectCard
                                key={project.id}
                                project={project}
                                onOpenNewProjectModal={handleOpenTemplateModal}
                            />
                        ))}
                    </div>
                </div>
            </>
        );
    };

    return (
        <>
            <LumoLayoutWithDrawer drawer={{ disabled: true }}>
                <div className="flex flex-column flex-nowrap flex-1 px-4 md:px-10">
                    <div
                        className="flex flex-row flex-nowrap justify-space-between w-full my-4 mx-auto max-w-custom"
                        style={{ '--max-w-custom': '56.25rem' }}
                    >
                        <h1 className="lumo-headline-small">{c('collider_2025:Title').t`My Projects`}</h1>
                        <Button color="norm" onClick={handleCreateProject} disabled={isGuest}>
                            <span className="flex items-center flex-nowrap">
                                <LumoIcon name="Plus" className="mr-2" />
                                {c('collider_2025:Button').t`New project`}
                            </span>
                        </Button>
                    </div>

                    <div className="projects-content gap-8 h-full">{renderContent()}</div>
                </div>
            </LumoLayoutWithDrawer>

            {newProjectModal.render && (
                <NewProjectModal
                    {...newProjectModal.modalProps}
                    initialName={templateData?.name}
                    initialInstructions={templateData?.instructions}
                    initialIcon={templateData?.icon}
                    onProjectCreated={handleProjectCreated}
                />
            )}
            {projectLimitModal.render && <ProjectLimitModal {...projectLimitModal.modalProps} />}
        </>
    );
};
