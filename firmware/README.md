# 固件发布（OTA）

桌宠从本目录检查 / 下载固件。

## 文件

| 文件 | 说明 |
|------|------|
| `version.json` | 最新版本清单（设备先拉这个） |
| `xd-s31.bin` | 对应固件镜像 |

## 设备拉取地址（jsDelivr）

- 清单：`https://cdn.jsdelivr.net/gh/3046649168/xd_plugin@main/firmware/version.json`
- 固件：`https://cdn.jsdelivr.net/gh/3046649168/xd_plugin@main/firmware/xd-s31.bin`

也可走 GitHub raw（同源路径）。

## 发新版本

1. 在固件仓 bump 根目录 `VERSION` 并编译
2. 覆盖本目录 `xd-s31.bin`
3. 更新 `version.json` 的 `version` / `size` / `sha256` / `notes`
4. `git add firmware && git commit && git push`

`sha256`：

```bash
sha256sum firmware/xd-s31.bin
wc -c firmware/xd-s31.bin
```
