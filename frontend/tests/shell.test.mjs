// Use a production build, disposable API and isolated headless browser profile.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'

import { isolatedPreview } from './isolated.mjs'

let base, sandbox
const shots = 'test-results/regression'
let browser, page
const errors = []
const unexpectedHosts = new Set()
const laptop = { width: 1366, height: 768 }

before(async () => {
  sandbox = await isolatedPreview()
  base = sandbox.base
  browser = await chromium.launch({ channel: process.env.HUB_BROWSER || 'chrome', headless: true })
  page = await browser.newPage({ viewport: laptop, reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    if (new URL(req.url()).origin !== base) unexpectedHosts.add(new URL(req.url()).origin)
  })
  await mkdir(shots, { recursive: true })
})

after(async () => { await browser?.close(); await sandbox?.close() })

async function checkPage(path, title) {
  await page.goto(base + path)
  await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor()
  if (path.startsWith('/ideas?') || path === '/ideas') await page.locator('.results-heading').waitFor()
  if (path.startsWith('/challenges')) await page.locator('.challenge-card, .linked-heading').first().waitFor()
  if (path.startsWith('/challenges/')) await page.locator('.idea-card').first().waitFor()
  if (path.startsWith('/submit')) await page.locator('.proposal-fields').waitFor()
  await page.evaluate(() => document.fonts.ready)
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
  '/': 'Dashboard', '/ideas': 'Explore Ideas', '/ideas/1': 'Flag repeating meter clock drift',
  '/challenges': 'Challenges', '/challenges/1': 'Catch packing errors before dispatch', '/submit': 'Submit Idea',
}

