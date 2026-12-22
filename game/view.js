import * as T from 'three'
import { character } from './characters.js'
import { guests } from './guests.js'
import { sea } from './bay.js'
import { island, gull } from './island.js'
import { cyl, group, food, pack, ball, ring, box } from './shapes.js'
import { chopSeconds, owner, names, suggestion } from './logic.js'
import { dishes, ingredients } from './levels.js'
import { otherHalf } from './team.js'
import { harbor } from './harbor.js'
// One instanced draw. Prints lie on the tiles, under everything in the room.
function pawTrail(scene) {
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 96
  const ink = stamp.getContext('2d')
  ink.lineWidth = 5
  ink.fillStyle = '#ffdf54'
  ink.strokeStyle = '#934124'
  for (const [x, y, r] of [
    [16, 37, 10],
    [46, 20, 11],
    [78, 35, 10],
    [47, 65, 22],
  ]) {
    ink.beginPath()
    ink.ellipse(x, y, r, r * (r > 12 ? 0.83 : 1.18), 0, 0, Math.PI * 2)
    ink.fill()
    ink.stroke()
  }
  const texture = new T.CanvasTexture(stamp)
  texture.colorSpace = T.SRGBColorSpace
  const dots = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
    36,
  )
  dots.frustumCulled = false
  dots.visible = false
  const dot = new T.Object3D()
  scene.add(dots)
  return (p, path, t) => {
    dots.visible = !!path?.length
    if (!dots.visible) return
    let next = 1.07
    dots.count = 0
    for (const corner of path) {
      const dx = corner.x - p.x,
        dz = corner.z - p.z
      const length = Math.hypot(dx, dz)
      while (next < length && dots.count < 36) {
        const sway = dots.count % 2 ? 0.075 : -0.075
        dot.position.set(
          p.x + (dx * next + dz * sway) / length,
          0.035,
          p.z + (dz * next - dx * sway) / length,
        )
        dot.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz))
        dot.scale.setScalar(0.425 + 0.055 * Math.sin(5 * t - dots.count))
        dot.updateMatrix()
        dots.setMatrixAt(dots.count++, dot.matrix)
        next += 0.72
      }
      next -= length
      p = corner
    }
    dots.instanceMatrix.needsUpdate = true
  }
}
export function setup(wardrobe) {
  const renderer = new T.WebGLRenderer({
    canvas: document.getElementById('kitchen'),
    antialias: true,
    alpha: false,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 88)
  const sun = lightScene(scene)
  const landing = harbor(lightScene)
  let room = null
  const ocean = sea(scene)
  const visitor = gull(scene)
  const customer = guests(scene)
  const restaurant = island(scene)
  const trail = pawTrail(scene)
  let recipePage = 0
  const rigs = group(scene)
  const actors = [0, 1, 2].map((i) => character(rigs, i))
  // Soft contact shadows anchor moving feet and furniture to the tiles.
  const paint = document.createElement('canvas')
  paint.width = paint.height = 128
  const ctx = paint.getContext('2d'),
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#411d0d9a')
  grad.addColorStop(0.55, '#4f250b52')
  grad.addColorStop(1, '#4f250b00')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const mat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(paint),
    transparent: true,
    depthWrite: false,
  })
  const shade = (w, d, x = 0, z = 0) => {
    const o = new T.Mesh(new T.PlaneGeometry(w, d), mat)
    o.rotation.x = -Math.PI / 2
    o.position.set(x, 0.014, z)
    scene.add(o)
    return o
  }
  const shadows = actors.map(() => shade(1.57, 1.25))
  shade(7.95, 2.96)
  for (const i of [-1, 1]) shade(2.34, 14, i * 7.49)
  shade(22.6, 2.65, 0, -4.79)
  const mark = group(scene)
  ring(mark, 0xff8615, 0, 0.038, 0, 0.704, 0.065)
  ring(mark, 0xfffeef, 0, 0.042, 0, 0.785, 0.04)
  const fx = {}
  const labels = document.getElementById('tags')
  function label(text, cl = 'tag') {
    const el = document.createElement('div')
    el.className = cl
    el.innerHTML = text
    labels.append(el)
    return el
  }
  const pointer = label('你', 'pointer')
  const focus = label('', 'focus')
  const cue = label(
    '<svg viewBox="0 0 32 23"><path d="M4 2L16 7L28 2Q32 2 30 7L18 20Q16 22 14 20L2 7Q0 2 4 2Z" fill="#ffc633" stroke="#6b311d" stroke-width="2.5"/><path d="M7 6L16 10L25 6" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round"/></svg>',
    'cue',
  )
  const bubbles = [label('', 'bubble white'), label('', 'bubble brown')]
  for (const bubble of bubbles) bubble.hidden = true
  function setRoom(game) {
    room = game
    for (const b of game.bears) b.look = wardrobe.worn[b.id]
    restaurant.set(game)
    sun.color.setHex(game.level.night ? 0xffd7a8 : 0xffeedb)
    sun.intensity = game.level.night ? 1.35 : 1.83
    for (const fxItem of Object.values(fx)) fxItem.tag.hidden = true
    for (const s of Object.values(game.stations)) {
      if (!fx[s.id]) buildStation(s)
      const f = fx[s.id]
      f.tag.hidden = false
      for (const o of Object.values(f.items || {})) o.position.x = s.x
      for (const o of Object.values(f.portions || {})) o.position.x = s.x
    }
    recipePage = game.learning ? 1 : 0
    frameKitchen()
  }
  function buildStation(s) {
    const pot = s.id.startsWith('pot'),
      board = s.id.startsWith('board')
    const f = (fx[s.id] = { tag: label(s.title) })
    if (board || pot) {
      f.items = {}
      for (const id of board ? ingredients : dishes) {
        if (board) f.items[id] = pack(food(scene, 'c' + id, s.x, 1.23, 0, 1.24))
        else
          f.items[id] = cyl(
            scene,
            { t: 0xf9471b, m: 0xfbba66, p: 0xffab13, x: 0xfe6e46 }[id],
            s.x,
            1.874,
            s.z,
            0.522,
            0.018,
          )
      }
      if (board) {
        f.raw = {}
        for (const k of ingredients)
          f.raw[k] = pack(food(scene, k, s.x, 1.21, 0, 0.9))
        const blade = (f.blade = group(scene))
        box(blade, 0xd8edf0, 0, 0, -0.145, 0.21, 0.045, 0.505)
        box(blade, 0x29384b, -0.057, 0, 0.213, 0.112, 0.091, 0.34)
        pack(blade)
        f.progress = label('<i></i>', 'chop-progress')
      }
      if (pot) {
        f.portions = {}
        for (const k of ['t', 'm'])
          f.portions[k] = pack(food(scene, 'c' + k, s.x, 1.855, s.z, 1.04))
        f.steam = [0, 1, 2, 3].map(() =>
          ball(scene, 0xfffaf0, s.x, 2, s.z, 0.09),
        )
      }
    }
  }
  const v = new T.Vector3()
  function locate(el, x, y, z) {
    v.set(x, y, z).project(cam)
    el.style.left = (v.x + 1) * 50 + '%'
    el.style.top = (1 - v.y) * 50 + '%'
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6, 2300 / innerWidth))
    renderer.setSize(innerWidth, innerHeight)
    const dz = -1.18
    cam.position.set(0, 22, dz + 20)
    cam.lookAt(0, 0, dz)
    cam.updateMatrixWorld()
    frameKitchen()
  }
  // Allow room for the recipe, then ease the island back to centre.
  // Only the projection changes here. Keep the same WebGL drawing buffer.
  function frameKitchen() {
    const w = innerWidth,
      h = innerHeight
    const height = (h - Math.min(h * 0.275, 209)) / 11.27
    const base = Math.min(w / 20.4, height)
    const lesson = Math.min(w / 22.65, height)
    const blend = recipePage * recipePage * (3 - 2 * recipePage)
    const unit = base + blend * (lesson - base)
    const offset = blend * Math.max(0, 9.38 - (w * 0.35) / lesson)
    cam.left = -w / unit / 2 - offset
    cam.right = w / unit / 2 - offset
    cam.top = h / unit / 2
    cam.bottom = -cam.top
    cam.updateProjectionMatrix()
    document.documentElement.style.setProperty('--u', unit + 'px')
    layout()
  }
  function layout() {
    if (!room) return
    for (const s of Object.values(room.stations)) {
      const x = s.x
      const y =
        s.id === 'hatch'
          ? 2.94
          : s.id === 'bin'
            ? 1.25
            : s.id.startsWith('board')
              ? 1.21
              : 1.96
      if (fx[s.id].progress) locate(fx[s.id].progress, x, 1.4, -0.76)
      locate(
        fx[s.id].tag,
        x,
        y,
        s.z -
          (s.id.startsWith('board') ? 0.45 : s.id === 'hatch' ? 0.31 : 0.38),
      )
    }
  }
  window.addEventListener('resize', resize)
  resize()
  // Compile and stage the two destinations in short idle slices. Nothing
  // here changes the live scene, simulates gameplay or switches the camera.
  draw.prepare = (preview) => [
    () => landing.prepare(renderer),
    () => {
      if (!room && ocean.reef.image) renderer.initTexture(ocean.reef)
    },
    () => {
      if (!room) ocean(0, preview.level)
    },
    ...Object.values(preview.stations).map((s) => () => {
      if (!room && !fx[s.id]) buildStation(s)
    }),
    () => {
      if (!room) renderer.compileAsync(scene, cam)
    },
  ]
  return draw
  function draw(g, t, dt, target, tilt, title = false, poses, step) {
    if (title) {
      return landing(renderer, rigs, actors, t, dt, title, g, wardrobe)
    }
    if (room !== g || rigs.parent !== scene) {
      scene.add(rigs)
      rigs.scale.setScalar(1)
      rigs.position.y = 0
      setRoom(g)
    }
    if (!g.learning && recipePage > 0) {
      recipePage = Math.max(0, recipePage - dt * 1.65)
      frameKitchen()
    }
    const [p, yier, bubu] = poses
    for (const b of g.bears) {
      if (b.showOff > 0) b.showOff = Math.max(0, b.showOff - dt)
      if (b.heartTime > 0) b.heartTime = Math.max(0, b.heartTime - dt)
    }
    actors[0](p, t, dt, tilt)
    actors[1](yier, t, dt, tilt)
    actors[2](bubu, t, dt, tilt)
    mark.position.set(p.x, 0, p.z)
    poses.forEach((a, i) => shadows[i].position.set(a.x, 0.018, a.z))
    locate(pointer, p.x, 2.94 + 0.6 * tilt + Math.sin(t * 4) * 0.066, p.z)
    if (step && step.target !== target) target = null
    pointer.hidden =
      !!target ||
      !!g.player.cutting ||
      g.level.time - g.left > 3 ||
      !!step?.index
    trail(p, step?.path, t)
    const next = step ? step.target : suggestion(g)
    cue.hidden = !next || next === target || !!step?.waiting
    if (!cue.hidden) {
      if (next.id === 'hatch') locate(cue, next.x, 0.98, next.z + 0.38)
      else
        locate(
          cue,
          next.x,
          next.id.startsWith('board') ? 1.9 : 2.684,
          next.z - 0.45,
        )
    }
    for (const [i, b] of g.bears.entries()) {
      const el = bubbles[i]
      // There is a single voice track. Only its current words go over a head.
      el.hidden = !b.spoken
      if (!b.spoken) continue
      if (el.textContent !== b.spoken) el.textContent = b.spoken
      const tall = ['dream', 'winter', 'star', 'noel'].includes(b.look)
      locate(
        el,
        poses[i + 1].x,
        2.94 + 0.35 * tilt + (tall ? 0.48 : 0),
        poses[i + 1].z,
      )
      el.style.top = Math.max(parseFloat(el.style.top), 16.5) + '%'
    }
    focus.hidden = !target || !!p.cutting
    if (target) {
      locate(focus, target.x, 1.05, target.z)
      focus.style.width = (target.id === 'hatch' ? 3.58 : 1.72) + 'em'
    }
    for (const s of Object.values(g.stations)) {
      const f = fx[s.id]
      if (f.blade) {
        const u = 1 - s.timer / chopSeconds
        for (const k in f.raw) f.raw[k].visible = !!s.chef && s.item === k
        f.progress.hidden = !s.chef
        if (s.chef) f.progress.firstChild.style.width = u * 100 + '%'
        f.blade.position.set(
          s.x + (s.chef ? 0.24 - u * 0.44 : 0.592),
          s.chef ? 1.34 + 0.53 * Math.abs(Math.sin(u * 4 * Math.PI)) : 1.238,
          s.chef ? 0.136 : 0.024,
        )
        f.blade.rotation.set(0, s.chef ? 0.16 : -0.34, s.chef ? -1.53 : 0)
      }
      const bear = owner(g, s.id)
      const active = target === s
      const visible =
        !s.chef &&
        (active ||
          step?.target === s ||
          s.item ||
          s.mixed ||
          (s.id.length === 1 && !p.hand && !g.byChef.player) ||
          (s.id === 'bin' && p.hand && g.handAge > 7))
      f.tag.hidden = !visible
      if (visible) {
        const time = s.timer ? Math.ceil(s.timer) + ' 秒' : ''
        let text =
          time ||
          (s.item ? (s.id.startsWith('pot') ? '盛汤' : '取菜') : s.title)
        if (s.mixed && !s.item)
          text = s.base ? '缺' + names['c' + otherHalf(s.base)] : '双鲜专锅'
        if (s.item && !s.chef && !s.timer)
          text = f.blade ? names[s.item] : names[s.item] + ' ✓'
        if (s.keep && s.item) text = '留给你'
        else if (bear && (s.item || active)) {
          const job = bear.job
          if (f.blade)
            text =
              bear.name + (s.item ? '取菜' : '切' + names[job.part || job.kind])
          else if (!s.mixed || s.item)
            text = bear.name + (job.type === 'cook' || !s.item ? '煮' : '送')
        }
        if (time && time !== text) text += ' · ' + time
        if (f.tag.textContent !== text) f.tag.textContent = text
        f.tag.classList.toggle('active', active)
        f.tag.classList.toggle('done', !!s.item && !s.timer)
      }
      if (f.items)
        for (const k in f.items)
          f.items[k].visible = !s.chef && s.item.endsWith(k)
      if (f.portions)
        for (const k in f.portions) f.portions[k].visible = s.base === k
      if (f.steam)
        f.steam.forEach((m, i) => {
          const q = (t * 0.82 + i * 0.25) % 1
          m.visible = !!s.item
          m.position.set(
            s.x + Math.sin(i * 16 + t) * 0.29,
            1.95 + q * 0.94,
            s.z + 0.12,
          )
          m.scale.setScalar(0.13 * Math.sin(q * Math.PI))
        })
    }
    visitor(g, t, dt)
    customer(g, t)
    restaurant.update(t)
    ocean(t, g.level)
    renderer.render(scene, cam)
  }
}

