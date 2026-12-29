import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs'

// esbuild's input graph includes the guest's private React and lazy chunks.
const roots = new Set(['node_modules/@fontsource/nunito'])
for (const path of JSON.parse(readFileSync('dist/inputs.json', 'utf8'))) {
  const root = path.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]
  if (root) roots.add(root)
}
// These npm tarballs declare MIT but omit the license file. Attribution from
// excalidraw/excalidraw v0.18.1 LICENSE, radix-ui/primitives LICENSE and fastdom.
const mit = readFileSync('node_modules/react/LICENSE', 'utf8').split('Permission is hereby granted')[1]
const sections = []
for (const dir of [...roots].sort()) {
  const pkg = JSON.parse(readFileSync(dir + '/package.json', 'utf8'))
  const files = readdirSync(dir)
    .filter((name) => /^(licen[cs]e|notice|copying|ofl)/i.test(name) && statSync(`${dir}/${name}`).isFile())
    .sort()
  const contents = files.map((name) => readFileSync(`${dir}/${name}`, 'utf8'))
  if (!contents.length) {
    const credit = pkg.name.startsWith('@radix-ui/')
      ? '2022 WorkOS'
      : { '@excalidraw/excalidraw': '2020 Excalidraw', fastdom: 'Wilson Page' }[pkg.name]
    if (pkg.license !== 'MIT' || !credit || !mit) throw Error(`Missing notice: ${dir}`)
    contents.push(`MIT License\n\nCopyright (c) ${credit}\n\nPermission is hereby granted${mit}`)
  }
  sections.push(`${pkg.name} ${pkg.version}\n${contents.join('\n')}`)
}
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', sections.join('\n----------------\n'))
console.log('Notice entries:', sections.length)
