import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { isolatedPreview } from './isolated.mjs'

const laptop = { width: 1366, height: 768 }
const mobile = { width: 390, height: 844 }
const shots = '../docs/screenshots/phase-5'
const packing = 'Match meter serials to cartons at first packing'
const text = {
  title: 'Recheck replacement carton labels after meter rework',
  problem: 'A reworked meter may receive a new carton label after the original serial check. The replacement can be attached to the wrong carton.',
  solution: 'At the rework exit, rescan the meter serial and the replacement label. Route mismatches to the quality lead before release.',
  benefits: 'Catch label mismatches before dispatch and give Quality a traceable exception record.',
}
let demo, browser, page
const failures = []
const button = name => page.getByRole('button', { name, exact: true })
const field = name => page.getByLabel(name, { exact:true })
const view = selector => page.locator(selector)

async function layout(name) {
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (name) {
    await page.mouse.move(0, 0)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: shots + '/' + name + '-1366x768.png', animations:'disabled' })
  }
}

before(async () => {
  demo = await isolatedPreview({live:true})
  browser = await chromium.launch({channel:process.env.HUB_BROWSER || 'chrome', headless:true})
  page = await browser.newPage({viewport:laptop, reducedMotion:'reduce'})
  page.setDefaultTimeout(12000)
  page.on('pageerror', err => failures.push(err.message))
  page.on('request', req => {
    if (new URL(req.url()).hostname !== '127.0.0.1') failures.push('External request')
  })
  await mkdir(shots, {recursive:true})
  for (let i=0; i<120; i++) {
    const result = await (await fetch(demo.base + '/api/ideas/9/related')).json()
    if (result.state === 'ready' && result.coverage.indexed === 21) return
    await pause(1000)
  }
  assert.fail('Local model did not finish indexing the disposable seed')
})
after(async () => { await browser?.close(); await demo?.close() })

test('semantic search runs on submit, honors filters and handles unrelated queries', async () => {
  let queries = 0
  page.on('request', r => { if (r.url().includes('mode=semantic')) queries++ })
  await page.goto(demo.base + '/ideas')
  await button('Semantic Search').click()
  await field('Search ideas').pressSequentially(text.title)
  assert.equal(queries, 0)
  await button('Search').click()
  await page.getByText('Ranked by relevance').waitFor()
  assert.equal(await view('.idea-card h2').first().innerText(), packing)
  await layout('semantic-search')
  await page.setViewportSize(mobile)
  await layout()
  await page.setViewportSize(laptop)
  for (const [label, value] of [['Category','3'],['Department','2'],['Status','Pilot'],['Challenge','1']]) {
    await field(label).selectOption(value)
    await page.getByText('Ranked by relevance').waitFor()
  }
  assert.deepEqual(await view('.idea-card h2').allTextContents(), [packing])
  await button('Clear all filters').click()
  await button('Semantic Search').click()
  await field('Search ideas').fill('Which planets have rings?')
  await field('Search ideas').press('Enter')
  await page.getByText('No ideas found').waitFor()
  await page.getByText('Ranked by relevance').waitFor()
})

test('optional check, no keystroke calls, inspect in new tab, edit, submit and see related ideas', async () => {
  let checks = 0
  page.on('request', r => { if (r.url().endsWith('/api/ideas/similar')) checks++ })
  await page.goto(demo.base + '/submit?challenge_id=1')
  const check = button('Check for Similar Ideas')
  assert.ok(await check.isDisabled())
  await field('Department').selectOption({label:'Quality'})
  for (const [key,value] of Object.entries(text)) await view('#' + key).fill(value)
  assert.equal(checks, 0)
  await layout('check-draft')
  await check.click()
  const matches = view('.draft-matches li a')
  await matches.nth(2).waitFor()
  assert.equal(await matches.first().textContent(), packing)
  await layout('similar-ideas')
  await page.setViewportSize(mobile)
  await layout()
  await page.setViewportSize(laptop)
  const [popup] = await Promise.all([page.waitForEvent('popup'), matches.first().click()])
  await popup.getByRole('heading', {name:packing}).waitFor()
  await popup.close()
  assert.equal(await view('#solution').inputValue(), text.solution)
  await view('#benefits').fill(text.benefits + ' More detail.')
  assert.equal(await matches.count(), 0)
  await view('#benefits').fill(text.benefits)
  assert.equal(checks, 1)
  await check.click()
  await matches.nth(2).waitFor()
  await button('Submit Idea').click()
  await page.getByRole('heading', {name:text.title}).waitFor()
  await view('.recommendations li').nth(2).waitFor()
  assert.equal(await view('.recommendations a').first().textContent(), packing)
  assert.ok(!(await view('.recommendations a').allTextContents()).includes(text.title))
  await layout('related-ideas')
  await page.setViewportSize(mobile)
  await layout()
  await page.setViewportSize(laptop)
  await page.reload()
  await view('.recommendations a').first().waitFor()
  await page.getByRole('button', {name:/Switch demo persona/}).click()
  await page.getByRole('button', {name:/^Omar Nabil/}).click()
  await page.getByRole('heading', {name:'Dashboard'}).waitFor()
  await page.goto(demo.base + '/ideas/9')
  await view('.recommendations a').first().waitFor()
  assert.ok((await view('.recommendations a').allTextContents()).includes(text.title))
  assert.deepEqual(failures, [])
})

test('a late similarity response cannot restore matches after a manager edits the draft', async () => {
  await page.goto(demo.base + '/submit')
  await page.getByRole('button', {name:/Switch demo persona, Omar/}).waitFor()
  await view('#title').fill(text.title)
  let release, received, finished
  const hold = new Promise(resolve => { release = resolve })
  const captured = new Promise(resolve => { received = resolve })
  const done = new Promise(resolve => { finished = resolve })
  await page.route('**/api/ideas/similar', async route => {
    const response = await route.fetch()
    received(response)
    await hold
    try { await route.fulfill({response}) } finally { finished() }
  }, { times:1 })
  await button('Check for Similar Ideas').click()
  const response = await captured
  await view('#title').fill('A different proposal')
  release()
  await done
  assert.equal((await response.json()).items.length, 3)
  assert.ok(await button('Check for Similar Ideas').isEnabled())
  assert.equal(await view('.draft-matches').count(), 0)
  await view('#title').fill('')
})

test('unindexed preview labels keyword fallback and permits submissions without suggestions', async () => {
  const offline = await isolatedPreview()
  try {
    await page.goto(offline.base + '/ideas?mode=semantic&q=cartons')
    await view('.search-fallback').waitFor()
    assert.match(await view('.search-fallback').innerText(), /Showing keyword results/)
    await layout('keyword-fallback')
    await page.goto(offline.base + '/submit?challenge_id=1')
    for (const [key,value] of Object.entries(text)) await view('#' + key).fill(value)
    await button('Check for Similar Ideas').click()
    await page.getByText(/Similarity check unavailable/).waitFor()
    await button('Submit Idea').click()
    await page.getByRole('heading', {name:text.title}).waitFor()
    assert.deepEqual(failures, [])
  } finally {
    await offline.close()
  }
})
