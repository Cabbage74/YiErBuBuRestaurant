// A seat at the serving window. The diner reacts to the bowl that was
// actually delivered, then makes room for the next visitor.
import { ball, box, cyl, food, group, pack, ring } from './shapes.js'
import { levels, dishes } from './levels.js'
const dark = 0x341f22,
  cream = 0xfff2dc,
  apricot = 0xf28535,
  rose = 0xff7975
function diner(p, kind) {
  const bunny = kind === 1,
    chick = kind === 2,
    panda = kind === 3
  const fur = [0xffe2b5, 0xfff8eb, 0xffca35, 0xcb5826][kind]
  const jersey = [0x167887, 0xf36265, 0x3170bb, 0x60aca2][kind]
  const g = group(p)
  ball(g, jersey, 0, 0.17, 0, 0.507, 0.435, 0.37)
  ball(g, cream, 0, 0.208, 0.19, 0.331, 0.314, 0.193)
  ring(g, jersey, 0, 0.353, 0, 0.41, 0.059)
  const head = group(g, 0, 0.765, 0.074)
  head.rotation.x = -0.53
  ball(head, fur, 0, 0, 0, 0.618, 0.552, 0.498)
  for (const s of [-1, 1]) {
    if (bunny) {
      ball(head, fur, s * 0.24, 0.521, 0, 0.162, 0.431, 0.145).rotation.z =
        -s * 0.25
      ball(
        head,
        0xff9394,
        s * 0.252,
        0.611,
        0.073,
        0.096,
        0.294,
        0.085,
      ).rotation.z = -s * 0.26
    } else if (chick) {
      ball(head, 0xff9f2b, s * 0.061, 0.499, 0, 0.081, 0.19, 0.073).rotation.z =
        -s * 0.41
    } else if (panda) {
      ball(head, cream, s * 0.391, 0.373, 0, 0.22, 0.211, 0.164)
      ball(head, dark, s * 0.391, 0.401, 0.06, 0.137, 0.143, 0.134)
      ball(
        head,
        cream,
        s * 0.371,
        -0.159,
        0.287,
        0.186,
        0.146,
        0.118,
      ).rotation.z = s * 0.37
      ball(head, 0x793526, s * 0.266, -0.038, 0.382, 0.157, 0.148, 0.073)
      ball(
        head,
        cream,
        s * 0.295,
        0.124,
        0.39,
        0.105,
        0.056,
        0.057,
      ).rotation.z = s * 0.16
    } else {
      const ear = cyl(head, apricot, s * 0.39, 0.417, 0, 0.052, 0.473, 0.244)
      ear.rotation.z = -s * 0.33
      ear.scale.z = 0.72
      const center = cyl(
        head,
        0xffb996,
        s * 0.396,
        0.455,
        0.049,
        0.012,
        0.257,
        0.144,
      )
      center.rotation.z = -s * 0.33
      center.scale.z = 0.707
      for (let j = 0; j < 2; j++)
        ball(
          head,
          apricot,
          s * 0.522,
          0.032 - j * 0.123,
          0.21,
          0.103,
          0.039,
          0.12,
        ).rotation.y = s * 0.75
    }
    const x = s * (panda ? 0.254 : 0.229)
    ball(head, dark, x, -0.003, 0.453, 0.057, 0.073, 0.047)
    ball(head, 0xfffced, x - 0.014, 0.023, 0.488, 0.019)
    ball(head, rose, s * 0.375, -0.125, 0.379, 0.086, 0.058, 0.028).rotation.y =
      s * 0.48
    if (!chick && !panda)
      ball(
        head,
        dark,
        s * 0.043,
        -0.114,
        0.482,
        0.031,
        0.068,
        0.028,
      ).rotation.z = s * 0.89
    ball(g, fur, s * 0.369, 0.123, 0.423, 0.14, 0.113, 0.189)
    if (!bunny && !chick)
      ball(g, cream, s * 0.361, 0.146, 0.513, 0.132, 0.096, 0.109)
  }
  if (chick) {
    ball(head, 0xef6923, 0, -0.101, 0.522, 0.158, 0.063, 0.112)
    ball(head, 0xff9a13, 0, -0.063, 0.549, 0.148, 0.061, 0.112)
  } else if (panda) {
    ball(head, cream, 0, -0.175, 0.43, 0.194, 0.156, 0.117)
    ball(head, dark, 0, -0.11, 0.557, 0.073, 0.051, 0.048)
  } else if (!bunny) {
    for (let i = -1; i <= 1; i++)
      ball(
        head,
        apricot,
        i * 0.125,
        0.384,
        0.306,
        0.057,
        0.147,
        0.111,
      ).rotation.x = -0.41
  } else {
    const flower = group(head, -0.337, 0.328, 0.291)
    for (let i = 0; i < 5; i++)
      ball(
        flower,
        0xff785a,
        0.091 * Math.sin(1.257 * i),
        0.093 * Math.cos(1.257 * i),
        0,
        0.069,
      )
    ball(flower, 0xffdb3d, 0, 0, 0.052, 0.057)
  }
  return pack(g)
}
export function guests(scene) {
  const bench = group(scene)
  const seat = group(bench)
  const visitors = [0, 1, 2, 3].map((i) => diner(seat, i))
  const bowl = group(bench)
  const soups = dishes.map((k) => pack(food(bowl, 's' + k, 0, 0, 0, 0.96)))
  const heart = group(bench)
  for (const sign of [-1, 1])
    ball(heart, 0xff3647, 0.074 * sign, 0, 0, 0.125, 0.207, 0.083).rotation.z =
      -sign * 0.694
  ball(heart, 0xffdedd, -0.133, 0.052, 0.058, 0.034)
  pack(heart)
  heart.children[0].material.emissive.setHex(0x5b0608)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  return (g, t) => {
    const side = g.level.mirror ? -1 : 1
    bench.position.set(side * 3.41, 1.076, -5.967)
    const elapsed = g.lastServed ? g.lastServed.left - g.left : Infinity
    const eating = elapsed < 1.74
    const index =
      (Math.max(0, levels.indexOf(g.level)) + g.served - Number(eating)) %
      visitors.length
    for (let i = 0; i < visitors.length; i++) visitors[i].visible = i === index
    const hop = eating
      ? Math.max(0, Math.sin(elapsed * 6.37)) *
        Math.max(0, 0.26 - elapsed * 0.157)
      : 0
    const leave = Math.max(0, 1 - Math.abs(elapsed - 1.74) / 0.366)
    const motion = reduced.matches ? 0 : 1
    seat.position.y =
      (hop - leave * leave * 1.17 + 0.022 * Math.sin(t * 3.86)) * motion
    seat.rotation.y = -side * (0.18 + 0.08 * Math.sin(t * 1.41))
    seat.rotation.z =
      (eating ? 0.083 : 0.046) * Math.sin(t * (eating ? 12 : 2.21)) * motion
    seat.rotation.x = eating
      ? Math.max(0, Math.sin((elapsed - 0.41) * 8)) * 0.156 * motion
      : 0
    bowl.visible = eating
    heart.visible = eating
    if (!eating) return
    const slide = (1 - Math.min(1, elapsed / 0.34)) ** 2
    bowl.position.set(
      -side * (0.075 + slide * 3.336),
      0.031 + 0.32 * Math.sin(slide * Math.PI),
      0.877 - 0.21 * slide,
    )
    for (let i = 0; i < soups.length; i++)
      soups[i].visible = dishes[i] === g.lastServed.kind
    bowl.scale.setScalar(Math.min(1, (1.74 - elapsed) * 4))
    heart.position.set(side * 0.852, 1.139 + 0.651 * elapsed, -0.04)
    heart.rotation.x = -0.65
    heart.rotation.z = side * 0.248
    heart.scale.setScalar(1.22 * Math.min(1, elapsed * 4, (1.74 - elapsed) * 3))
  }
}
