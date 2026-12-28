import { mdsvex } from 'mdsvex';
import { enhancedImages } from '@sveltejs/enhanced-img';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { assertDatabaseReady } from './src/lib/server/db/check.ts';

/**
 * Stops `vite dev` from starting without a migrated database. The `init` hook can't do this:
 * in dev, SvelteKit runs it on the first request and turns its errors into error pages.
 */
const databaseCheck = (): Plugin => ({
  name: 'database-check',
  apply: 'serve',
  async configureServer({ config }) {
    const env = loadEnv(config.mode, config.envDir || config.root, '');
    await assertDatabaseReady(env.DATABASE_URL);
  }
});

export default defineConfig({
  plugins: [
    databaseCheck(),
    enhancedImages(),
    tailwindcss(),
    sveltekit({
      compilerOptions: {
        // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
        experimental: { async: true }
      },

      // Builds a standalone Node server into `build/`, run by the Docker image.
      adapter: adapter(),
      preprocess: [mdsvex({ extensions: ['.svx', '.md'] })],
      extensions: ['.svelte', '.svx', '.md'],
      experimental: { remoteFunctions: true }
    })
  ]
});
