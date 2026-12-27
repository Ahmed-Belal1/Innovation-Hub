import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { isolatedPreview } from './isolated.mjs'

const resolution = {width: 1366, height: 768}
const shots = '../docs/screenshots/phase-6'
const title = 'Recheck replacement carton labels after meter rework'
const packing = 'Match meter serials to cartons at first packing'
const proposal = {
  'Idea title': title,
  'Problem or opportunity': 'A reworked meter may receive a new carton label after the original serial check. The replacement can be attached to the wrong carton.',
  'Proposed solution': 'At the rework exit, rescan the meter serial and the replacement label. Route mismatches to the quality lead before release.',
  'Expected benefits': 'Catch label mismatches before dispatch and give Quality a traceable exception record.',
}

async function journey({live}, run) {
  const demo = await isolatedPreview({ live, groq: live })
  let browser
  try {
    browser = await chromium.launch({channel: process.env.HUB_BROWSER || 'chrome', headless: true})
    const page = await browser.newPage({viewport: resolution, reducedMotion: 'reduce'})
    page.setDefaultTimeout(20_000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      if (new URL(request.url()).origin !== demo.base) errors.push('Request outside the local preview')
    })
    await run(page, demo.base)
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    await demo.close()
  }
}

const button = (page, name) => page.getByRole('button', {name, exact:true})
const label = (page, name) => page.getByLabel(name, {exact:true})
const heading = (page, name) => page.getByRole('heading', {name, exact:true}).first()

async function measure(page, endpoint, click) {
  const start = performance.now()
  const response = page.waitForResponse(res => new URL(res.url()).pathname.endsWith(endpoint) && res.request().method() === 'POST')
  await click()
  const result = await response
  const elapsed = Math.round(performance.now() - start)
  const body = await result.json()
  assert.equal(result.status(), 200, JSON.stringify(body))
  console.log(JSON.stringify({ endpoint, milliseconds: elapsed,
    body: endpoint.endsWith('/similar') ? body.items.map(idea => ({id:idea.id, title:idea.title})) : body }))
  return body
}

async function picture(page, name, selector) {
  await page.evaluate(() => document.fonts.ready)
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  assert.ok(width <= resolution.width)
  await page.mouse.move(0,0)
  if (selector) await page.locator(selector).evaluate(element => element.scrollIntoView({block:'start'}))
  else await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({path: shots + '/' + name + '-1366x768.png', animations:'disabled'})
}

async function fill(page, base) {
  await page.goto(base + '/submit?challenge_id=1')
  await label(page, 'Category').selectOption({label: 'Other'})
  for (const [name, content] of Object.entries(proposal)) await label(page,name).fill(content)
}

async function switchToManager(page) {
  await page.getByRole('button', {name:/Switch demo persona/}).click()
  await page.getByRole('button', {name:/^Omar Nabil/}).click()
  await heading(page,'Dashboard').waitFor()
}

async function shortlist(page) {
  await button(page,'Start Review').click()
  await label(page,'Evaluation rationale').waitFor()
  for (const [i, score] of [4,4,5,3].entries()) {
    await page.locator('.rating').nth(i).getByRole('radio', {name:String(score)}).check()
  }
  await label(page,'Priority').selectOption('High')
  await label(page,'Evaluation rationale').fill('The pilot covers initial packing. Verify the exception path after rework.')
  await button(page,'Save evaluation').click()
  await page.getByText('Evaluation saved. Stage unchanged.', {exact:true}).waitFor()
  await button(page,'Shortlist').click()
  await label(page,'Shortlist reason').fill('Test a deliberately mismatched label and confirm who can release the carton.')
  await button(page,'Confirm shortlist').click()
  await button(page,'Launch Pilot').waitFor()
  assert.equal(await page.locator('.proposal-body .status').innerText(), 'Shortlisted')
}

test('live category, Ollama matches, saved analysis, human shortlist and linked portfolio insights', async () => {
  await mkdir(shots, {recursive:true})
  await journey({live:true}, async (page, base) => {
    for (let i = 0; i < 110; i++) {
      const related = await (await fetch(base + '/api/ideas/9/related')).json()
      if (related.state === 'ready' && related.coverage.indexed === 21) break
      if (i === 109) assert.fail('Ollama index did not finish on the isolated database')
      await wait(1000)
    }
    await fill(page,base)
    const suggestion = await measure(page, '/ai/category', () => button(page,'Suggest Category').click())
    assert.equal(suggestion.category_id, 3)
    const apply = button(page, 'Use suggested category')
    await apply.waitFor()
    assert.equal(await label(page, 'Category').inputValue(), '8')
    await picture(page, 'category-suggestion')
    await apply.click()
    assert.equal(await label(page, 'Category').inputValue(), '3')
    const related = await measure(page, '/ideas/similar', () => button(page,'Check for Similar Ideas').click())
    assert.equal(related.items[0].title, packing)
    await page.locator('.draft-matches').getByRole('link', {name: packing}).waitFor()
    await button(page,'Close similar ideas').click()
    await button(page,'Submit Idea').click()
    await heading(page,title).waitFor()
    const id = page.url().split('/').at(-1)
    await switchToManager(page)
    await page.goto(base + '/manage/' + id)
    await heading(page,title).waitFor()
    const analysis = await measure(page, '/analysis', () => button(page, 'Generate AI Analysis').click())
    assert.ok(analysis.result.result.author_benefits.length)
    await button(page,'Regenerate Analysis').waitFor()
    await picture(page, 'idea-analysis', '#idea-ai')
    await page.reload()
    await button(page,'Regenerate Analysis').waitFor()
    await shortlist(page)
    await page.goto(base + '/manage')
    const portfolio = await measure(page, '/portfolio-insights', () => button(page, 'Generate Insights').click())
    assert.equal(portfolio.result.analyzed, 23)
    assert.ok(portfolio.result.result.insights.length)
    await button(page,'Refresh Insights').waitFor()
    await picture(page, 'portfolio-insights')
    const evidence = page.locator('.ai-evidence a').first()
    const evidenceTitle = await evidence.textContent()
    await evidence.click()
    await heading(page,evidenceTitle.trim()).waitFor()
    assert.match(page.url(), /\/ideas\/\d+$/)
    const employee = {headers:{'X-Demo-Persona':'employee'}}
    for (const path of ['/management/ideas/' + id + '/analysis', '/management/portfolio-insights']) {
      assert.equal((await fetch(base + '/api' + path, employee)).status,403)
    }
  })
})

test('Groq unavailable leaves category selection, submission and human management available', async () => {
  await journey({live:false}, async (page, base) => {
    await fill(page, base)
    await button(page,'Suggest Category').click()
    await page.getByText(/Groq is unavailable/).waitFor()
    assert.equal(await label(page,'Category').inputValue(), '8')
    await button(page,'Submit Idea').click()
    await heading(page,title).waitFor()
    const id = page.url().split('/').at(-1)
    await switchToManager(page)
    await page.goto(base+'/manage/'+id)
    await button(page,'Generate AI Analysis').click()
    await page.getByText(/Groq is unavailable/).waitFor()
    await shortlist(page)
    await page.goto(base+'/manage')
    await button(page,'Generate Insights').click()
    await page.getByText(/Groq is unavailable/).waitFor()
    await heading(page,'Innovation pipeline').waitFor()
  })
})
