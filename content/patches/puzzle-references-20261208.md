# 拼图高清入口的四幅作品增量

新增《猫与鸟》《沉睡的吉普赛人》《摇篮》与芝加哥艺术博物馆藏《神奈川冲浪里》（1925.3245），以及卢梭、莫里索两个画家条目。其余作品、画家、专题、补充图目录与图像黑名单保持不变。北斋的洛杉矶郡艺术博物馆印本继续保留，两个印本不合并。

来源、逐图许可、媒体尺寸和哈希保存在同名 JSON。原图、预览、缩略图上传到内容哈希目录 `media/puzzle-reference/`；不覆盖旧图片。四幅作品都有原图备份、等比缩略图、预览与最高 3840 像素的展示图，不放大源图。

本地重放到刚读取的线上完整目录：

```sh
node scripts/apply-puzzle-reference-patch.mjs baseline/catalog.json candidate-catalog.json
```

该命令只生成新文件，不发布；已存在且内容不同的 ID 会停止，避免覆盖后续修改。随后按 `where-is-art-oss-maintenance` 的增量发布流程校验、构建不可变版本、核验远端资源，最后切换指针。不要用本地旧 `public/catalog.json` 覆盖线上目录。

本次发布基线：`51c147de39884db16987`；候选：`6d93534df40b01db369a`，作品从 20946 增至 20950，图像从 20272 增至 20276。旧指针保存在发布任务的 `baseline/current.json` 与 `release/previous-current.json`，回滚仅在仍为本次版本时进行。