test('Vite proxy, database preview and employee at 1366 x 768', async () => {
  const health = await page.request.get(base + '/api/health')
  assert.equal(health.status(), 200)
  assert.equal((await health.json()).database, 'ready')
  await checkPage('/', 'Dashboard')
  assert.match(await switcher().innerText(), /Salma Hassan/)
  assert.deepEqual(await page.locator('.stat strong').allTextContents(), ['24','12','6','3'])
  assert.equal(await page.locator('tbody tr').count(), 5)
  assert.equal(await page.getByRole('link', { name: 'Manage Innovation' }).count(), 0)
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
  await page.locator('main').getByRole('link', {name:'Submit Idea'}).click()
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
  await page.getByRole('link', {name:'Manage Innovation'}).waitFor()
  assert.deepEqual(await nav().locator('a span').allTextContents(), [...sharedLinks, 'Manage Innovation'])
  await nav().getByText('Manage Innovation').hover()
  await capture('manager-navigation-1366x768')
  await page.locator('main').getByRole('link', {name:'Submit Idea'}).click()
  await page.waitForURL(base + '/submit')
  for (const [path, title] of Object.entries(sharedPages)) {
    await checkPage(path, title)
    assert.equal(page.url(), base + path)
    assert.match(await switcher().innerText(), /Omar Nabil/)
  }
  await page.getByRole('link', {name:'Manage Innovation'}).click()
  await page.getByText(/12 evaluations/).waitFor()
  await page.mouse.move(0, 0)
  await capture('manager-workspace-1366x768')
  await checkPage('/manage', 'Innovation Management')
  await checkPage('/manage/9', 'Match meter serials to cartons at first packing')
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

const byLabel = label => page.getByLabel(label, {exact:true})
const button = name => page.getByRole('button', {name, exact:true})
const link = name => page.locator('main').getByRole('link', {name, exact:true})
const heading = name => page.getByRole('heading', {name,exact:true}).waitFor()
const resetEmployee = async () => {
  await page.goto(base)
  await switcher().waitFor()
  if ((await switcher().innerText()).includes('Omar')) {
    await switcher().click()
    await page.getByRole('button', {name:/Salma Hassan/}).click()
    await page.locator('.identity').getByText('Salma Hassan').waitFor()
  }
  await heading('Dashboard')
}
async function full(file) {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({path:shots + '/' + file + '.png',fullPage:true,animations:'disabled'})
}
const packing = 'Catch packing errors before dispatch'
const pilot = 'Match meter serials to cartons at first packing'
const submitted = 'Recheck replacement carton labels after meter rework'

test('keyword and combined filters, sorting, pagination, detail and return', async () => {
  await resetEmployee()
  await link('Flag repeating meter clock drift').click()
  await heading('Flag repeating meter clock drift')
  await link('Explore Ideas').click()
  await heading('24 ideas')
  await page.locator('.results-heading').getByLabel('Next page').click()
  await page.locator('.results-heading').getByText('Page 2 of 3').waitFor()
  await byLabel('Sort by').selectOption('most_upvoted')
  await page.locator('.idea-card').first().getByText('Locate clusters of last-gasp events').waitFor()
  await byLabel('Search ideas').fill('tamper seal')
  await byLabel('Category').selectOption('3')
  await byLabel('Department').selectOption('1')
  await byLabel('Status').selectOption('Under Review')
  await byLabel('Challenge').selectOption('1')
  await button('My Ideas').click()
  await heading('1 idea')
  const filtered = page.url()
  await capture('combined-filters-1366x768')
  await link('Flag missing seals before dispatch').click()
  await heading('Flag missing seals before dispatch')
  assert.equal(await button('Upvote idea').count(),0)
  await link('Explore Ideas').click()
  await heading('1 idea')
  assert.equal(page.url(),filtered)
  await button('Clear all filters').click()
  await heading('24 ideas')
  await byLabel('Search ideas').fill('noideasfoundhere')
  await heading('No ideas found')
  await page.locator('.filters').getByLabel('Clear all filters').click()
  await heading('24 ideas')
})

test('open, closed and read-only records, public timeline and responsive pages', async () => {
  await resetEmployee()
  await link(packing).click()
  await heading(packing)
  await page.locator('.idea-card').first().waitFor()
  await page.mouse.move(0,0)
  await capture('challenge-detail-1366x768')
  await link(pilot).click()
  await heading(pilot)
  assert.equal(await page.locator('.history li').count(),4)
  assert.equal(await page.locator('.comment').count(),3)
  await capture('idea-detail-1366x768')
  await full('idea-detail-full')
  await link('Back to challenge').click()
  await heading(packing)
  await checkPage('/challenges/3','Complete field work with poor connectivity')
  assert.equal(await link('Submit Idea').count(),0)
  await page.getByText('Submissions closed').waitFor()
  await capture('closed-challenge-1366x768')
  for (const [id,title] of [[4,'Offline optical-read checklist'],[8,'Grid alert wallboard']]) {
    await checkPage('/ideas/'+id,title)
    await page.getByText('This idea is read-only.').waitFor()
    assert.equal(await byLabel('Comment').count(),0)
    assert.equal(await page.locator('.vote-action').count(),0)
  }
  for (const width of [1024,768,390,320]) {
    await page.setViewportSize({width,height:844})
    for (const [path,title,shot] of [
      ['/ideas','Explore Ideas','explore'],['/challenges','Challenges','challenges'],
      ['/challenges/1',packing,'challenge-detail'],['/ideas/9',pilot,'idea-detail'],
      ['/submit?challenge_id=1','Submit Idea','submit'],
    ]) {
      await checkPage(path,title)
      if (width===390) await full(shot+'-mobile')
    }
  }
  await page.setViewportSize(laptop)
})

async function writeIdea(title) {
  await byLabel('Idea title').fill(title)
  await byLabel('Problem or opportunity').fill('A replacement label can be attached to the wrong carton after the initial packing check.')
  await byLabel('Proposed solution').fill('Rescan the device serial and replacement label at the rework exit. Route mismatches to the quality lead.')
  await byLabel('Expected benefits').fill('Catch mismatches before dispatch and retain a traceable record for Quality.')
}

test('challenge draft, validation, discard protection, lost response replay and dashboard refresh', async () => {
  await page.setViewportSize(laptop)
  await resetEmployee()
  await link(packing).click()
  await link('Submit Idea').click()
  await heading('Submit Idea')
  assert.equal(await byLabel('Challenge').inputValue(),'1')
  assert.equal(await byLabel('Category').inputValue(),'3')
  assert.equal(await byLabel('Department').inputValue(),'1')
  await button('Submit Idea').click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('.field-error').count(),4)
  await writeIdea(submitted)
  let prompted = 0
  page.once('dialog', async dialog => {prompted++; await dialog.dismiss()})
  await nav().getByText('Dashboard').click()
  assert.equal(prompted,1)
  assert.equal(await byLabel('Idea title').inputValue(),submitted)
  page.once('dialog', async dialog => {prompted++; await dialog.dismiss()})
  await switcher().click()
  await page.getByRole('button',{name:/Omar Nabil/}).click()
  assert.equal(prompted,2)
  await page.mouse.move(0,0)
  await page.locator('h1').click()
  await capture('submission-filled-1366x768')
  let token
  await page.route('**/api/ideas', async route => {
    token=route.request().postDataJSON().submission_token
    const first=await route.fetch()
    assert.equal(first.status(),201)
    await route.abort()
  }, {times:1})
  await button('Submit Idea').click()
  await page.getByRole('alert').waitFor()
  assert.equal(await byLabel('Idea title').inputValue(),submitted)
  const replay=page.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/api/ideas'))
  await button('Submit Idea').click()
  const response=await replay
  assert.equal(response.status(),200)
  assert.equal(response.request().postDataJSON().submission_token, token)
  await heading(submitted)
  assert.equal(await page.locator('.history li').count(),1)
  assert.equal(await page.locator('.metadata').getByText('Salma Hassan').count(),1)
  assert.equal(await page.locator('.vote-action').count(),0)
  await capture('submission-saved-1366x768')
  await nav().getByText('Dashboard').click()
  await page.locator('.stat strong').getByText('25',{exact:true}).waitFor()
  await page.locator('.spotlight').getByText('4 ideas').waitFor()
  await page.mouse.move(0,0)
  await capture('dashboard-after-submission-1366x768')
  await link('My Ideas').click()
  await heading('3 ideas')
  await link(submitted).click()
  await heading(submitted)
  await link(packing).click()
  await page.getByText('Associated ideas (4)').waitFor()
})

test('manager upvotes and comments, manager submits, employee participates, counts persist', async () => {
  await page.setViewportSize(laptop)
  await resetEmployee()
  await switcher().click()
  await page.getByRole('button',{name:/Omar Nabil/}).click()
  await link(submitted).click()
  await button('Upvote idea').click()
  await button('Remove upvote').waitFor()
  await capture('upvoted-1366x768')
  await button('Remove upvote').click()
  await button('Upvote idea').click()
  const message='Could the quality lead also check reprint authorization before releasing the carton?'
  await byLabel('Comment').fill(message)
  await button('Post comment').click()
  await page.getByText(message).waitFor()
  await page.waitForFunction(() => document.querySelector('.comment')?.getBoundingClientRect().bottom <= innerHeight)
  await page.mouse.move(0,0)
  await page.screenshot({path:shots + '/comment-posted-1366x768.png',animations:'disabled'})
  await page.evaluate(() => window.scrollTo(0,0))
  await full('comment-posted-full')
  await page.reload()
  await page.getByText(message).waitFor()
  await button('Remove upvote').waitFor()
  await link('Explore Ideas').click()
  const card=page.locator('.idea-card').filter({hasText:submitted})
  await card.getByLabel('1 vote').waitFor()
  await card.getByLabel('1 comment').waitFor()
  await nav().getByText('Submit Idea').click()
  await heading('Submit Idea')
  assert.equal(await byLabel('Department').inputValue(),'3')
  const title='Capture the quality lead decision at the rework station'
  await writeIdea(title)
  await byLabel('Challenge').selectOption('1')
  await button('Submit Idea').click()
  await heading(title)
  await page.locator('.metadata').getByText('Omar Nabil').waitFor()
  assert.equal(await page.locator('.vote-action').count(),0)
  await nav().getByText('Dashboard').click()
  await page.locator('.stat strong').getByText('26',{exact:true}).waitFor()
  await page.locator('.stat strong').getByText('13',{exact:true}).waitFor()
  await page.locator('.spotlight').getByText('5 ideas').waitFor()
  await link('My Ideas').click()
  await heading('1 idea')
  await switcher().click()
  await page.getByRole('button',{name:/Salma Hassan/}).click()
  await link(title).click()
  await button('Upvote idea').click()
  await button('Remove upvote').click()
  await button('Upvote idea').waitFor()
  await byLabel('Comment').fill('   ')
  await button('Post comment').click()
  await page.getByRole('alert').waitFor()
  await byLabel('Comment').fill('Test <b>plain text</b> only.')
  await button('Post comment').click()
  await page.getByText('Test <b>plain text</b> only.').waitFor()
  assert.equal(await page.locator('.comment b').count(),0)
  assert.deepEqual(errors, [])
  assert.deepEqual([...unexpectedHosts], [])
})

test('closed challenge deep link, explicit category, server errors and safe dismissal', async () => {
  await resetEmployee()
  await checkPage('/submit?challenge_id=3','Submit Idea')
  await writeIdea('Test an unavailable challenge')
  await byLabel('Category').selectOption('3')
  await button('Submit Idea').click()
  await page.getByText('Select an open challenge or remove the link.').waitFor()
  await button('Remove unavailable challenge').click()
  assert.equal(await byLabel('Category').inputValue(),'3')
  await byLabel('Challenge').selectOption('2')
  assert.equal(await byLabel('Category').inputValue(),'3')
  // Simulate a challenge closing after the form loads by sending the closed ID to the test API.
  await page.route('**/api/ideas', route => route.continue({
    postData: JSON.stringify({...route.request().postDataJSON(), challenge_id:3}),
  }), {times:1})
  const rejected = page.waitForResponse(r => r.status() === 409)
  await button('Submit Idea').click()
  await rejected
  await page.locator('#challenge_id-error').waitFor()
  assert.equal(await byLabel('Idea title').inputValue(),'Test an unavailable challenge')
  await byLabel('Challenge').selectOption('')
  page.once('dialog', dialog => dialog.accept())
  await button('Cancel').click()
  await heading('Explore Ideas')
  await page.locator('.results-heading').waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual([...unexpectedHosts], [])
})

test('Other is selectable, saved and searchable by either persona', async () => {
  await page.setViewportSize(laptop)
  await resetEmployee()
  await link('Submit Idea').click()
  const title = 'Set up a cross-department mentoring circle'
  await byLabel('Idea title').fill(title)
  await byLabel('Problem or opportunity').fill('New colleagues struggle to find mentors outside their own department.')
  await byLabel('Proposed solution').fill('Invite volunteer mentors from different teams to host a monthly group session.')
  await byLabel('Expected benefits').fill('Help new colleagues build connections across departments.')
  await byLabel('Category').selectOption({label:'Other'})
  await button('Submit Idea').click()
  await heading(title)
  assert.equal(await page.locator('.proposal-body .category').innerText(),'Other')
  await switcher().click()
  await page.getByRole('button',{name:/Omar Nabil/}).click()
  await heading('Dashboard')
  await nav().getByText('Explore Ideas').click()
  await byLabel('Category').selectOption({label:'Other'})
  await heading('1 idea')
  await page.reload()
  await heading('1 idea')
  await link(title).waitFor()
  assert.equal(await page.locator('.idea-card .category').innerText(),'Other')
  await page.mouse.move(0,0)
  await capture('other-category-1366x768')
  assert.deepEqual(errors, [])
  assert.deepEqual([...unexpectedHosts], [])
})
