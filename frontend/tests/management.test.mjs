import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { isolatedPreview } from './isolated.mjs'

const laptop = {width:1366,height:768}
const shots='../docs/screenshots/phase-4'
const title='Recheck replacement carton labels after meter rework'
const rationale='The current pilot covers initial packing. The rework handoff needs its own exception test.'
const decision='Ask Quality to confirm reprint authorization and test a mismatched replacement label before any pilot commitment.'
const errors=[]
let demo, browser, page, base
before(async ()=>{
  demo=await isolatedPreview()
  base=demo.base
  browser=await chromium.launch({channel:process.env.HUB_BROWSER || 'chrome',headless:true})
  page=await browser.newPage({viewport:laptop,reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{ if(new URL(r.url()).origin!==base) errors.push('Off-site request') })
  await mkdir(shots,{recursive:true})
  await mkdir('test-results',{recursive:true})
})
after(async ()=>{await browser?.close(); await demo?.close()})

const role=(type,name)=>page.getByRole(type,{name,exact:true})
const button=name=>role('button',name)
const label=name=>page.getByLabel(name,{exact:true})
const link=name=>role('link',name)
const view=selector=>page.locator(selector)
const show=text=>page.getByText(text,{exact:true}).first().waitFor()
const heading=name=>role('heading',name).first().waitFor()
const manage=async()=>{await link('Manage Innovation').click(); await view('.analytics .bar-plot svg').first().waitFor()}
const choose=async name=>{
  await page.getByRole('button',{name:/Switch demo persona/}).click()
  await page.getByRole('button',{name:new RegExp('^'+name)}).click()
  await heading('Dashboard')
}
async function verifyLayout(){
  await page.evaluate(()=>document.fonts.ready)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),
    'Overflow at '+page.url()+' width '+page.viewportSize().width)
}
async function capture(name,fullPage=false) {
  await page.mouse.move(0,0)
  await page.evaluate(()=>window.scrollTo(0,0))
  await verifyLayout()
  await page.screenshot({path:shots+'/'+name+'.png',animations:'disabled',fullPage})
}
async function portfolio(totals,stages){
  await view('.bar-plot .recharts-bar-rectangle').first().waitFor()
  assert.deepEqual(await view('.portfolio-metrics strong').allTextContents(),totals.map(String))
  assert.deepEqual(await view('.pipe-details strong').allTextContents(),stages.map(String))
  for (const group of await view('.breakdown').all()) {
    const counts=await group.locator('a strong').allTextContents()
    assert.equal(counts.reduce((n,x)=>n+Number(x),0),totals[0])
  }
  assert.equal(await view('.activity > a').count(),8)
}
async function selectScores() {
  for (const [i,n] of [4,4,5,3].entries()){
    await view('.rating').nth(i).getByRole('radio',{name:String(n)}).check()
    if (i<3) assert.equal(await view('.total').count(),0)
  }
  await show('16/20')
  await label('Priority').selectOption('High')
  await label('Evaluation rationale').fill(rationale)
}
async function submit(){
  await page.goto(base+'/challenges/1')
  await view('main').getByRole('link',{name:'Submit Idea'}).click()
  await label('Idea title').fill(title)
  await label('Problem or opportunity').fill('A reworked meter may receive a new carton label after the original serial check. The replacement can be attached to the wrong carton.')
  await label('Proposed solution').fill('At the rework exit, rescan the meter serial and the replacement label. Route mismatches to the quality lead before release.')
  await label('Expected benefits').fill('Catch label mismatches before dispatch and give Quality a traceable exception record.')
  await button('Submit Idea').click()
  await heading(title)
}
test('portfolio counts and drill-downs, search, stage and priority filters, coincident points',async()=>{
  await page.goto(base)
  await choose('Omar Nabil')
  await manage()
  await portfolio([24,12,6,4,3,3],[6,6,4,3,3,2])
  await capture('overview-1366x768')
  await capture('overview-full',true)
  await view('.breakdown a').filter({hasText:'Other'}).click()
  await page.getByText(/No matching ideas/).waitFor()
  await button('Clear filters').click()
  await heading('24 ideas')
  await capture('review-queue-1366x768')
  await label('Stage').selectOption('Pilot')
  await label('Category').selectOption('3')
  await label('Department').selectOption('2')
  await label('Priority').selectOption('High')
  await label('Search review queue').fill('carton')
  await heading('1 idea')
  await capture('queue-filtered-1366x768')
  await view('.queue-item').click()
  await heading('Match meter serials to cartons at first packing')
  await link('Review queue').click()
  await heading('1 idea')
  assert.equal(await label('Stage').inputValue(),'Pilot')
  await link('Prioritization').click()
  await heading('Evaluated ideas (12)')
  await button('Impact 4, feasibility 4, 4 ideas').click()
  await heading('Selected ideas (4)')
  assert.equal(await view('.ranking-list a').count(),4)
  await choose('Salma Hassan')
  assert.equal(await view('.matrix-layout').count(),0)
})

