/** Check an original private folder or its packaged ZIP with Chrome's real media stack.
 * Run from the project root using node scripts/sound/verify_browser.mjs path/to/original.zip
 * Nothing is served on the network. All tests are muted and use local Blob URLs.
 */
import { chromium } from 'playwright'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'

const source = process.argv[2] ?? 'public/original.zip'
const selected = process.argv.slice(3).map(Number)
assert(selected.every(n => [1, 2, 3, 4].includes(n)), 'Only Part numbers 1 to 4 are valid')
const directory = statSync(source).isDirectory()
const bundle = directory ? null : unzipSync(readFileSync(source), {
  filter: e => /^(?:bank\.json|audio\/ORIG-T1\/p[1-4]\.mp3)$/.test(e.name) && e.originalSize < 80 * 1024 * 1024
})
const parts = directory
  ? JSON.parse(readFileSync(join(source, 'listening.json'), 'utf8'))
  : JSON.parse(strFromU8(bundle['bank.json'])).papers.find(p => p.id === 'ORIG-T1').listening
const browser = await chromium.launch({ channel: process.env.ELT_BROWSER ?? 'chrome', headless: true })
const events = []
const results = []
try {
  assert.equal(parts.length, 4)
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })
  await context.setOffline(true)
  for (const part of parts) {
    const { n, cues } = part
    if (selected.length && !selected.includes(n)) continue
    const name = 'p' + n + '.mp3'
    const buffer = directory
      ? readFileSync(join(source, name))
      : Buffer.from(bundle['audio/ORIG-T1/' + name])
    assert(buffer.length > 10000)
    assert(cues?.length > 20)
    const page = await context.newPage()
    page.setDefaultTimeout(18_000)
    page.on('pageerror', e => events.push(e.message))
    page.on('console', m => { if (m.type() === 'error') events.push(m.text()) })
    page.on('request', r => { if (/^https?:/.test(r.url())) events.push(r.url()) })
    await page.setContent('<!doctype html><meta charset="utf-8"><input type="file"><button>Play</button><audio muted></audio>')
    await page.locator('input').setInputFiles({ name, mimeType: 'audio/mpeg', buffer })
    await page.evaluate(() => {
      const file = document.querySelector('input').files[0]
      const media = document.querySelector('audio')
      media.muted = true
      media.volume = .35
      media.src = URL.createObjectURL(file)
      media.preload = 'auto'
      media.load()
      document.querySelector('button').onclick = () => media.play()
    })
    await page.waitForFunction(() => document.querySelector('audio').readyState >= 3)
    await page.locator('button').tap()
    await page.waitForFunction(() => document.querySelector('audio').currentTime >= .15)
    const result = await page.evaluate(async cues => {
      const audio = document.querySelector('audio')
      const file = document.querySelector('input').files[0]
      const bytes = await file.arrayBuffer()
      const range = await fetch(audio.src, { headers: { Range: 'bytes=90-139' } })
      const sample = new Uint8Array(await range.arrayBuffer())
      const exactRange = range.status === 206 && sample.length === 50 &&
        sample.every((v, i) => v === new Uint8Array(bytes, 90, 50)[i])
      const ctx = new AudioContext({ sampleRate: 24000 })
      const decoded = await ctx.decodeAudioData(bytes)
      const pcm = decoded.getChannelData(0)
      function energy(a, b) {
        const start = Math.round(a * decoded.sampleRate)
        const end = Math.min(Math.round(b * decoded.sampleRate), pcm.length)
        if (!(end > start)) return 0
        let e = 0
        for (let i = start; i < end; i += 8) e += pcm[i] * pcm[i]
        return Math.sqrt(e * 8 / (end - start))
      }
      const levels = cues.map(c => energy(c.start, c.end))
      const quiet = cues.map((c, i) => [c.end, cues[i + 1]?.start ?? decoded.duration])
        .filter(([a, b]) => b - a > 9).map(([a, b]) => energy(a + .1, b - .1))
      const timeline = Math.abs(decoded.duration - audio.duration)
      const seek = t => new Promise((resolve, reject) => {
        const id = setTimeout(() => reject(new Error('Seek did not finish')), 5000)
        audio.addEventListener('seeked', () => { clearTimeout(id); resolve(Math.abs(audio.currentTime - t)) }, { once: true })
        audio.currentTime = t
      })
      const positions = [Math.floor(cues.length * .65), 2, cues.length - 1]
      const errors = []
      audio.pause()
      for (const i of positions) errors.push(await seek(cues[i].start + .03))
      await seek(audio.duration - .30)
      audio.playbackRate = 2
      await audio.play()
      await new Promise((resolve, reject) => {
        const id = setTimeout(() => reject(new Error('No ended event')), 5000)
        audio.addEventListener('ended', () => { clearTimeout(id); resolve() }, { once: true })
      })
      const row = { seconds: audio.duration, decoded: decoded.duration, timelineError: timeline,
        volume: audio.volume, cues: levels.length, quietGaps: quiet.length,
        minRMS: Math.min(...levels), maxQuietRMS: Math.max(...quiet),
        maxSeekError: Math.max(...errors), exactRange, ended: audio.ended, offline: !navigator.onLine }
      await ctx.close()
      URL.revokeObjectURL(audio.src)
      return row
    }, cues)
    results.push({ n, ...result })
    console.log(JSON.stringify(results.at(-1)))
    assert.equal(result.volume, .35)
    assert.equal(result.quietGaps, n === 4 ? 1 : 3)
    assert(result.exactRange && result.offline && result.ended)
    assert(result.timelineError < .10)
    assert(result.minRMS > .01 && result.maxQuietRMS < .002)
    assert(result.maxSeekError < .10)
    await page.close()
  }
  assert.deepEqual(events, [])
  console.log('Chrome', browser.version(), '· verified', results.length, 'MP3s and', results.reduce((s, row) => s + row.cues, 0), 'cues')
} finally {
  await browser.close()
}
