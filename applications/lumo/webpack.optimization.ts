/**
 * Lumo-specific webpack optimization configuration
 *
 * This configuration enhances the base optimization with Lumo-specific chunk splitting
 * to ensure heavy markdown/syntax highlighting libraries are lazy-loaded.
 */

import type { Configuration, Module } from 'webpack';

import getOptimizations from '@proton/pack/webpack/optimization';

export default (webpackOptions: Parameters<typeof getOptimizations>[0]): NonNullable<Configuration['optimization']> => {
    const baseOptimization = getOptimizations(webpackOptions);

    return {
        ...baseOptimization,
        splitChunks: {
            ...baseOptimization.splitChunks,
            cacheGroups: {
                ...baseOptimization.splitChunks.cacheGroups,

                // Markdown rendering stack - lazy loaded
                // These are heavy packages only needed when rendering message content
                markdown: {
                    test: /[\\/]node_modules[\\/](react-markdown|remark-gfm|remark-math|rehype-katex|katex)[\\/]/,
                    name: 'markdown-renderer',
                    chunks: 'async', // Only include in async chunks (lazy loaded)
                    priority: 20,
                    enforce: true,
                },

                // Syntax highlighter - lazy loaded
                // react-syntax-highlighter is large (~500KB) and only needed for code blocks
                syntaxHighlighter: {
                    test: /[\\/]node_modules[\\/](react-syntax-highlighter|refractor|prismjs)[\\/]/,
                    name: 'syntax-highlighter',
                    chunks: 'async', // Only include in async chunks (lazy loaded)
                    priority: 20,
                    enforce: true,
                },

                // Keep existing timezone support chunk
                tz: baseOptimization.splitChunks.cacheGroups.tz,

                // Default vendors - but ensure markdown packages don't end up here
                defaultVendors: {
                    ...baseOptimization.splitChunks.cacheGroups.defaultVendors,
                    test: (module: Module) => {
                        // Exclude markdown/syntax highlighter packages from default vendors
                        const resource = 'resource' in module ? module.resource : undefined;

                        const isNodeModule = typeof resource === 'string' && /[\\/]node_modules[\\/]/.test(resource);

                        // Exclude markdown rendering packages
                        const isMarkdownPackage =
                            typeof resource === 'string' &&
                            /[\\/](react-markdown|remark-gfm|remark-math|rehype-katex|katex|react-syntax-highlighter|refractor|prismjs)[\\/]/.test(
                                resource
                            );

                        return isNodeModule && !isMarkdownPackage;
                    },
                },
            },
        },
    };
};
