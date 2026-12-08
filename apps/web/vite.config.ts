/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import {
  buildAdvisoryHtml,
  buildRobots,
  buildSitemap,
  fetchPublishedAdvisories,
  type PublishedAdvisory,
} from './src/lib/seo-files';
import { PUBLIC_PAGES } from './src/lib/site';

/**
 * Emits the crawler files at build time, so their absolute URLs follow
 * `VITE_SITE_URL` instead of a hardcoded host. Published advisories are
 * fetched from `VITE_API_URL` for the sitemap and for per-advisory HTML with
 * its own link preview; when the API is unavailable, the build still emits
 * the static pages.
 */
function seoFiles(siteUrl: string, apiUrl: string): Plugin {
  let advisories: PublishedAdvisory[] = [];

  return {
    name: 'migo-seo-files',
    apply: 'build',
    transformIndexHtml(html) {
      // Vite replaces `%VITE_SITE_URL%` on its own when the env var is set;
      // this keeps the fallback working when it isn't (tests, local builds).
      return html.replaceAll('%VITE_SITE_URL%', siteUrl);
    },
    async generateBundle() {
      try {
        advisories = await fetchPublishedAdvisories(apiUrl);
      } catch (error) {
        this.warn(
          `Could not list published advisories for the sitemap and page previews: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: buildRobots(siteUrl),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: buildSitemap(
          PUBLIC_PAGES,
          siteUrl,
          advisories.map(({ id }) => `/advisories/${id}`),
        ),
      });
    },
    async writeBundle(options, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset' || advisories.length === 0) return;
      const outDir = options.dir;
      if (!outDir) {
        this.warn(
          'No output directory, so advisory pages were not prerendered',
        );
        return;
      }

      const indexHtml =
        typeof index.source === 'string'
          ? index.source
          : new TextDecoder().decode(index.source);

      await Promise.all(
        advisories.map(async (advisory) => {
          const file = join(outDir, 'advisories', `${advisory.id}.html`);
          await mkdir(dirname(file), { recursive: true });
          await writeFile(
            file,
            buildAdvisoryHtml(indexHtml, advisory, siteUrl),
          );
        }),
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const siteUrl = (env.VITE_SITE_URL || 'http://localhost:5173').replace(
    /\/+$/,
    '',
  );
  const apiUrl = (env.VITE_API_URL || 'http://localhost:3000').replace(
    /\/+$/,
    '',
  );

  return {
    plugins: [
      tanstackRouter({ target: 'react', autoCodeSplitting: true }),
      react(),
      tailwindcss(),
      seoFiles(siteUrl, apiUrl),
      VitePWA({
        registerType: 'autoUpdate',
        pwaAssets: { config: true },
        manifest: {
          name: 'MIGO',
          short_name: 'MIGO',
          description: 'MDRRMO Miagao incident reporting and response',
          lang: 'en',
          start_url: '/',
          display: 'standalone',
          theme_color: '#233052',
          background_color: '#ffffff',
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          /*
           * MapLibre (~1 MB), the map page and the triage dashboard stay out of
           * the install-time precache, so residents never download them and
           * only pages that show a map load MapLibre (NFR9). They're cached on
           * first use instead; hashed file names make CacheFirst safe. Without
           * them offline, a map shows its "Map unavailable" note.
           *
           * Prerendered advisory HTML is for crawlers only; the SPA shell
           * renders those routes, so it isn't precached per advisory.
           */
          globIgnores: [
            '**/assets/map-*',
            '**/assets/maplibre-gl-*',
            '**/assets/triage-*',
            'advisories/*.html',
          ],
          runtimeCaching: [
            {
              urlPattern:
                /\/assets\/(?:map|maplibre-gl|triage)-[^/]+\.(?:js|css)$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'map-assets',
                // Old builds' files drop out instead of piling up.
                expiration: { maxEntries: 8 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['src/testing/setup.ts'],
      // Turbo runs this suite beside the API tests and builds; under that load a
      // page can take past Vitest's default 5s to render.
      testTimeout: 15_000,
      // Half the cores each, so this suite and the API one together fit the machine.
      maxWorkers: '50%',
    },
  };
});