function lightScene(scene) {
  const sun = new T.DirectionalLight(0xffeedb, 1.83)
  sun.position.set(-6, 12, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -11,
    right: 11,
    bottom: -11,
    top: 11,
    near: 0.1,
    far: 34,
  })
  sun.shadow.normalBias = 0.022
  sun.shadow.bias = -0.00032
  scene.add(new T.HemisphereLight(0xfff8ed, 0xffd8e9, 1.8), sun)
  const fill = new T.DirectionalLight(0xdff7ff, 0.64)
  fill.position.set(5, 4, -5)
  scene.add(fill)
  return sun
}

// Build once on first use. Same camera pitch, lighting, models and walk cycle as the game.
export function setupPreview(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setSize(1080, 450, false)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-3.48, 3.48, 1.45, -1.45, 0.1, 88)
  camera.position.set(0, 22, 20)
  camera.lookAt(0, 0, 0)
  lightScene(scene)
  const actors = [1, 0, 2].map((type, i) => {
    const a = {
      x: (i - 1) * 2.15,
      z: 1.3,
      a: 0,
      hand: '',
      moving: true,
      step: 0,
      cutting: 0,
    }
    const shadow = ball(scene, 0xa58756, a.x, 0.008, a.z, 0.66, 0.01, 0.235)
    shadow.material = new T.MeshBasicMaterial({
      color: 0x916541,
      transparent: true,
      opacity: 0.29,
    })
    return { a, update: character(scene, type) }
  })
  return (time, tilt, speaker) => {
    actors.forEach(({ a, update }, i) => {
      a.step = time * 6 + i * 1.2
      a.jaw = !speaker
        ? null
        : speaker.id === (i === 0 ? 'yier' : 'bubu')
          ? speaker.jaw
          : 0
      update(a, time, 1 / 60, tilt)
    })
    renderer.render(scene, camera)
  }
}