test('Salma to Omar to shortlist, portfolio and matrix refresh and employee privacy',async()=>{
  await page.goto(base)
  if ((await view('.identity').innerText()).includes('Omar')) await choose('Salma Hassan')
  await submit()
  await choose('Omar Nabil')
  await manage()
  await portfolio([25,12,6,4,3,3],[7,6,4,3,3,2])
  await link('Review queue').click()
  await label('Search review queue').fill('replacement carton')
  await view('.queue-item').filter({hasText:title}).click()
  await button('Start Review').click()
  await label('Evaluation rationale').waitFor()
  assert.equal(await button('Save evaluation').isDisabled(),true)
  assert.equal(await button('Shortlist').count(),0)
  await selectScores()
  await capture('scorecard-1366x768')
  const saveButton=await button('Save evaluation').boundingBox()
  assert.ok(saveButton.y+saveButton.height<=laptop.height)
  await capture('scorecard-full',true)
  await button('Save evaluation').click()
  await show('Evaluation saved. Stage unchanged.')
  assert.equal(await view('.proposal-body .status').innerText(),'Under Review')
  await button('Shortlist').click()
  await label('Shortlist reason').fill(decision)
  await capture('workflow-1366x768')
  await button('Confirm shortlist').click()
  await button('Launch Pilot').waitFor()
  await page.reload()
  await show(decision)
  await capture('shortlisted-full',true)
  await manage()
  await portfolio([25,12,6,5,3,3],[6,6,5,3,3,2])
  await capture('overview-after-1366x768')
  await link('Prioritization').click()
  await heading('Evaluated ideas (13)')
  await capture('matrix-1366x768')
  await button('Impact 4, feasibility 4, 5 ideas').click()
  await heading('Selected ideas (5)')
  await capture('matrix-selection-1366x768')
  await view('.ranking-list a').filter({hasText:title}).click()
  await heading(title)
  await show(decision)
  await choose('Salma Hassan')
  await link(title).click()
  await heading(title)
  await view('.history li').filter({hasText:'Shortlisted'}).waitFor()
  const visible=await page.locator('body').innerText()
  for(const text of [rationale, decision,'16/20','Priority','Manage Innovation']) assert.ok(!visible.includes(text))
  await capture('employee-history-1366x768')
  await page.goto(base+'/manage/25')
  await heading('Dashboard')
  assert.equal(page.url(),base+'/')
  assert.deepEqual(errors,[])
})

test('pilot, implementation, archive, self-review guard and stale scorecard',async()=>{
  await page.goto(base)
  if ((await view('.identity').innerText()).includes('Salma')) await choose('Omar Nabil')
  await page.goto(base+'/manage/3')
  await button('Launch Pilot').click()
  assert.equal(await button('Confirm pilot').isDisabled(),true)
  await label('Pilot owner').selectOption('1')
  await label('Review date').fill('2030-01-15')
  await label('Test objective').fill('Check the new sequence on two benches before wider use.')
  await capture('pilot-1366x768')
  await button('Confirm pilot').click()
  await button('Mark Implemented').click()
  await label('Implementation outcome').fill('The bench team documented the revised sequence.')
  await button('Confirm implementation').click()
  await show('This implemented idea is read-only.')
  await page.goto(base+'/manage/1')
  await button('Archive').click()
  await label('Archive reason').fill('Overlaps with a separate trial.')
  await button('Confirm archive').click()
  await show('This archived idea is read-only.')
  await page.goto(base+'/manage/10')
  await label('Evaluation rationale').waitFor()
  await selectScores()
  const headers={'X-Demo-Persona':'manager'}
  const endpoint=base+'/api/management/ideas/10'
  const record=await (await page.request.get(endpoint,{headers})).json()
  const concurrent=await page.request.put(endpoint+'/evaluation',{headers,data:{
    expected_version:record.version,impact:2,feasibility:4,alignment:3,ease:4,priority:'Normal',rationale:'Another review.'
  }})
  assert.equal(concurrent.status(),200)
  await button('Save evaluation').click()
  await button('Reload review').waitFor()
  page.once('dialog',dialog=>dialog.accept())
  await button('Reload review').click()
  await show('Another review.')
  await page.goto(base+'/submit')
  await label('Idea title').fill('A manager proposal for a separate trial')
  for (const field of ['Problem or opportunity','Proposed solution','Expected benefits']) await label(field).fill(field+' for the new project.')
  await label('Category').selectOption('8')
  await button('Submit Idea').click()
  await heading('A manager proposal for a separate trial')
  await page.goto(base+'/manage/'+page.url().split('/').pop())
  await show('Another manager must review and decide on your idea.')
  assert.equal(await view('.workflow button,.scorecard').count(),0)
  assert.deepEqual(errors,[])
})

test('management and decision controls fit smaller screens',async()=>{
  await page.goto(base)
  if((await view('.identity').innerText()).includes('Salma')) await choose('Omar Nabil')
  for (const width of [1024,768,390,320]){
    await page.setViewportSize({width,height:844})
    for(const [route,selector,name] of [
      ['/manage','.bar-plot svg','overview'],['/manage?tab=queue','.queue-item','queue'],
      ['/manage?tab=matrix','.score-grid','matrix'],['/manage/9','.saved-score','review'],
      ['/manage/6','.scorecard','scorecard'],
    ]){
      await page.goto(base+route)
      await view(selector).first().waitFor()
      await verifyLayout()
      if(width===390 && name!=='queue') await capture(name+'-mobile',true)
      if(width===390 && name==='queue') await capture(name+'-mobile')
    }
  }
  assert.deepEqual(errors,[])
})
