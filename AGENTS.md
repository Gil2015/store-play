# 酒馆战棋速查维护指南

项目是 React、TypeScript 和 Vite 构建的静态单页应用。运行 `npm ci` 安装依赖，`npm run dev` 本地预览。运行 `npm run build` 后，将整个 `dist/` 同步到静态站点。构建直接使用项目内的卡图。

## 阵容资料

- `src/data/37.2.json` 是当前内置资料。参考截图存放在 `resources/`。新增阵容时核对同补丁的中文名、星级、卡牌 ID 和种族，保留作者名、可用的原帖地址和必要的站位说明。
- 每张卡在 `cards` 中按区分大小写的 `id` 记录一次。优先使用 [HearthstoneJSON](https://hearthstonejson.com/docs/cards.html) 的游戏卡牌 ID。同一张牌改名或调整星级时只改一条记录，阵容通过 `cardIds` 引用。同一阵容实际用了两张同卡时，可以重复引用。单卡频次按阵容去重。
- 每套阵容使用稳定的 `lineups[].id`，改标题或配牌时沿用原 ID。删除阵容时从 `lineups` 移除整条记录。删除单卡前先移除或替换所有 `cardIds` 引用，随后可删除同 ID 的图片。
- 阵容的 `tribeIds` 用于流派筛选。单卡的 `tribeIds` 默认也决定入池条件，双种族满足其中一个即可。牌面种族与实际入池种族有差别时用 `poolTribeIds` 覆盖。内置资料保留原图顺序，界面将随从按星级降序展示，同星沿用原顺序，法术排在随从后面。
- `schemaVersion` 是 JSON 格式版本，`patch` 是游戏补丁。同补丁导入按 ID 新增或更新。若要从手动维护的浏览器资料里删除条目，可以导出整库、修改 JSON、清空资料后重新导入。浏览器仍在使用内置资料时，部署后刷新会读到新版内置资料。曾手动导入或清空的资料可从「资料管理」选择「导入内置资料」预览更新。

## 卡图

- `src/assets/cards/<cardId>.webp` 是卡牌原画的本地副本。所有阵容和单卡频次共用这一个路径。新导入的卡如果暂时没有本地图，则按同一 ID 使用 [HearthstoneJSON 卡图](https://hearthstonejson.com/docs/images.html)，图片加载失败时继续显示中文资料。
- `npm run images` 根据资料按 ID 下载缺图并压缩为最长边 192 像素的 WebP。用 `npm run images -- set BG_LOE_077 /path/to/card.png` 压缩自己的图片并替换同 ID 文件。图片工具依赖 Python 3、带 WebP 支持的 Pillow，以及下载时使用的 `curl`。构建和部署使用已生成的文件。改用新补丁资料文件时同步更新应用入口和图片工具读取的数据文件。

## 验证

- 更新资料或交互后运行 `npm run build`。在浏览器检查两层筛选、单卡频次、星级排序和手机页签。
- 更新内置资料后验证已有浏览器资料的升级路径。检查卡图请求优先命中本地，确认手动导入和清空状态可以跨刷新保留。
