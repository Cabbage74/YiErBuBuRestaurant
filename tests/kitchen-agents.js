// Called by tests/voice-model.rs. Synthetic kitchens and fixed questions only.
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { newGame, tick } from '../game/logic.js'
import { allLevels } from '../game/levels.js'
import { brigade } from '../game/brigade.js'
import { partners } from '../game/partners.js'
import { setupVoice } from '../game/voice.js'

const input = createInterface({ input: process.stdin })
const lines = input[Symbol.asyncIterator]()
async function think(p) {
  console.log(JSON.stringify(p))
  return JSON.parse((await lines.next()).value)
}
try {
  const g = newGame(allLevels[0])
  const turns = []
  const core = {
    Channel: class {},
    async invoke(name, args) {
      if (name === 'local_models') return { llm: 'local', speech: true }
      if (name === 'synthesize') return true
      if (name === 'think') return args.input ? think(args) : 'ready'
      if (name === 'classify')
        return think({ op: 'classify', input: args.input })
    },
  }
  const track = {
    stop() {},
    async speak(_, id, text) {
      turns.push({ id, text })
      return true
    },
  }
  const crew = partners({
    core,
    track,
    storage: { getItem() {}, setItem() {} },
    view: { show() {} },
  })
  crew.attach(g)
  await crew.warm()
  const paper = setupVoice(
    core,
    { lastElementChild: {}, setAttribute() {} },
    () => {},
    () => g,
    undefined,
    undefined,
    undefined,
    { request: crew.request, answer: crew.answer },
  )
  async function ask(words) {
    const start = performance.now()
    const before = turns.length
    await paper.send(words)
    while (crew.busy && performance.now() - start < 14500)
      await new Promise((r) => setTimeout(r, 12))
    const reply = turns.slice(before)
    assert(reply.length > 0, words)
    console.error(words, '→', reply.map((t) => t.text).join(' / '))
    return reply.map((t) => t.text).join('')
  }
  await ask('布布记住我家的猫叫年糕')
  assert.match(await ask('布布我的猫叫什么'), /年糕/)
  assert.doesNotMatch(await ask('一二我的猫叫什么'), /年糕/)
  assert.doesNotMatch(await ask('布布猫为什么会打呼噜'), /年糕/)
  const story = await ask('一二讲一个星星和海螺的故事')
  assert.notEqual(await ask('一二今天有些孤单你会陪我吗'), story)
  await ask('一二你有什么好主意')
  await ask('你们俩想去哪里玩')
  assert.deepEqual(
    new Set(turns.slice(-2).map((t) => t.id)),
    new Set(['bubu', 'yier']),
  )
  assert(!g.bears.some((b) => b.job))
  await ask('一二今天考试考砸了帮我做碗番茄汤')
  assert.equal(g.yier.job?.kind, 't')
  crew.pause()
  const decided = new Set()
  for (const level of allLevels) {
    const g = newGame(level)
    g.mode = 'play'
    let pending,
      steps = 0,
      committed = 0,
      joint = 0
    const records = []
    function frame() {
      tick(g, 1 / 60)
      steps++
      for (const id of ['board1', 'board2', 'pot1', 'pot2'])
        assert(
          !g.bears.every((b) => b.job?.board === id || b.job?.pot === id),
          '重复占用' + id,
        )
    }
    const plan = brigade(
      (p) => {
        const start = performance.now()
        pending = think(p).then((choice) => {
          assert(p.choices.includes(choice))
          // Simulate the passage of game time while the model was deciding.
          const dt = Math.round((60 * (performance.now() - start)) / 1000)
          for (let i = 0; i < dt && g.mode === 'play'; i++) frame()
          return choice
        })
        return pending
      },
      (g, event) => {
        records.push(event.verb)
        if (event.via === '自主选择') {
          decided.add(event.id)
          committed++
        }
        if (event.reason.startsWith('帮')) joint++
      },
    )
    g.planNext = plan.step
    while (g.mode === 'play' && steps < (level.time + 1) * 60) {
      frame()
      while (pending) {
        const promise = pending
        pending = null
        await promise
      }
    }
    plan.cancel()
    console.error(
      level.name,
      g.served + '碗',
      g.byChef,
      '自主',
      committed,
      '接力',
      joint,
      records.slice(0, 5).join('、'),
    )
    assert(g.byChef.yier > 0 && g.byChef.bubu > 0)
  }
  assert.equal(decided.size, 2)
} finally {
  input.close()
}
