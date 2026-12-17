/**
 * Real-time listening smoke test for the packaged app. Run after building:
 *     node tests/realtime.mjs
 * Requires Chrome, Playwright and about 32 uninterrupted minutes. The test owns
 * its loopback server and a single fresh browser profile. Chrome is muted.
 * No practice data, system settings, clock or media controls are patched.
 */
import {browserOptions} from './engine.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.REALTIME_PORT || 4219)
const origin = 'http://localhost:' + port
const output = resolve(root, process.env.REALTIME_OUTPUT || 'docs/realtime-results.json')
const sha = path => createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')
const iso = () => new Date().toISOString()
const rounded = n => Number(n.toFixed(3))
const report = {
  test: 'ORIG-T1 · Listening · Mock exam', beganUTC: iso(), passed: false,
  source: { app: 'dist', workerSha256: sha('dist/sw.js'), originalSha256: sha('dist/original.zip') },
  conditions: {
    headless: true, server: 'loopback only', privateResources: false, browserMuted: true,
    volumeOrDeviceSettingsChanged: false, physicalHeadphonesVerified: false,
    input: 'Playwright UI interactions', clock: 'real time', requestedRate: 1,
    viewport: { width: 1180, height: 820 }, touch: true,
  },
  preflight: {}, audioEvents: [], samples: [], actions: [], playback: {}, review: {},
  scoring: {}, offlineReload: {}, errors: [], checks: [],
}
const log = (label, item) => console.log(iso(), label, JSON.stringify(item))
const check = (name, value) => {
  report.checks.push({ name, pass: Boolean(value) })
  if (!value) log('CHECK FAILED', name)
}
const message = error => String(error?.message ?? error).split('\n')[0].slice(0, 280)
let browser, server, page, context
const stop = () => { if (server && server.exitCode === null && !server.killed) server.kill('SIGTERM') }
process.once('exit', stop)
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => {
  stop()
  void browser?.close().catch(() => {})
})
const prefix = 'ELT-REALTIME-OBSERVE '
const text = selector => page.locator(selector).first().innerText()
const button = name => page.getByRole('button', { name, exact: true })
async function begin() {
  server = spawn(process.execPath, [
    'scripts/serve.mjs', '--port', String(port), '--local-only', '--no-private',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  await new Promise((ok, fail) => {
    const timeout = setTimeout(() => fail(Error('The local server did not start')), 12000)
    server.once('error', fail)
    server.once('exit', status => fail(Error('Local test port unavailable, status ' + status)))
    server.stderr.on('data', data => log('server', data.toString()))
    server.stdout.on('data', data => {
      if (data.toString().includes('（独立应用）')) { clearTimeout(timeout); ok() }
    })
  })
  browser = await chromium.launch({ ...browserOptions(), headless: true, args: ['--mute-audio'] })
  report.conditions.chrome = browser.version()
  context = await browser.newContext({ viewport: report.conditions.viewport, hasTouch: true })
  page = await context.newPage()
  page.setDefaultTimeout(18000)
  page.on('pageerror', err => report.errors.push('Page: ' + message(err)))
  page.on('crash', () => report.errors.push('Chrome page crashed'))
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin) {
      report.errors.push('External request to ' + new URL(req.url()).origin)
    }
  })
  page.on('console', entry => {
    const line = entry.text()
    if (line.startsWith(prefix)) {
      const row = JSON.parse(line.slice(prefix.length))
      report.audioEvents.push(row)
      log('media', row)
    } else if (entry.type() === 'error') {
      report.errors.push('Console: ' + message(line))
    }
  })
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  await page.locator('.quick-buttons').waitFor({ timeout: 60000 })
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 60000 })
  report.source.worker = await page.evaluate(() => new Promise(resolve => {
    const c = new MessageChannel()
    const timer = setTimeout(() => resolve({ ready: false }), 6000)
    c.port1.onmessage = event => {
      clearTimeout(timer)
      c.port1.close()
      resolve(event.data)
    }
    navigator.serviceWorker.controller.postMessage({ type: 'VERIFY' }, [c.port2])
  }))
  assert.equal(report.source.worker.ready, true, 'Offline app cache must be ready')
  await page.locator('.quick-buttons').getByRole('button', { name: '听力', exact: true }).tap()
  await page.locator('.launch-card').waitFor()
  const gate = report.preflight
  gate.paper = await page.getByLabel('试卷', { exact: true }).inputValue()
  gate.mode = await text('.launch-card h2')
  gate.facts = await text('.launch-card .facts')
  assert.equal(gate.paper, 'ORIG-T1')
  assert.match(gate.mode, /听力模拟考试/)
  await button('进入考前说明').tap()
  await page.locator('.sound-test').waitFor()
  const confirm = page.locator('.sound-test input[type=checkbox]')
  gate.instructions = await text('dialog .rules')
  gate.redemptionLocked = await button('Start test').isDisabled()
  gate.confirmationLocked = await confirm.isDisabled()
  await button('Play test sound').tap()
  await delay(2150)
  gate.testSoundFinished = await confirm.isEnabled()
  await confirm.check()
  gate.startEnabled = await button('Start test').isEnabled()
  check('Headphone check gated entry until the test-tone action', gate.redemptionLocked &&
    gate.confirmationLocked && gate.testSoundFinished && gate.startEnabled)
  check('Two-minute instructions visible', /two minutes/.test(gate.instructions))
  await button('Start test').tap()
  await page.locator('.audio-gate').waitFor()
  gate.clockBeforePlay = await text('.exam-header .timer')
  await delay(2050)
  check('Countdown stayed still at Play prompt', gate.clockBeforePlay === await text('.exam-header .timer'))
  check('No practice playback or transcript in mock', await page.locator('.audio-tools,.transcript').count() === 0)
  // Passive observers report native media events and visible review/score transitions.
  // Never use media.play(), a synthetic event, a clock shim, or a store write.
  await page.evaluate(prefix => {
    const read = (event, audio) => {
      const row = { event, elapsedMS: Math.round(performance.now()), utc: new Date().toISOString(),
        offline: !navigator.onLine, time: audio ? Number(audio.currentTime.toFixed(3)) : null,
        duration: audio?.duration ?? null, speed: audio?.playbackRate ?? null,
        timer: document.querySelector('.exam-header .timer')?.innerText ?? null }
      console.log(prefix + JSON.stringify(row))
    }
    const note = event => {
      if (event.target instanceof HTMLAudioElement && document.querySelector('.exam-header')) {
        read(event.type, event.target)
      }
    }
    for (const name of ['playing','pause','ended','waiting','seeking','ratechange','error','stalled']) {
      document.addEventListener(name, note, { capture: true, passive: true })
    }
    let review = false
    const changes = new MutationObserver(() => {
      if (!review && document.querySelector('.identity')?.innerText.includes('Check your answers')) {
        review = true
        read('review-visible', document.querySelector('audio'))
      }
      if (document.querySelector('.raw-score')) {
        read('score-visible', null)
        changes.disconnect()
      }
    })
    changes.observe(document.body, { childList: true, characterData: true, subtree: true })
  }, prefix)
  // Inspect the output path without injecting a Web Audio graph into the
  // page or changing the media clock. Chromium derives the real buffer size.
  const inspector = await context.newCDPSession(page)
  const sink = report.playback.output = { contexts: [], nodes: [] }
  inspector.on('WebAudio.contextCreated', ({ context }) => {
    const { callbackBufferSize, sampleRate, contextState } = context
    sink.contexts.push({ callbackBufferSize, sampleRate, contextState })
  })
  inspector.on('WebAudio.audioNodeCreated', ({ node }) => sink.nodes.push(node.nodeType))
  await inspector.send('WebAudio.enable').catch(() => { sink.inspectionUnavailable = true })
  await context.setOffline(true)
  await page.waitForFunction(() => !navigator.onLine)
  log('preflight', gate)
  report.playback.playPressedUTC = iso()
  await page.locator('.audio-gate').getByRole('button', { name: 'Play', exact: true }).tap()
  await page.waitForFunction(() => {
    const audio = document.querySelector('audio')
    return audio && !audio.paused && audio.currentTime > .25
  })
}
async function observe() {
  return page.evaluate(() => {
    const audio = document.querySelector('audio')
    const status = document.querySelector('.identity > div')?.innerText ?? ''
    return {
      utc: new Date().toISOString(), elapsedMS: Math.round(performance.now()),
      part: Number(document.querySelector('.nav-part.active .part-tab span')?.innerText.match(/\d+/)?.[0] ?? 0),
      offline: !navigator.onLine, visible: document.visibilityState === 'visible',
      status: document.querySelector('.raw-score') ? 'result' : status,
      timer: document.querySelector('.timer')?.innerText ?? '',
      position: audio ? Number(audio.currentTime.toFixed(3)) : null,
      duration: audio?.duration ?? null, rate: audio?.playbackRate ?? null,
      paused: audio?.paused ?? null, ended: audio?.ended ?? null,
      blob: !!audio?.currentSrc.startsWith('blob:'),
      gate: document.querySelector('.audio-gate p')?.innerText ?? null,
    }
  })
}
const plans = [
  [1, 120, 'Q1', async () => page.locator('input[data-q="ORIG-T1-L-S1-Q01"]').fill('Lennox')],
  [2, 120, 'Q11', async () => page.locator('input[name="ORIG-T1-L-S2-Q11"]').nth(1).check()],
  [3, 170, 'Q21–22', async () => {
    const choices = page.locator('input[name="ORIG-T1-L-S3-Q21"]')
    await choices.nth(1).check()
    await choices.nth(4).check()
  }],
  [4, 185, 'Q31', async () => page.locator('input[data-q="ORIG-T1-L-S4-Q31"]').fill('leather')],
  [0, 20, 'Q32 in review', async () => page.locator('input[data-q="ORIG-T1-L-S4-Q32"]').fill('smell')],
]
async function listen() {
  const started = Date.now()
  let previous = '', next = 0, reviewVisible
  const tried = new Set()
  while (Date.now() - started < 35 * 60 * 1000) {
    const row = await observe()
    const reviewing = row.status.includes('Check your answers')
    if (reviewing && !reviewVisible) reviewVisible = row.elapsedMS
    const state = [row.part, row.status, row.gate].join('|')
    if (previous !== state || row.elapsedMS >= next) {
      report.samples.push(row)
      log('sample', row)
      previous = state
      next = row.elapsedMS + (reviewing ? 15000 : 60000)
    }
    if (row.status === 'result') return
    const elapsed = reviewing ? (row.elapsedMS - reviewVisible) / 1000 : row.position
    for (const [part, when, name, answer] of plans) {
      if (tried.has(name) || part !== (reviewing ? 0 : row.part) || elapsed < when || (part && row.paused)) continue
      tried.add(name)
      const action = { utc: iso(), name, part: row.part, seconds: elapsed, success: false }
      try { await answer(); action.success = true } catch (e) { action.error = message(e) }
      report.actions.push(action)
      log('answer', action)
    }
    await delay(reviewing ? 1000 : 3500)
  }
  throw Error('A score was not displayed within 35 real minutes')
}
async function results() {
  const { audioEvents: events, samples } = report
  const playing = events.filter(row => row.event === 'playing')
  const ended = events.filter(row => row.event === 'ended')
  const review = events.find(row => row.event === 'review-visible')
  const score = events.find(row => row.event === 'score-visible')
  const delta = (a, b) => a && b ? rounded((b.elapsedMS - a.elapsedMS) / 1000) : null
  const durations = ended.map(row => row.duration)
  // Multiple 'playing' events within a track indicate a real interruption.
  // Keep the strict sequence check below, but never confuse a recovery with
  // a new track in the per-part duration and handover diagnostics.
  const starts = ended.map((e, i) => {
    const after = i ? events.indexOf(ended[i - 1]) + 1 : 0
    return events.slice(after, events.indexOf(e)).filter(row => row.event === 'playing')
  })
  report.playback.tracks = durations.map((duration, i) => ({
    part: i + 1, duration, observedSeconds: delta(starts[i][0], ended[i]),
    endPosition: ended[i].time, nextStartDelay: delta(ended[i], starts[i+1]?.[0]),
    extraPlayingEvents: starts[i].slice(1).map(row => row.time),
  }))
  report.playback.totalMediaSeconds = rounded(durations.reduce((sum, n) => sum + n, 0))
  report.playback.totalObservedSeconds = delta(playing[0], ended.at(-1))
  report.playback.playToScoreSeconds = delta(playing[0], score)
  report.review = { firstVisible: review?.utc, initialDisplay: review?.timer,
    scoredUTC: score?.utc, visibleSeconds: delta(review, score),
    lastMediaEndToScoreSeconds: delta(ended.at(-1), score) }
  const active = samples.filter(row => row.status === 'Audio is Playing' && !row.paused)
  check('Four complete sequential play/ended pairs', events.filter(row => ['playing','ended'].includes(row.event))
    .map(row => row.event).join(' ') === 'playing ended '.repeat(4).trim())
  check('Each automatic handover started within one second', report.playback.tracks.length === 4 &&
    report.playback.tracks.slice(0, 3).every(t => Number.isFinite(t.nextStartDelay) &&
      t.nextStartDelay >= 0 && t.nextStartDelay < 1))
  check('Part tab followed all four tracks automatically', [1,2,3,4].every(n => {
    const rows = active.filter(row => row.part === n)
    return rows.length >= 5 && rows.every((r, i) => r.duration === durations[n-1] &&
      r.blob && (!i || r.position > rows[i-1].position))
  }))
  check('All tracks completed at actual speed', report.playback.tracks.length === 4 &&
    report.playback.tracks.every(t => Math.abs(t.duration - t.observedSeconds) < 3 &&
      Math.abs(t.duration - t.endPosition) < .1) &&
    active.every(row => row.rate === 1) && playing.every(row => row.speed === 1) &&
    !events.some(row => ['seeking','ratechange','stalled','error'].includes(row.event)))
  check('Foreground and offline for all exam samples', samples.every(row => row.visible && row.offline)
    && events.every(row => row.offline))
  check('Final review lasted approximately 120 real seconds',
    Math.abs(report.review.lastMediaEndToScoreSeconds - 120) < 3 && Math.abs(report.review.visibleSeconds - 120) < 3)
  report.scoring = await scoreSummary()
  check('Timed out and marked 40 questions automatically', report.scoring.timeout && report.scoring.rows === 40)
  check('Answers submitted during all four parts and review saved', report.actions.length === 5 &&
    report.actions.every(a => a.success) && report.scoring.correct === 6 && report.scoring.blank === 34)
  log('summary', { playback: report.playback, review: report.review, score: report.scoring })
  const response = await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.raw-score').waitFor({ timeout: 45000 })
  await page.locator('.transcript').waitFor()
  const loaded = report.offlineReload
  loaded.servedByWorker = response?.fromServiceWorker() ?? false
  loaded.score = await scoreSummary()
  loaded.cues = []
  for (const part of [1,2,3,4]) {
    const tab = page.locator('.transcript').getByRole('button', { name: 'Part ' + part, exact: true })
    await tab.click()
    await page.waitForFunction(duration => {
      const audio = document.querySelector('.transcript audio')
      return audio?.readyState >= 1 && Math.abs(audio.duration - duration) < .1
    }, durations[part - 1])
    loaded.cues.push(await page.locator('.transcript-body button').count())
  }
  await page.locator('.transcript-disclosure summary').click()
  await page.locator('.transcript-body button').first().click()
  await page.waitForFunction(() => {
    const audio = document.querySelector('.transcript audio')
    return !navigator.onLine && !audio.paused && audio.currentTime >= 1 &&
      document.querySelector('.transcript-body [data-playing=true]')
  })
  loaded.replay = await page.locator('.transcript audio').evaluate(audio => ({
    offline: !navigator.onLine, rate: audio.playbackRate, position: audio.currentTime,
    blob: audio.currentSrc.startsWith('blob:'), playing: !audio.paused,
  }))
  check('Offline refresh kept the score', loaded.servedByWorker && JSON.stringify(loaded.score) === JSON.stringify(report.scoring))
  check('Four transcripts and offline replay', loaded.cues.join() === '93,63,88,67' &&
    loaded.replay.offline && loaded.replay.playing && loaded.replay.blob && loaded.replay.rate === 1)
  check('Single browser profile and tab', browser.contexts().length === 1 && context.pages().length === 1)
  log('offline', loaded)
}
async function scoreSummary() {
  return page.evaluate(() => ({
    heading: document.querySelector('.page-title h1')?.innerText,
    timeout: document.querySelector('.page-title')?.innerText.includes('到时自动交卷'),
    rows: document.querySelectorAll('.answers-panel tbody tr').length,
    correct: document.querySelectorAll('.answers-panel .raw-answer.success').length,
    blank: [...document.querySelectorAll('.answers-panel .raw-answer')].filter(e => e.innerText.trim() === '未作答').length,
    displayed: document.querySelector('.raw-score')?.innerText.replace(/\s+/g,' '),
  }))
}
try {
  await begin()
  await listen()
  await results()
} catch (error) {
  console.error(error)
  report.errors.push(message(error))
  if (page && !page.isClosed()) console.error((await page.locator('body').innerText({timeout:1500}).catch(()=>'')).slice(0,450))
} finally {
  await browser?.close().catch(error => report.errors.push(message(error)))
  const closed = server?.exitCode === null && !server.signalCode ? once(server, 'exit') : null
  stop()
  if (closed) await closed
  report.serverStopped = !!server && (server.exitCode !== null || !!server.signalCode)
  report.finishedUTC = iso()
  report.passed = !report.errors.length && report.checks.length > 10 && report.checks.every(c => c.pass) && report.serverStopped
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  log('complete', { pass: report.passed, checks: report.checks.length, errors: report.errors })
  if (!report.passed) process.exitCode = 1
}
