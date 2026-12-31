# cursor-xd-pet-bridge

Cursor Agent → xd 桌宠：跑任务时换脸提醒（**不代批**）。

属于系列仓库 [xd_plugin](https://github.com/3046649168/xd_plugin)。

## 现在有什么

| 时机 | 桌宠状态 |
|------|----------|
| 写文件等弹出「运行/跳过」 | `waiting`（提醒） |
| 点运行后 / 读文件 / Shell | `running` |
| 工具失败 | `error`（短暂） |
| 本轮 Agent 结束 | `done`（短暂）→ 回待命 |
| 会话结束 | `idle` |

批准请在 Cursor 自己的界面点；桌宠只换脸 / 提示音。

## 怎么装

1. 双击 `一键安装.cmd`（默认 `deviceUrl=http://192.168.10.250`，与 DSH 相同）
2. 重开 Cursor
3. 桌宠控制台 → **AI助手联动** → 打开开关

安装位置：

- `%USERPROFILE%\.cursor\xd-pet-bridge`
- `%USERPROFILE%\.cursor\hooks.json`
- `%USERPROFILE%\.cursor\xd-pet-bridge.json`
- 日志：`%USERPROFILE%\.cursor\xd-pet-bridge.log`

换 IP：改配置里的 `deviceUrl`，或安装时 `一键安装.cmd http://192.168.x.x`。
