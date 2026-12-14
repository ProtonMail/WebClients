import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { DashboardCard } from '@proton/atoms/DashboardCard/DashboardCard';
import {
    DashboardGrid,
    DashboardGridSection,
    DashboardGridSectionHeader,
} from '@proton/atoms/DashboardGrid/DashboardGrid';

const meta: Meta<typeof DashboardGrid> = {
    title: 'Atoms/DashboardGrid',
    args: {
        columns: 3,
    },
    component: DashboardGrid,
    parameters: {
        docs: {
            description: {
                component: 'DashboardGrid component.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof DashboardGrid>;

export const Default: Story = {
    render: (props) => (
        <DashboardGrid {...props} className="bg-weak p-8">
            <DashboardGridSection position="header-center" spanAll="header">
                <DashboardGridSectionHeader title="Header" />
            </DashboardGridSection>
            <DashboardGridSection position="content-left">
                <DashboardCard>Left</DashboardCard>
            </DashboardGridSection>
            <DashboardGridSection position="content-center">
                <DashboardCard>Center</DashboardCard>
            </DashboardGridSection>
            <DashboardGridSection position="content-right">
                <DashboardCard>Right</DashboardCard>
            </DashboardGridSection>
        </DashboardGrid>
    ),
};

/** A grid inside a page section that has its own h2 titles its header with an h3 */
export const NestedSectionHeader: Story = {
    render: (props) => (
        <DashboardGrid {...props} columns={1} className="bg-weak p-8">
            <DashboardGridSectionHeader
                title="Header as h3"
                subtitle="Inside a section titled with an h2"
                headingLevel={3}
            />
            <DashboardCard>Content</DashboardCard>
        </DashboardGrid>
    ),
};
