// Makes the files the end-to-end test shows: two 2x screenshots of a small
// form (before and after a fix), two short videos with ffmpeg, a tone, a
// Markdown report with a Mermaid diagram, and an HTML page.

import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

export const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const form = (fixed: boolean) => `<!doctype html><html><body style="margin:0;background:#f4f4f5;font:15px -apple-system,sans-serif;display:grid;place-items:center;height:100vh">
<form style="background:#fff;padding:28px 32px;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08);width:340px">
<h2 style="margin:0 0 18px;font-size:20px">Create account</h2>
<label style="display:block;font-size:13px;color:#555">Email</label>
<input value="sam@" style="width:100%;box-sizing:border-box;margin:6px 0 ${fixed ? 4 : 16}px;padding:9px 10px;border:1px solid ${fixed ? '#d14d41' : '#ccc'};border-radius:7px;font:inherit">
${fixed ? '<div style="color:#b3261e;font-size:12.5px;margin-bottom:12px">Enter a full email address, like name@example.com</div>' : ''}
<button style="width:100%;padding:10px;border:0;border-radius:7px;background:${fixed ? '#205ea6' : '#9db3d0'};color:#fff;font:600 15px -apple-system">Sign up</button>
</form></body></html>`

export async function makeFixtures(dir: string): Promise<Record<string, string>> {
  mkdirSync(dir, { recursive: true })
  const browser = await chromium.launch({ executablePath: CHROME, headless: true })
  const page = await browser.newPage({ viewport: { width: 480, height: 360 }, deviceScaleFactor: 2 })
  for (const [name, fixed] of [['before', false], ['after', true]] as const) {
    await page.setContent(form(fixed))
    await page.screenshot({ path: join(dir, `${name}.png`) })
  }
  await browser.close()
  const ff = (args: string[]) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args])
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=60:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'after.mp4')])
  ff(['-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=60:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'before.mp4')])
  ff(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', join(dir, 'tone.mp3')])
  writeFileSync(join(dir, 'report.md'), [
    '# Sign-up fix',
    '',
    'The email field now says what is wrong **before** the person presses Sign up.',
    '',
    '```mermaid',
    'flowchart LR',
    '  type[Type email] --> check{Valid?}',
    '  check -- no --> hint[Inline hint]',
    '  check -- yes --> submit[Sign up]',
    '```',
    '',
    '| Case | Before | After |',
    '|---|---|---|',
    '| `sam@` | accepted | hint shown |',
    '',
  ].join('\n'))
  writeFileSync(join(dir, 'page.html'), form(true))
  return Object.fromEntries(['before.png', 'after.png', 'before.mp4', 'after.mp4', 'tone.mp3', 'report.md', 'page.html'].map(f => [f, join(dir, f)]))
}
