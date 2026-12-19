import {readFileSync, writeFileSync} from 'node:fs'
import {basename} from 'node:path'
import {build} from 'esbuild'
// Reuse Vite's production entry and stylesheet, independent of the deployment base.
const page = readFileSync('dist/index.html', 'utf8')
const asset = url => 'dist/assets/' + basename(url)
const entry = page.match(/<script [^>]*src="([^"]+\.js)"/)?.[1]
const styles = [...page.matchAll(/<link [^>]*href="([^"]+\.css)"/g)]
if (!entry || !styles.length) throw new Error('Missing Vite entry or stylesheet')
const {outputFiles} = await build({entryPoints: [asset(entry)], bundle: true, format: 'iife',
  write: false, minify: true, charset: 'utf8', legalComments: 'inline'})
// Keep WOFF2 only. Percent-encode repeated P in font data to avoid false text matches.
const css = styles.map(([,url]) => readFileSync(asset(url), 'utf8')).join('\n')
  .replace(/,url\([^)]+\) format\("(?:woff|truetype)"\)/g, '')
  .replace(/url\(["']?([^"')]+)["']?\)/g, (match,url) => {
    if (url.startsWith('data:')) return match
    if (!url.endsWith('.woff2')) throw new Error('Unexpected external CSS asset: ' + url)
    return 'url(data:font/woff2;base64,' + readFileSync(asset(url)).toString('base64').replace(/P(?=P)/g,'%50') + ')'
  })
writeFileSync('dist/PowerLab-v7.0-offline.html', `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${page.match(/<title>.*?<\/title>/)[0]}<style>${css}</style></head><body><div id="root"></div>
<script>${outputFiles[0].text}</script></body></html>`)
