# 客户端

浏览器里的 Three.js 场景，固定斜俯视正交相机。地图、角色、食材和锅都是几何模型，提示牌通过世界坐标投影到页面。没有服务器。

| 改动 | 源文件 |
| --- | --- |
| 初始状态、工位、碰撞、菜谱、得分、队友 | [logic.js](../../game/logic.js) |
| 键盘、音效、订单、弹窗、帧循环 | [main.js](../../game/main.js) |
| 角度偏好、预览控制和快捷对比 | [settings.js](../../game/settings.js) |
| 摄像机、灯光、提示、蒸汽、角色预览 | [view.js](../../game/view.js) |
| 地图和水面 | [island.js](../../game/island.js) |
| 角色造型、动作 | [characters.js](../../game/characters.js) |
| 几何体、食材和合批 | [shapes.js](../../game/shapes.js) |
| 页面和外观 | [HTML](../../index.html) · [样式](../../style.css) |
| 离线导出 | [build.js](../../tools/build.js) |

工位的实际模型坐标与交互坐标分别在 island.js 与 logic.js 中，改地图时两处一起核对。测试可直接调用逻辑层，不需要浏览器。
