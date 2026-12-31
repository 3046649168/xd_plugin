# dsh-xd-pet-bridge

DeepSeek Harness → xd 桌宠：跑任务换脸；等待审批时桌宠提醒（批准仍在电脑弹窗）。

## 用户怎么用

1. 双击 `一键安装.cmd`（窗口会显示步骤 1/4 … 4/4，看到「全部完成」再关）
2. **完全退出并重开** DeepSeek Harness
3. 桌宠连同一 Wi‑Fi → 控制台 **设置 → AI助手联动** → **打开「启用」**

桌宠端默认是**关**的；拨开关后写入 NVS，重启也还开着，直到你再关掉。  
默认连 `http://192.168.10.250`（与 Cursor 插件相同）。换 IP 可改 `cordis.patch.yml` 的 `deviceUrl`，或安装时传入地址。

安装时会把插件副本放到：

`B:\xd_plugin\dsh-xd-pet-bridge`

本插件属于系列仓库 [xd_plugin](https://github.com/3046649168/xd_plugin)。

## 六态

| state | 表情 | 说明 |
|---|---|---|
| `idle` | `NEUTRAL` | 待命 |
| `running` | `AGENT_RUN` | 任务运行中 |
| `waiting` | `AGENT_WAIT` | 等待审批（提醒；请在电脑点批准） |
| `done` | `AGENT_DONE` | 完成（短暂） |
| `error` | `AGENT_ERROR` | 异常（短暂） |
| `offline` | `AGENT_OFFLINE` | 断开 |

## 开发用 Mock（可选）

```bash
cd tools/dsh-xd-pet-bridge
npm run mock
# 强制指定 Mock：一键安装.cmd http://127.0.0.1:18765
```

## 协议

`GET/POST /api/agent` · `POST /api/agent/decision`（与 ESP32 一致）
