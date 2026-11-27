// claude.ai アーティファクト用のページ断片を作る（<html>/<head>/<body> は公開時に付与される）
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'

execSync('npx vite build --mode artifact', { stdio: 'inherit' })
const dir = 'dist-artifact'
const css = readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n')
for (const f of readdirSync(dir)) if (f.endsWith('.css') || f === 'index.html' || f === 'favicon.svg') rmSync(`${dir}/${f}`)
// アーティファクトは生の ESC バイトを含むファイルを受け付けないので、文字列内の ESC をエスケープ表記に置き換える
for (const f of readdirSync(dir).filter((f) => /\.m?js$/.test(f))) {
  const src = readFileSync(`${dir}/${f}`, 'utf8')
  if (src.includes('\x1b')) writeFileSync(`${dir}/${f}`, src.replaceAll('\x1b', '\\x1b'))
}
const html = `<title>SlideFeedback</title>
<style>
${css}
</style>
<div id="root"></div>
<script type="module" src="app.js"></script>
`
writeFileSync(`${dir}/page.html`, html)
console.log('files:', readdirSync(dir).join(', '))
