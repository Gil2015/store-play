# 酒馆战棋速查维护指南

项目是 React、TypeScript 和 Vite 构建的静态单页应用。运行 `npm ci` 安装依赖，`npm run dev` 本地预览。运行 `npm run build` 后，将整个 `dist/` 同步到静态站点。构建直接使用项目内的卡图。

## 阵容资料

- 应用读取 `src/data/37.2.json`。参考截图存放在 `resources/`。新增阵容时核对同补丁的中文名、星级、卡牌 ID 和种族，保留作者名作为资料记录。打法区域展示说明和可用的原帖地址。
- 每张卡在 `cards` 中按区分大小写的 `id` 记录一次，效果和数值使用同补丁的 `text`、`attack`、`health` 和 `cost` 字段。同一张牌改名或调整星级时只改一条记录，阵容通过 `cardIds` 引用。同一阵容实际用了两张同卡时，可以重复引用。单卡频次按阵容去重。 [HearthstoneJSON 卡牌资料](https://hearthstonejson.com/docs/cards.html)
- 每套阵容使用稳定的 `lineups[].id`，取值为 `001` 至 `999` 的三位数字字符串，界面显示此编号。改标题或配牌时沿用原 ID。删除阵容时从 `lineups` 移除整条记录，保留其余编号并将已删除的编号留空。删除单卡前先移除或替换所有 `cardIds` 引用，随后可删除同 ID 的图片。
- 阵容的 `tribeIds` 用于展示标签。单卡的 `tribeIds` 默认也决定入池条件，双种族满足其中一个即可。牌面种族与实际入池种族有差别时用 `poolTribeIds` 覆盖。内置资料保留原图顺序，界面将随从按星级降序展示，同星沿用原顺序，法术排在随从后面。
- `schemaVersion` 是 JSON 格式版本，`patch` 是游戏补丁。直接修改资料文件并重新构建即可发布新版资料。

## 卡图

- `src/assets/cards/<cardId>.webp` 是卡牌原画的本地副本。阵容、卡牌详情和单卡频次共用这一个路径。新增的卡如果暂时没有本地图，则按同一 ID 加载线上卡图，图片加载失败时继续显示中文资料。 [HearthstoneJSON 卡图](https://hearthstonejson.com/docs/images.html)
- `npm run images` 根据资料按 ID 下载缺图并压缩为最长边 192 像素的 WebP。用 `npm run images -- set BG_LOE_077 /path/to/card.png` 压缩自己的图片并替换同 ID 文件。图片工具依赖 Python 3、带 WebP 支持的 Pillow，以及下载时使用的 `curl`。构建和部署使用已生成的文件。改用新补丁资料文件时同步更新应用入口和图片工具读取的数据文件。

## 验证

- 更新资料或交互后运行 `npm run build`。在浏览器检查本局种族的「全部」选项、单卡多选只展示同时包含所选卡的阵容、清除勾选、星级排序和手机页签。
- 验证阵容中可点击卡牌查看中文效果和数值，检查卡图请求优先命中本地。
