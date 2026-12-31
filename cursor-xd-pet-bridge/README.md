# cursor-xd-pet-bridge

Cursor Agent → xd 桌宠：跑任务时换脸提醒（**不代批**）。

属于系列仓库 [xd_plugin](https://github.com/3046649168/xd_plugin)。

## 现在有什么

| 时机 | 桌宠状态 |
|------|----------|
| 用工具 / 跑 Shell | `running` |
| 工具失败 | `error`（短暂） |
| 本轮 Agent 结束 | `done`（短暂）→ 回待命 |
| 会话结束 | `idle` |

批准请在 Cursor 自己的界面点；桌宠只换脸 / 提示音。

## 先网页试水（不用烧录）

1. 双击 `一键Mock.cmd`
2. **重开 Cursor**（或看 Settings → Hooks）
3. 让 Agent 读个文件 / 跑条命令，看网页脸变「运行中」→「完成」

## 怎么装（真机）

1. 双击 `一键安装.cmd`（默认 `deviceUrl=http://192.168.10.250`，与 DSH 相同）
2. 重开 Cursor
3. 桌宠控制台 → **AI助手联动** → 打开开关

安装位置：

- `%USERPROFILE%\.cursor\xd-pet-bridge`
- `%USERPROFILE%\.cursor\hooks.json`
- `%USERPROFILE%\.cursor\xd-pet-bridge.json`
- 日志：`%USERPROFILE%\.cursor\xd-pet-bridge.log`

换 IP：改配置里的 `deviceUrl`，或安装时 `一键安装.cmd http://192.168.x.x`。
