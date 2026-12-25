/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack(config, { webpack, isServer, dev }) {
    const groups = config.optimization?.splitChunks?.cacheGroups
    if (!isServer && !dev && groups) {
      // Most workspace pages use the same button and class name helpers.
      // Share one cacheable copy across their browser bundles.
      groups.workspaceControls = {
        test: /[\\/](?:lib[\\/]utils\.ts|components[\\/]ui[\\/]button\.tsx)$/,
        name: 'workspace-controls',
        chunks: 'all',
        enforce: true,
        priority: 40,
      }
      // The store, tracker, visit and report pages all use the same PDF viewer.
      // Keep a single cacheable copy across their production browser bundles.
      groups.fraPdfViewer = {
        test: /[\\/]components[\\/]fra[\\/]saved-fra-pdf-viewer\.tsx$/,
        name: 'fra-pdf-viewer',
        chunks: 'all',
        enforce: true,
        priority: 40,
      }
    }
    config.plugins.push({
      apply(compiler) {
        compiler.hooks.thisCompilation.tap('PreservePdfJsModules', (compilation) => {
          compilation.hooks.processAssets.tap({
            name: 'PreservePdfJsModules',
            stage: webpack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_SIZE - 1,
          }, () => {
            for (const asset of compilation.getAssets()) {
              // These native ESM assets are already minified upstream. Next 14's
              // script-mode asset minifier must not re-parse their import/export.
              if (/(?:^|\/)pdfjs-dist\/build\/pdf(?:\.worker)?\.min\.mjs$/.test(asset.info.sourceFilename || '')) {
                compilation.updateAsset(asset.name, asset.source, { minimized: true })
              }
            }
          })
        })
      },
    })
    return config
  },
  experimental: {
    outputFileTracingIncludes: {
      '/api/fra-pilot/*/pdf': ['./components/fra-pilot/report.css', './public/kss-logo.png', './public/fra-*.png', './public/fire-*.png', './public/emergency-evacuation-flow.png'],
      "/api/audit-studio/*": ["./docs/audit-studio/*.jpg", "./docs/audit-studio/*.png", "./docs/audit-studio/safetyculture-introduction-v1.pdf", "./docs/admin-guides/audit-studio/*"],
      '/api/fra-reports/generate-pdf': ['./node_modules/pdf-parse/dist/pdf-parse/cjs/*', './node_modules/pdf-parse/dist/pdf-parse/esm/*', './node_modules/pdf-parse/dist/worker/pdf.worker.mjs', './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'],
      '/api/audit-pdfs/*': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'],
    },
    // This renderer reads only focus images. A dynamic public-file resolver
    // otherwise makes Next trace the entire public directory into its function.
    // These exclusions apply only to the newsletter PDF, never other PDFs/CDN assets.
    outputFileTracingExcludes: {
      '/api/reports/monthly-newsletter/pdf': [
        './public/!(newsletter-placeholders)/**/*',
        './public/*.*',
        './public/newsletter-placeholders/reminder-*',
      ],
    },
    serverComponentsExternalPackages: ['sharp', '@react-pdf/renderer', 'pdf-parse', 'pdfjs-dist', 'puppeteer', '@sparticuz/chromium'],
  },
}

module.exports = nextConfig
