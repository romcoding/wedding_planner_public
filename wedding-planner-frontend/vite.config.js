/* eslint-env node */
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

// Rebrands the static <head> for the "template" edition (Wedi planner without
// AI). The default "full" edition HTML is left exactly as written.
function editionHtml(env) {
  const isTemplate = String(env.VITE_EDITION || '').trim().toLowerCase() === 'template'
  return {
    name: 'edition-html',
    transformIndexHtml(html) {
      if (!isTemplate) return html
      const name = env.VITE_PRODUCT_NAME || 'Wedi'
      const site = (env.VITE_SITE_URL || '').replace(/\/+$/, '')
      const title = `${name} — Plan your wedding in one calm place`
      const desc =
        'Guest list, RSVPs, budget, tasks, seating and your wedding website in one place. Free to start.'
      let out = html
        .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
        .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${desc}$2`)
        .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
        .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`)
        .replace(/(<meta property="og:site_name" content=")[^"]*(")/, `$1${name}$2`)
        .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${name}$2`)
        .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${desc}$2`)
        .replace(/\s*<meta property="og:image"[^>]*>/, '')
        .replace(/\s*<meta name="twitter:image"[^>]*>/, '')
        .replace('content="summary_large_image"', 'content="summary"')
        .replace(/<link rel="icon"[^>]*>/, '<link rel="icon" type="image/svg+xml" href="/favicon-wedi.svg" />')
      out = site
        ? out
            .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${site}/$2`)
            .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${site}$2`)
        : out
            .replace(/\s*<link rel="canonical"[^>]*>/, '')
            .replace(/\s*<meta property="og:url"[^>]*>/, '')
      return out
    },
  }
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Fail the build immediately if VITE_API_URL is not set in production.
  // This prevents silent misconfiguration where all API calls return 404.
  if (mode === 'production' && !env.VITE_API_URL) {
    throw new Error(
      'VITE_API_URL is not set for production build.\n' +
      'Create wedding-planner-frontend/.env.production with:\n' +
      '  VITE_API_URL=https://wedding-planner-api.<subdomain>.workers.dev/api\n' +
      'See DEPLOY.md for details.'
    )
  }

  return {
    plugins: [react(), editionHtml(env)],
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        // Single source of truth for the wedding-website theme tokens, shared
        // with the Python server renderer (see scripts/check-themes.mjs).
        '@shared': path.resolve(__dirname, '../shared'),
      },
    },
    build: {
      rollupOptions: {
        // Only main app - moodboard built separately with vite.moodboard.config.js
        input: path.resolve(__dirname, 'index.html'),
      },
    },
    server: {
      port: 5173,
      // Allow importing shared/themes.json from the repo root (outside the
      // frontend project root) during dev.
      fs: { allow: [path.resolve(__dirname, '..')] },
      proxy: {
        // `pywrangler dev` serves the Worker on 8787 (see DEVELOPMENT.md).
        '/api': {
          target: 'http://localhost:8787',
          changeOrigin: true,
        },
      },
    },
  }
})
