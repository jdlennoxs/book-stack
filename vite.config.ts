/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'

export default defineConfig(({ mode }) => {
  // Fail the Cloudflare Pages production build (main branch) loudly
  // instead of silently deploying an app that captures nothing.
  // Ported from astro-lane's VERCEL_ENV guard; preview deployments
  // and local builds stay permissive for dev.
  const isCloudflareProduction =
    mode === 'production' &&
    process.env.CF_PAGES === 'true' &&
    (!process.env.CF_PAGES_BRANCH || process.env.CF_PAGES_BRANCH === 'main');
  if (isCloudflareProduction && !process.env.VITE_POSTHOG_PROJECT_TOKEN?.trim()) {
    throw new Error(
      'VITE_POSTHOG_PROJECT_TOKEN is not set: PostHog events would be silently dropped. ' +
        'Set it in the Cloudflare Pages project (Settings > Environment Variables, Production) ' +
        "to the PostHog project's phc_ token (same value as astro-lane's " +
        'PUBLIC_POSTHOG_PROJECT_TOKEN), then redeploy.',
    );
  }

  return {
    plugins: [
      tailwindcss(),
      react(),
      visualizer({ open: true }) // This will open a chart in your browser after the build
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            // Put the heavy hitters in their own file!
            'graphics-engines': ['three', '@react-three/fiber', '@react-three/drei'],
            'physics': ['@react-three/rapier'],
          },
        },
      },
    },
  }
})
