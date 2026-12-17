// Test every reviewed Reading item with the scoring code used in the PWA.
// Accept either the material staging directory or the privately packaged bank.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { audit, digest } from '../../src/core/audit.ts'
import { allIds, control, radioOptions } from '../../src/core/util.ts'
import { checkAnswer, grade, reviewIds, scoreSummary } from '../../src/core/scoring.ts'

const path = process.argv[2] ?? 'work/content'
const manifest = JSON.parse(readFileSync(new URL('./reviewed.json', import.meta.url), 'utf8'))
const { counts } = manifest

function loadBank(path) {
  if (statSync(path).isDirectory()) {
    return Object.fromEntries(Object.keys(manifest.papers).map(id => [
      id, JSON.parse(readFileSync(join(path, id, 'reading.json'), 'utf8'))
    ]))
  }
  const bytes = readFileSync(path)
  const data = path.endsWith('.json') ? bytes : unzipSync(bytes, {
    filter: entry => entry.name === 'bank.json'
  })['bank.json']
  const result = JSON.parse(strFromU8(data)).papers
  assert.equal(new Set(result.map(p => p.id)).size, result.length, 'duplicate paper ID')
  return Object.fromEntries(result.map(p => [p.id, p.reading]))
}

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]))
  }
  return value
}

const bank = loadBank(path)
const report = { papers: 0, questions: 0, variants: 0, overLimit: 0, pairs: 0 }
const invalidPrompts = new Set()

for (const [id, expected] of Object.entries(manifest.papers)) {
  const reading = bank[id]
  assert.ok(reading, id)
  assert.equal(digest(JSON.stringify(sorted(reading))), expected.sha256, id + ' contents changed')
  const [book, n] = id.split('-T')
  // Only test the reading section. Empty sibling arrays produce two expected warnings.
  const p = { id, book, test: Number(n), title: id, source: 'cambridge',
    reading, listening: [], writing: [] }
  const result = audit(p)
  assert.deepEqual(result.counts, [0, 40, 0], id)
  assert.deepEqual(result.warnings, ['L 非完整卷', 'W 非完整卷'], id)
  const ids = allIds(p, 'R')
  const keys = {}, wrong = {}, alternative = {}, blank = {}
  for (const part of reading) {
    for (const group of part.groups) {
      const mode = control(group)
      const questions = group.questions
      for (const q of questions) {
        const choices = q.options ?? group.options ?? radioOptions(group.kind)
        const valid = mode === 'multiple' ? questions.flatMap(item => item.answers) : q.answers
        const bad = mode === 'text' ? 'xyz' : choices.find(o => !valid.includes(o.key))?.key
        assert.ok(bad, q.id)
        wrong[q.id] = bad
        blank[q.id] = '  '
        keys[q.id] = q.answers[0]
        alternative[q.id] = q.answers.at(-1)
        for (const text of q.answers) {
          const value = '  ' + text.toUpperCase().replaceAll(' ', '   ') + '  '
          assert.ok(checkAnswer(text, q, group).auto, q.id)
          assert.ok(checkAnswer(value, q, group).auto, q.id)
          report.variants++
        }
        assert.equal(checkAnswer(bad, q, group).auto, false, q.id)
        assert.equal(checkAnswer('', q, group).auto, false, q.id)
        if (mode === 'text') {
          const tooLong = 'word '.repeat(group.maxWords + 1)
          assert.equal(checkAnswer(tooLong, q, group).reason, '超出字数限制', q.id)
          if (q.id === 'C18-T1-R-P1-Q02') {
            assert.equal(checkAnswer('1000 kg', q, group).auto, true, q.id)
            assert.equal(checkAnswer('100 kg', q, group).auto, false, q.id)
          }
          const caseNote = manifest.literalAnswerExceptions[q.id]
          if (caseNote) assert.equal(checkAnswer(caseNote.inPassage, q, group).auto, false, q.id)
          report.overLimit++
        }
        report.questions++
      }
      if (mode !== 'multiple') continue
      const [a, b] = questions.map(q => q.id)
      assert.deepEqual(reviewIds(p, 'R', [a]), [a, b], a)
      assert.deepEqual(reviewIds(p, 'R', [b]), [a, b], b)
      const score = data => scoreSummary(grade(p, 'R', [a, b], data))
      assert.equal(score({ [a]: keys[b], [b]: keys[a] }).correct, 2, a)
      assert.equal(score({ [a]: keys[b] }).correct, 1, a)
      assert.equal(score({ [a]: keys[b] }).blank, 1, a)
      assert.equal(score({ [a]: keys[a], [b]: keys[a] }).correct, 1, a)
      report.pairs++
    }
  }
  for (const answers of [keys, alternative]) {
    const marks = grade(p, 'R', ids, answers)
    assert.ok(marks.every(m => m.auto && m.prompt.trim()), id)
    for (const mark of marks) {
      if (/[{}]/.test(mark.prompt)) invalidPrompts.add(mark.id)
    }
    assert.equal(scoreSummary(marks).correct, 40, id)
  }
  assert.equal(scoreSummary(grade(p, 'R', ids, wrong)).wrong, 40, id)
  assert.equal(scoreSummary(grade(p, 'R', ids, blank)).blank, 40, id)
  report.papers++
}
assert.deepEqual(report, {
  papers: counts.papers, questions: counts.questions, variants: counts.answerVariants,
  overLimit: manifest.controls.text, pairs: counts.unorderedPairs
})
assert.deepEqual([...invalidPrompts], [], 'unresolved markers in review prompts')
console.log('Reading scoring and review checks passed', report)
