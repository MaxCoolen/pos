import { createHash } from 'node:crypto'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Strikte Content-Security-Policy als <meta> in de gebouwde index.html.
 * Werkt zowel in Electron (file://, waar response-headers niet gelden) als op
 * Vercel. Inline-scripts zijn alleen toegestaan via hun exacte sha256-hash, dus
 * geïnjecteerde code (XSS) kan niet draaien. Alleen bij `build`: de dev-server
 * heeft inline-scripts nodig voor hot reload.
 */
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
          // De HTML-parser zet CRLF/CR om naar LF vóór het hashen (index.html heeft
          // op Windows CRLF), dus hier hetzelfde doen, anders klopt de hash niet
          .map((m) => (m[1] ?? '').replace(/\r\n?/g, '\n'))
          .map((code) => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`)
        const csp = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`.trim(),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https:",
          "font-src 'self' data:",
          "media-src 'self' blob:",
          "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
          "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
          "worker-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
        return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
      },
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    // Relatieve base voor Electron (file:// protocol); web gebruikt standaard '/'
    base: process.env.ELECTRON_BUILD === 'true' ? './' : '/',
    // Bak Supabase credentials hard in de Electron build (geen runtime env nodig)
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL ?? ''),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(env.VITE_SUPABASE_ANON_KEY ?? ''),
      'import.meta.env.VITE_MOLLIE_TEST_MODE': JSON.stringify(env.VITE_MOLLIE_TEST_MODE ?? 'false'),
    },
    plugins: [
    react(),
    cspMeta(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Mercaro POS',
        short_name: 'Mercaro',
        description: 'Slimme kassasoftware voor de moderne ondernemer',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: {
        enabled: true,
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api',
              networkTimeoutSeconds: 5,
            },
          },
        ],
      },
    }),
    ],
  }
})
