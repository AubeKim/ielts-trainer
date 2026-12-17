/** Run against local private listening.json files. This command never modifies data. */
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {audit} from '../../src/core/audit.ts'
import {allIds, control, getPrompt, blocksText} from '../../src/core/util.ts'
import {checkAnswer, grade, scoreSummary, withinLimit} from '../../src/core/scoring.ts'

const [directory = 'work/content', ...selection] = process.argv.slice(2)
const ids = selection.length ? selection : [18,19,20,21].flatMap(b =>
  [1,2,3,4].map(t => 'C' + b + '-T' + t))
const result = {
  papers: 0, parts: 0, groups: 0, questions: 0, alternatives: 0,
  multipleGroups: 0, tables: 0, flowCharts: 0, maps: 0, scripts: 0, kinds: {}
}
const seen = new Set()
const reviewed = JSON.parse(readFileSync(new URL('./reviewed.json',import.meta.url), 'utf8'))
const fingerprint = (value, replacer) => createHash('sha256').update(JSON.stringify(value, replacer)).digest('hex')

for (const id of ids) {
  assert.match(id, /^C(?:18|19|20|21)-T[1-4]$/)
  const listening = JSON.parse(readFileSync(join(directory, id, 'listening.json'), 'utf8'))
  const keys = listening.flatMap(p => p.groups.flatMap(g =>
    g.questions.map(q=>[q.id,q.page,q.keyPage,q.answers])))
  assert.equal(fingerprint(keys), reviewed[id].keysSHA256, id+' reviewed key / page mismatch')
  // libwebp versions can produce different bytes. Check RIFF headers independently below.
  assert.equal(fingerprint(listening,(key,val)=>key==='src'?'':val), reviewed[id].bankSHA256,
    id+' data differs from proofread version')
  const paper = {
    id, book:id.split('-')[0], test:Number(id.at(-1)), source:'cambridge', title:id,
    listening, reading:[], writing:[]
  }
  const auditResult = audit(paper)
  assert.equal(auditResult.counts[0], 40, id)
  assert.deepEqual(auditResult.warnings.filter(t => !/^(?:R|W) /.test(t)), [], id)
  const answers = {}, reversed = {}
  for (const part of listening) {
    result.parts++
    assert.ok(part.transcript.trim().split(/\s+/).length > 450, id + ' script ' + part.n)
    result.scripts++
    for (const group of part.groups) {
      result.groups++
      const fields = [...blocksText(group.blocks).matchAll(/\{\{(\d+)\}\}/g)].map(m => +m[1])
      if (fields.length || control(group)==='text') {
        assert.deepEqual(fields, group.questions.map(q=>q.n), id + ' ordered fields')
      }
      for (const block of group.blocks ?? []) {
        if (block.type === 'table') {
          result.tables++
          assert.ok(block.rows.every(r=>r.length===block.headers.length), id + ' table')
        }
        if (block.type === 'flow') { result.flowCharts++ }
        if (block.type === 'image') {
          result.maps++
          assert.equal(group.kind, 'map')
          assert.match(block.src, /^data:image\/webp;base64,/)
          const webp = Buffer.from(block.src.split(',')[1], 'base64')
          assert.equal(webp.subarray(0,4).toString(), 'RIFF')
          assert.equal(webp.subarray(8,12).toString(), 'WEBP')
          assert.equal(webp.readUInt32LE(4) + 8, webp.length)
          if (id === 'C20-T3') assert.equal(block.labels?.[0]?.text, 'C')
        }
      }
      for (const q of group.questions) {
        assert.ok(!seen.has(q.id), q.id)
        assert.ok(part.pages.includes(q.page), q.id)
        assert.ok(getPrompt(group,q).trim().length, q.id)
        seen.add(q.id)
        result.questions++
        result.kinds[group.kind] = (result.kinds[group.kind] ?? 0) + 1
        answers[q.id] = reversed[q.id] = q.answers[0]
        result.alternatives += q.answers.length - 1
        for (const key of q.answers) {
          const noisy = '   ' + key.toUpperCase().replaceAll(' ', '    ') + '    '
          assert.ok(withinLimit(noisy, group), q.id + ' word limit')
          assert.ok(checkAnswer(noisy,q,group).auto, q.id + ' variant')
        }
        const answer = q.answers[0]
        if (/^\d{1,2}\.\d{2}$/.test(answer)) {
          const time = ['C18-T4-L-S1-Q09','C19-T3-L-S1-Q03','C20-T4-L-S1-Q08'].includes(q.id)
          assert.equal(checkAnswer(answer.replace('.',':'),q,group).auto, time, q.id+' time vs price')
        }
        if (['C18-T1-L-S1-Q01','C19-T4-L-S1-Q06'].includes(q.id)) {
          assert.ok(checkAnswer(answer.replaceAll(' ',''),q,group).auto, q.id+' code spacing')
        }
        assert.equal(checkAnswer('',q,group).auto, false, q.id)
        assert.equal(checkAnswer(q.answers[0]+'xyz',q,group).auto, false, q.id)
        if (control(group) === 'text') {
          assert.equal(withinLimit('alpha beta gamma delta',group),false,q.id)
        }
      }
      if (group.kind === 'multiple') {
        const [a,b] = group.questions
        reversed[a.id] = answers[b.id]
        reversed[b.id] = answers[a.id]
        const marks = values => scoreSummary(grade(paper,'L',[a.id,b.id], values))
        assert.equal(marks({[b.id]:answers[a.id]}).correct,1,a.id+' unordered partial')
        assert.equal(marks({[a.id]:answers[b.id], [b.id]:answers[b.id]}).correct,1,a.id+' repeated option')
        assert.equal(marks({[a.id]:'?', [b.id]:'!'}).correct,0,a.id+' incorrect options')
        result.multipleGroups++
      }
    }
  }
  const all = allIds(paper,'L')
  assert.equal(scoreSummary(grade(paper,'L',all,{})).blank, 40, id)
  for (const responses of [answers,reversed]) {
    const score = scoreSummary(grade(paper,'L',all,responses))
    assert.equal(score.correct, 40, id)
  }
  result.papers++
}
if (!selection.length) {
  assert.equal(result.questions,640)
  assert.equal(result.scripts,64)
  assert.equal(result.maps,4)
  assert.equal(result.flowCharts,2)
}
console.log(JSON.stringify(result,null,2))
