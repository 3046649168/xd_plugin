# cursor-xd-pet-bridge

Cursor Agent → xd 桌宠：跑任务时换脸（MVP）。

属于系列仓库 [xd_plugin](https://github.com/3046649168/xd_plugin)。

## 现在有什么

| 时机 | 桌宠状态 |
|------|----------|
| Agent 开始用工具 | `running` |
| Agent 要跑 Shell | `waiting` → 网页点批准/拒绝（真机摸头） |
| 工具失败 | `error`（短暂） |
| 本轮 Agent 结束 | `done`（短暂）→ 之后回待命 |
| 会话结束 | `idle` |

关掉 Shell 审批：配置里设 `"approveShell": false`。

## 先网页试水（不用烧录）

1. 双击 `一键Mock.cmd`（会写配置 `deviceUrl=http://127.0.0.1:18766` 并开网页）
2. **重开 Cursor**（若还没装过 hooks，脚本会顺带安装）
3. 让 Agent 读个文件 / 跑条命令，看网页上的脸是否变「运行中」→「完成」
4. 关掉 Mock 窗口即停服

网页也能点按钮自测换脸。

## 怎么装（真机）

1. 双击 `一键安装.cmd`（`deviceUrl=auto` 扫局域网桌宠）
2. **重开 Cursor**（或到 Settings → Hooks 看是否加载）
3. 桌宠控制台 → **AI助手联动** → 打开开关
4. 让 Cursor Agent 做点事（读文件、跑命令），看表情

安装位置：

- 运行副本：`%USERPROFILE%\.cursor\xd-pet-bridge`
- Hooks：`%USERPROFILE%\.cursor\hooks.json`
- 配置：`%USERPROFILE%\.cursor\xd-pet-bridge.json`
- 日志：`%USERPROFILE%\.cursor\xd-pet-bridge.log`
- 系列目录：`B:\xd_plugin\cursor-xd-pet-bridge`

电脑不用填 IP（`deviceUrl: auto` 会扫局域网）。也可改配置为 `http://192.168.x.x`。

## 手动关

把 `xd-pet-bridge.json` 里 `"enabled": false`，或从 `hooks.json` 删掉含 `xd-pet-bridge/hooks/xd-pet.mjs` 的条目。
