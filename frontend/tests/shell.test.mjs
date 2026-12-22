// Run against the two local servers. Uses an isolated, headless browser profile.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const base = 'http://127.0.0.1:5173'
const shots = '../docs/screenshots'
let browser, page
const errors = []
const unexpectedHosts = new Set()
const laptop = { width: 1366, height: 768 }

before(async () => {
  browser = await chromium.launch({ channel: process.env.HUB_BROWSER || 'chrome', headless: true })
  page = await browser.newPage({ viewport: laptop, reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    if (new URL(req.url()).origin !== base) unexpectedHosts.add(new URL(req.url()).origin)
  })
  await mkdir(shots, { recursive: true })
})

after(async () => { await browser?.close() })

async function checkPage(path, title) {
  await page.goto(base + path)
  await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor()
  await page.getByText('Fictional demo data').filter({visible:true}).first().waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, path)
}

async function capture(file) {
  await page.evaluate(() => document.fonts.ready)
  if (page.viewportSize().width === laptop.width) {
    for (const selector of ['.topbar', '.rail', '.rail nav', 'main h1']) {
      const box = await page.locator(selector).boundingBox()
      assert.ok(box && box.x >= 0 && box.y >= 0 &&
        box.x + box.width <= laptop.width && box.y + box.height <= laptop.height,
        file + ' clips ' + selector)
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.screenshot({ path: shots + '/' + file + '.png', animations: 'disabled' })
}

const switcher = () => page.getByRole('button', { name: /Switch demo persona/ })
const nav = () => page.locator('.rail nav')
const sharedLinks = ['Dashboard', 'Explore Ideas', 'Challenges', 'Submit Idea']
const sharedPages = {
  '/': 'Dashboard', '/ideas': 'Explore Ideas', '/ideas/1': 'Idea details',
  '/challenges': 'Challenges', '/challenges/1': 'Challenge details', '/submit': 'Submit Idea',
}

test('Vite proxy, database preview and employee at 1366 x 768', async () => {
  const health = await page.request.get(base + '/api/health')
  assert.equal(health.status(), 200)
  assert.equal((await health.json()).database, 'ready')
  await checkPage('/', 'Dashboard')
  assert.match(await switcher().innerText(), /Salma Hassan/)
  assert.deepEqual(await page.locator('.stat strong').allTextContents(), ['24','12','6','3'])
  assert.equal(await page.locator('tbody tr').count(), 5)
  assert.equal(await page.getByRole('link', { name: 'Innovation Management' }).count(), 0)
  assert.deepEqual(await nav().locator('a span').allTextContents(), sharedLinks)
  await capture('employee-dashboard-1366x768')
  const preview = await page.locator('.overview').boundingBox()
  assert.ok(preview.y + preview.height <= laptop.height)
  await page.getByRole('button', { name: 'Next challenge' }).click()
  await page.getByText('Find hidden water losses').waitFor()
  await nav().getByText('Explore Ideas').hover()
  await capture('employee-navigation-1366x768')
  await page.getByRole('button', { name: 'Previous challenge' }).click()
  await page.getByText('Catch packing errors before dispatch').waitFor()
  await page.locator('main').getByRole('link', {name:'Submit idea'}).click()
  await page.waitForURL(base + '/submit')
  await checkPage('/', 'Dashboard')
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await page.locator('.demo-flag').waitFor()
  await page.getByRole('link', { name: 'Explore Ideas', exact: true }).first().click()
  await page.waitForURL(base + '/ideas')
})

test('all employee routes, fallback and forbidden deep links', async () => {
  await page.mouse.move(0, 0)
  const shotsByPath = { '/ideas': 'explore-ideas', '/challenges': 'challenges', '/submit': 'submit-idea' }
  for (const [path, title] of Object.entries({
    ...sharedPages,
    '/manage':'Dashboard','/manage/9':'Dashboard','/unknown':'Dashboard',
  })) {
    await checkPage(path, title)
    assert.equal(page.url(), base + (title === 'Dashboard' ? '/' : path))
    if (shotsByPath[path]) await capture(shotsByPath[path] + '-1366x768')
  }
  for (const key of [undefined, 'employee', 'manager']) {
    const headers = key ? {'X-Demo-Persona': key} : {}
    const res = await page.request.get(base + '/api/management/preview', { headers })
    assert.equal(res.status(), key === 'manager' ? 200 : 403)
  }
})

test('switch personas, reload manager routes and remove access on switch back', async () => {
  await checkPage('/', 'Dashboard')
  await switcher().click()
  await page.mouse.move(0, 0)
  await capture('demo-persona-switcher-1366x768')
  await page.getByRole('button', {name:/Omar Nabil/}).click()
  await page.getByRole('link', {name:'Innovation Management'}).waitFor()
  assert.deepEqual(await nav().locator('a span').allTextContents(), [...sharedLinks, 'Innovation Management'])
  await nav().getByText('Innovation Management').hover()
  await capture('manager-navigation-1366x768')
  await page.locator('main').getByRole('link', {name:'Submit idea'}).click()
  await page.waitForURL(base + '/submit')
  for (const [path, title] of Object.entries(sharedPages)) {
    await checkPage(path, title)
    assert.equal(page.url(), base + path)
    assert.match(await switcher().innerText(), /Omar Nabil/)
  }
  await page.getByRole('link', {name:'Innovation Management'}).click()
  await page.getByText(/12 evaluations/).waitFor()
  await page.mouse.move(0, 0)
  await capture('manager-workspace-1366x768')
  await checkPage('/manage', 'Innovation Management')
  await checkPage('/manage/9', 'Proposal review')
  await checkPage('/manage', 'Innovation Management')
  await switcher().click()
  await page.getByRole('button', {name:/Salma Hassan/}).click()
  await page.getByRole('heading', {name:'Dashboard'}).waitFor()
  assert.equal(await page.getByText(/12 evaluations/).count(), 0)
  assert.deepEqual(await nav().locator('a span').allTextContents(), sharedLinks)
  await checkPage('/manage/9', 'Dashboard')
})

test('responsive navigation, keyboard and offline recovery', async () => {
  for (const width of [1440, 1280, 1100, 1024, 768, 390, 320]) {
    await page.setViewportSize({width, height: 844})
    await checkPage('/', 'Dashboard')
    if (width === 390) await capture('mobile-390')
  }
  const open = page.getByRole('button',{name:'Open navigation'})
  await open.click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  await open.click()
  await dialog.getByRole('link', {name:'Challenges'}).click()
  await page.waitForURL(base + '/challenges')
  await page.setViewportSize(laptop)
  await page.route('**/api/health', route => route.fulfill({status:503,body:'{}'}), {times:1})
  await page.goto(base)
  await page.getByRole('button', { name:'Try again' }).click()
  await page.getByRole('heading', { name:'Dashboard' }).waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual([...unexpectedHosts], [])
})
