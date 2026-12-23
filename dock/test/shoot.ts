// Screenshots of the pane at deviceScaleFactor 2 in Playwright's WebKit, the
// engine cmux's own browser runs on. (Headless Chrome sizes a sandboxed
// iframe at half or double its CSS size under DSF 2, which misdraws
// show_html cards.) Used by the end-to-end test and by hand:
//   node test/shoot.ts <url> <out.png> [width] [height] [click-selector]

import { webkit, type Page } from 'playwright-core'

export async function shoot(url: string, out: string, opts: { width?: number; height?: number; before?: (p: Page) => Promise<void> } = {}): Promise<Page> {
  const browser = await webkit.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: opts.width ?? 520, height: opts.height ?? 1000 }, deviceScaleFactor: 2, colorScheme: 'dark' })
  await page.goto(url)
  await page.waitForSelector('main > *')
  await page.waitForLoadState('networkidle')
  await opts.before?.(page)
  await page.waitForTimeout(400)
  await page.screenshot({ path: out, fullPage: true })
  page.once('close', () => void browser.close())
  return page
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [url, out, w, hgt, click] = process.argv.slice(2)
  const page = await shoot(url!, out!, {
    width: Number(w ?? 520),
    height: Number(hgt ?? 1000),
    before: async p => { if (click) await p.click(click) },
  })
  await page.close()
}
