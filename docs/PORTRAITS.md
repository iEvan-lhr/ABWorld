# 扩展洛阳角色

角色档案保存五官数值、发型、衣装和衣色的 ID。试衣间、AI 描述、账号 API 和联机玩家使用同一份 v1 档案。每个客户端根据自己的显示精度生成角色网格。

## 加一款鼻型

打开 `backend/character/portrait-v1.json` 的 `shapeChoices.noseShape`。已有的「窄梁微翘」组合了三项滑杆。

```json
{ "name": "窄梁微翘", "weights": { "bridgeWidth": -0.22, "tipRotation": 0.22, "tipDepth": 0.12 } }
```

在数组末尾追加新样式，保留已有条目的下标。权重可以叠加玩家手调的数值，也会进入 AI 外观生成的比例计算。重新构建前后端后，新条目会出现在编辑器和 AI 选项中，Go 也会接受这个 ID。复用已有滑杆的样式直接使用现有模型包。

## 加一个能独立雕刻的部位

在同一文件的 `regions` 中给相应区域加一个稳定的英文 ID。`label` 是界面和 AI 看到的名称。`reach` 与 `neutral` 控制自然生成的范围和起始值。手动雕刻保留 −1 至 1 的范围。历史 v1 档案中缺少的滑杆读为 0。

「人中起伏」使用 `mouth/mouth-philtrum-volume` 的 `decr` 和 `incr` 两个目标。「眼睑褶皱」使用 `eyes/$-eye-eyefold` 的 `concave` 和 `convex` 两个目标，`$` 展开为左右眼。`gain` 调节美术强度。新目标加入配置后，运行下方烘焙命令更新两档模型包。

项目自制的位移可以放在 `backend/character/local/`。例如 `stem` 为 `local/cheek-crease`，正负方向分别为 `incr`、`decr` 时，对应 `cheek-crease-incr.target`、`cheek-crease-decr.target`。每行记录 HM08 原始顶点编号和三个顶点位移，采用上游网格的坐标和单位。每个新增的 GPU 材质参数还需要在 `portrait-surface.ts` 中实现相应的着色效果。

## 重新烘焙头模

仓库中的成品支持直接运行。修改网格或目标时，从工程目录安装锁定的 pnpm 依赖，并准备 Python 3、Pillow 和下列美术源文件。

- `base.obj` 来自 MakeHuman 的 `makehuman/data/3dobjs/`，版本固定为 `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`。烘焙工具会校验基模和上游目标文件。
- 两张肤质底图和一张眉毛图来自 CC0 的 MakeHuman system assets 包。文件名和许可见 `NOTICE.md`。

```sh
python tools/bake-portrait.py CACHE_DIR base.obj young_lightskinned_female_diffuse3.png middleage_lightskinned_male_diffuse2.png eyebrow001.png
pnpm test
pnpm test:backend
pnpm build
```

工具把 HM08 的头部和眼球装到洛阳原有骨骼上，并为近景和联机模型分别重建顶点索引。每条稀疏位移保存为小端序的一个 `uint16` 顶点号和三个 `int16` 分量，位移精度是 0.001 个绑定姿态厘米。新模型位于 `public/洛阳漫游资源/people/player.js` 和 `people-low/player.js`。`portrait/` 存放贴图，`images/portrait-*.js` 提供离线浏览器使用的同一套贴图。

两档模型都从各自的静止姿态开始计算。`portrait-morph.ts` 读取目标、累加权重并统一 UV 接缝法线。材质纹理使用原始 UV，因此调整唇宽、眼睑或下颌时，表面细节会随网格移动。资源包格式由 `morphVersion` 管理，账号数据格式由 `saveVersion` 管理。变更已有参数语义或样式编号时需要考虑历史档案的迁移。

## 扩展衣橱

`backend/character/wardrobe-v1.json` 管理发型、裁片参数、染色和整套搭配。现有裁法可以直接组合。新发型和新裁法的几何实现分别位于 `hair-mesh.ts`、`clothing-mesh.ts`。在 `public/洛阳漫游资源/wardrobe/` 添加与新下标对应的试穿图。编辑器、AI 选项和服务端许可的样式范围都从目录读取。
