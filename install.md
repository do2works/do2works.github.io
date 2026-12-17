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
