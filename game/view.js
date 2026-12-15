import * as T from 'three'
import { character } from './characters.js'
import { island, sea } from './island.js'
import { cyl, group, food, pack, ball, ring, box } from './shapes.js'
import { kitchen, chopSeconds, owner, names } from './logic.js'
export function setup() {
  const renderer = new T.WebGLRenderer({
    canvas: document.getElementById('kitchen'),
    antialias: true,
    alpha: false,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 88)
  lightScene(scene)
  const ocean = sea(scene)
  island(scene)
  const actors = [0, 1, 2].map((i) => character(scene, i))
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
  for (const s of kitchen) {
    const pot = s.id.startsWith('pot'),
      board = s.id.startsWith('board')
    const f = (fx[s.id] = { tag: label(s.title) })
    if (board || pot) {
      f.items = {}
      for (const id of ['m', 't']) {
        if (board) f.items[id] = pack(food(scene, 'c' + id, s.x, 1.23, 0, 1.24))
        else
          f.items[id] = cyl(
            scene,
            id === 't' ? 0xf9471b : 0xfbba66,
            s.x,
            1.874,
            s.z,
            0.522,
            0.018,
          )
      }
      if (board) {
        f.raw = {}
        for (const k of ['m', 't'])
          f.raw[k] = pack(food(scene, k, s.x, 1.21, 0, 0.9))
        const blade = (f.blade = group(scene))
        box(blade, 0xd8edf0, 0, 0, -0.145, 0.21, 0.045, 0.505)
        box(blade, 0x29384b, -0.057, 0, 0.213, 0.112, 0.091, 0.34)
        pack(blade)
        f.progress = label('<i></i>', 'chop-progress')
      }
      if (pot)
        f.steam = [0, 1, 2, 3].map(() =>
          ball(scene, 0xfffaf0, s.x, 2, s.z, 0.09),
        )
    }
  }
  const v = new T.Vector3()
  function locate(el, x, y, z) {
    v.set(x, y, z).project(cam)
    el.style.left = (v.x + 1) * 50 + '%'
    el.style.top = (1 - v.y) * 50 + '%'
  }
  function resize() {
    const w = innerWidth,
      h = innerHeight
    const room = h - Math.min(h * 0.25, 160)
    const unit = Math.min(w / 20.4, room / 11.27)
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6, 2300 / w))
    renderer.setSize(w, h)
    const dz = -0.96
    cam.position.set(0, 22, dz + 20)
    cam.lookAt(0, 0, dz)
    cam.left = -w / unit / 2
    cam.right = -cam.left
    cam.top = h / unit / 2
    cam.bottom = -cam.top
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    document.documentElement.style.setProperty('--u', unit + 'px')
    for (const s of kitchen) {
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
  return function draw(g, t, dt, target, tilt) {
    const p = g.player
    actors[0](p, t, dt, tilt)
    actors[1](g.yier, t, dt, tilt)
    actors[2](g.bubu, t, dt, tilt)
    mark.position.set(p.x, 0, p.z)
    ;[p, g.yier, g.bubu].forEach((a, i) =>
      shadows[i].position.set(a.x, 0.018, a.z),
    )
    locate(pointer, p.x, 2.94 + 0.6 * tilt + Math.sin(t * 4) * 0.066, p.z)
    pointer.hidden = !!target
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
        f.tag.hidden = !!s.chef
        f.progress.firstChild.style.width = u * 100 + '%'
        f.blade.position.set(
          s.x + (s.chef ? 0.24 - u * 0.44 : 0.592),
          s.chef ? 1.34 + 0.53 * Math.abs(Math.sin(u * 4 * Math.PI)) : 1.238,
          s.chef ? 0.136 : 0.024,
        )
        f.blade.rotation.set(0, s.chef ? 0.16 : -0.34, s.chef ? -1.53 : 0)
      }
      const bear = owner(g, s.id)
      const time = s.timer ? Math.ceil(s.timer) + ' 秒' : ''
      let text =
        time || (s.item ? (s.id.startsWith('pot') ? '盛汤' : '取菜') : s.title)
      if (s.keep && s.item) text = '留给你'
      else if (bear) {
        const job = bear.job
        if (f.blade)
          text = bear.name + (s.item ? '取菜' : '切' + names[job.kind])
        else text = bear.name + (job.type === 'cook' || !s.item ? '煮' : '送')
      }
      if (time && time !== text) text += ' · ' + time
      if (f.tag.textContent !== text) f.tag.textContent = text
      f.tag.classList.toggle('active', target === s)
      f.tag.classList.toggle('done', !!s.item && !s.timer)
      if (f.items)
        for (const k in f.items)
          f.items[k].visible = !s.chef && s.item.endsWith(k)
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
    ocean(t)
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
  return (time, tilt) => {
    actors.forEach(({ a, update }, i) => {
      a.step = time * 6 + i * 1.2
      update(a, time, 1 / 60, tilt)
    })
    renderer.render(scene, camera)
  }
}
