import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

mkdirSync('dist/desktop', { recursive: true })
const base = 'node_modules/@excalidraw/excalidraw/dist/prod/'
const font =
  'data:font/woff2;base64,' +
  readFileSync('node_modules/@fontsource/nunito/files/nunito-latin-400-normal.woff2').toString('base64')
const compile = (entry) => build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  write: false,
  metafile: true,
  format: 'iife',
  jsx: 'automatic',
  target: 'es2022',
  conditions: ['production'],
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': '""' },
  legalComments: 'eof',
  charset: 'ascii',
  plugins: [
    {
      name: 'offline-fonts',
      setup(b) {
        // No Mermaid import, locale picker or font-subsetting export in this viewer.
        b.onResolve(
          { filter: /^(?:@excalidraw\/mermaid-to-excalidraw|\.\/subset-.*\.js|\.\/locales\/.*\.js)$/ },
          (args) =>
            args.kind === 'dynamic-import' ? { path: 'disabled', namespace: 'editor-only' } : undefined,
        )
        b.onLoad({ filter: /.*/, namespace: 'editor-only' }, () => ({
          contents: `throw Error('Optional module unavailable')`,
        }))
        // Excalidraw's font registry accepts data URLs and local: (no CDN fallback).
        b.onLoad({ filter: /excalidraw\/dist\/prod\/chunk-.*\.js$/ }, ({ path }) => ({
          contents: readFileSync(path, 'utf8').replace(/"\.\/fonts\/([\w-]+)\/[^"\n]+\.woff2"/g, (_, name) =>
            JSON.stringify(name === 'Nunito' ? font : 'local:'),
          ),
        }))
      },
    },
  ],
})
const runtime = await compile('src/guest.tsx')
const preview = await compile('src/preview.ts')
const css = readFileSync(base + 'index.css', 'utf8').replace(
  /url\("\.\/fonts\/Assistant\/.*?"\)/g,
  `url(${font})`,
)
const page = (bundle) => {
  const js = bundle.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"><style>${css}
html,body,#root{width:100%;height:100%;margin:0;overflow:hidden}
#root[inert] .layer-ui__wrapper,#root[inert] .App-menu,#root[inert] .App-bottom-bar,
#root .default-sidebar-trigger,#root .library-button,#root .main-menu-trigger,#root .help-icon{display:none!important}
</style><div id="root" inert></div><script>${js}</script>`
}
mkdirSync('dist/preview', { recursive: true })
writeFileSync('dist/preview/render.html', page(preview))
const src = 'data:text/html;base64,' + Buffer.from(page(runtime)).toString('base64')
const host = await build({
  entryPoints: ['src/plugin.tsx'],
  bundle: true,
  minify: true,
  jsx: 'automatic',
  format: 'esm',
  target: 'es2022',
  external: ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'],
  define: { GUEST: JSON.stringify(src) },
  write: false,
  metafile: true,
})
const payload = host.outputFiles[0].contents
if (payload.length > 16 * 1024 * 1024) throw Error('Hermes entry limit exceeded')
writeFileSync('dist/desktop/plugin.js', payload)
writeFileSync('dist/inputs.json', JSON.stringify(Object.keys({ ...runtime.metafile.inputs, ...preview.metafile.inputs }).sort()))
console.log('plugin.js bytes:', payload.length)
await import('./notices.mjs')