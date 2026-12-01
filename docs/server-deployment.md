# 服务器自动部署

`Deploy server` 在 push main 或 main 上手动触发时运行，与原 GitHub Pages 工作流独立。构建、测试与检查全部在 GitHub Actions 完成；构建失败不会进入部署 job。官方 Actions 固定提交 SHA，同站并发组不取消正在执行的发布。

站点：https://art.halfbvg.com/ 。服务器 `47.100.48.222` 使用 `deploy-art` 受限 SSH 用户。仓库 Secret `SERVER_DEPLOY_SSH_KEY` 只注入发布步骤。不要把私钥写入仓库、构建产物或日志；轮换公钥时保持服务器 root 所有权及 restrict/强制命令。

产物仅含 `public/` 普通静态文件、`index.html` 和 `__deployment.json`。打包脚本拒绝隐藏文件、链接、非静态文件并校验大小。上传前再次核对构建 job 传来的 SHA256。SSH 使用经阿里云命令助手核验的固定主机公钥，开启严格主机检查；发送 `deploy <commit> <run_number> <run_attempt> <sha256>` 和 tar.gz 标准输入。

服务器既有接收器负责验证仓库及版本、拒绝旧运行、原子切换 `/opt/halfbvg-art/current`、检查 HTTPS 首页和版本标记，失败回退。线上静态根目录为 `current/public/`。它不会执行归档中的脚本。Caddy、HTTPS、DNS 与接收器配置保持不变。

验收必须看 Actions 的 deploy job 成功，并核对 https://art.halfbvg.com/__deployment.json 中 commit 等于 main SHA。`verify` 只检查上传/解包，不能代表部署完成。重跑同一提交使用新的 run_attempt；不要手动伪造较大的 run_number，否则会阻止后续正常发布。

2026-11-30 核验：OSS current `ce474e28bf181072bfe4` 含 41 条 `-\d{8}-batch-\d+$` 内部入库批次，`content:check:app` 必须阻止发布。本机较早的清理产物 `51105e4aff5bdbd397d2` 只有 17,108 件作品，不能覆盖当前 18,029 件作品。内容维护者需以最新内容为基础，仅移除 topics 中的入库批次记录，保留作品、图片及正式专题；按现有发布流程生成、校验并发布新的内容版本。随后重跑 main 上失败的 Deploy server 工作流。此部署变更不写 OSS。

GitHub Pages 与服务器版均上报 `https://stats.halfbvg.com/script.js`，共用名画站点 ID `0d9f3553-fa2f-4e31-805a-169754b0375e`。Pages 的 `.env` 白名单为 `anonbug.github.io`，服务器工作流覆盖为 `art.halfbvg.com`；后台可按 hostname 区分。
