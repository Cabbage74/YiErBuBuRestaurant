import { objective, contribution } from './levels.js'

// Compose from a fresh render of the crew, never from the desktop or chat.
// This also keeps recognition text, names from storage and the mic out.
export async function postcard(g, photo, core) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')
  const ink = '#573122',
    green = '#0d716b',
    paper = '#fff7df'
  function rect(x, y, w, h, r, color, edge = false) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
    if (edge) {
      ctx.strokeStyle = ink
      ctx.lineWidth = 6
      ctx.stroke()
    }
  }
  function text(value, x, y, size, color = ink, align = 'center') {
    ctx.textAlign = align
    ctx.fillStyle = color
    ctx.font =
      '900 ' +
      size +
      'px "Yuanti SC","PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillText(value, x, y)
  }
  function award(x, y, r, lit) {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        d = i % 2 ? 0.54 * r : r
      ctx.lineTo(x + d * Math.sin(a), y - d * Math.cos(a))
    }
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.lineWidth = 6
    ctx.fillStyle = lit ? '#ffbf27' : '#ecd8b4'
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.stroke()
  }
  ctx.fillStyle = g.level.color
  ctx.fillRect(0, 0, 1080, 1350)
  for (let i = 0; i < 50; i++)
    for (let j = 0; j < 60; j++) {
      ctx.fillStyle = '#ffffff27'
      ctx.fillRect(24 * i + (j % 2) * 12, 24 * j, 5, 5)
    }
  rect(38, 48, 1004, 1272, 45, ink)
  rect(38, 34, 1004, 1272, 45, paper, true)
  text('一二布布餐厅', 540, 135, 78)
  text('海 湾 汤 屋　·　' + g.level.name, 540, 200, 35, green)
  // Hand-stamped paw and three waves from the port.
  ctx.save()
  ctx.translate(921, 142)
  ctx.rotate(-0.23)
  ctx.strokeStyle = ctx.fillStyle = '#be4e34'
  ctx.globalAlpha = 0.86
  ctx.lineWidth = 5
  for (const r of [55, 66]) {
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, 2 * Math.PI)
    ctx.stroke()
  }
  for (const [x, y, r] of [
    [0, 13, 22],
    [-26, -9, 8],
    [0, -23, 9],
    [26, -9, 8],
  ]) {
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * 0.85, 0, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.lineWidth = 4
  for (const y of [-11, 2, 15]) {
    ctx.beginPath()
    ctx.moveTo(-133, y)
    ctx.bezierCurveTo(-104, y - 17, -88, y + 11, -56, y)
    ctx.stroke()
  }
  ctx.restore()
  ctx.save()
  rect(76, 238, 928, 670, 27, '#60dbd0')
  ctx.clip()
  ctx.drawImage(photo, 0, 0, photo.width, photo.height, 76, 238, 928, 670)
  ctx.restore()
  ctx.strokeStyle = ink
  ctx.lineWidth = 6
  ctx.stroke()
  const { stars } = objective(g.level, g)
  if (g.level.stars) {
    for (let i = 0; i < 3; i++)
      award(440 + i * 100, i === 1 ? 905 : 915, i === 1 ? 53 : 44, i < stars)
  }
  text(g.score + ' 分', 540, 1058, 97, green)
  const counts = g.level.stars
    ? [
        '送出 ' + g.served + ' 碗',
        '最高 ' + g.bestCombo + ' 连送',
        '加急 ' + g.expressCount + ' 单',
      ]
    : ['自由营业', '送出 ' + g.served + ' 碗', '三分钟']
  text(counts.join('　·　'), 540, 1135, 40)
  ctx.setLineDash([14, 11])
  ctx.beginPath()
  ctx.moveTo(105, 1177)
  ctx.lineTo(975, 1177)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#ca9554'
  ctx.stroke()
  for (const [i, k] of ['yier', 'player', 'bubu'].entries())
    text(contribution(g, k, '我'), 215 + 325 * i, 1254, 34)
  return savePhoto(
    canvas,
    core,
    g.level.name + '-' + g.score + '分',
    '已生成明信片',
  )
}

export async function savePhoto(canvas, core, name, success = '已保存头像') {
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) throw Error('PNG unavailable')
  if (core) {
    await core.invoke('save_postcard', new Uint8Array(await blob.arrayBuffer()))
    return '已存到「下载」'
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = '一二布布餐厅-' + name + '.png'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 15000)
  return success
}
