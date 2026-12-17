# 安装 do2

当前支持 Apple 芯片的 Mac。将 `CLIENT` 换成当前客户端的标识，如 `codex`、`claude`（Claude Code）、`cursor`、`vscode`、`opencode`、`gemini` 或 `claude-desktop`。不确定时先问用户。

```sh
(
  set -eu
  script=$(mktemp)
  trap 'rm -f "$script"' EXIT
  curl --proto '=https' --proto-redir '=https' -fsSL https://do2works.github.io/install.sh -o "$script"
  unset DO2_DOWNLOAD_URL
  sh "$script" --agent CLIENT --no-browser --no-modify-path
)
```

安装成功后重载 MCP，调用 do2 的 `status` 检查连接。若无法重载，请用户重启客户端后再验证。

如需操作 Chrome，可从商店添加 do2。若用户选择解压版，运行 `do2 browser extension download`，请用户在 `chrome://extensions` 开启并保持开发者模式，点「加载已解压的扩展程序」并选中输出目录。同一浏览器配置只装一种。首次连接请在 do2 侧边栏选择「设置 → 本地连接 → 连接」。
