# Claude Code DeepSeek Monitor

> 🎯 专为 DeepSeek API 优化的 Claude Code VS Code 插件 —— 实时显示 token 消耗、费用、缓存命中率

## 效果预览

VS Code 底部状态栏右侧：

```
📊41.7M 📤271K 💰$3.59 💾100%
```

| 显示 | 含义 |
|------|------|
| 📊41.7M | 今日总 token 消耗 |
| 📤271K | 今日输出 token |
| 💰$3.59 | 今日费用（DeepSeek 计价） |
| 💾100% | 缓存命中率 |

## 交互

- **悬停** → 查看完整用量明细
- **点击** → 弹窗显示详细统计
- **自动刷新** → 默认每 30 秒

## 安装

### 方式一：VSIX 安装（推荐）

1. 从 [Releases](https://github.com/CMHS7910/vs-4-ds-/releases) 下载 `.vsix` 文件
2. VS Code 中按 `Ctrl+Shift+P` → 输入 `Extensions: Install from VSIX...`
3. 选择下载的 `.vsix` 文件
4. 重启 VS Code

### 方式二：命令行安装

```bash
code --install-extension claude-ds-monitor-1.0.0.vsix
```

## 配置

所有配置项在 VS Code `settings.json` 中调整：

```json
{
  // DeepSeek API 价格 ($/百万 token)
  "claudeDSMonitor.inputPricePerMTok": 0.27,
  "claudeDSMonitor.outputPricePerMTok": 1.10,
  "claudeDSMonitor.cacheReadPricePerMTok": 0.07,

  // 自动刷新间隔（秒）
  "claudeDSMonitor.autoRefreshSeconds": 30
}
```

### DeepSeek 各模型参考价格

| 模型 | Input | Output | Cache Read |
|------|-------|--------|------------|
| deepseek-chat (V3) | $0.27 | $1.10 | $0.07 |
| deepseek-reasoner (R1) | $0.55 | $2.19 | $0.14 |

> 💡 使用其他 API 厂商（OpenAI、Anthropic 等）也可用，只需将价格改为对应厂商的即可。

## 原理

```
DeepSeek API 响应 → Claude Code 写入 ~/.claude/projects/*.jsonl → 扩展读取解析 → 状态栏显示
```

- **零估算** — token 数来自 API 实际返回值
- **零依赖** — 纯 Node.js 内置模块，无需 npm install
- **极轻量** — 安装包仅 4KB

## 手动构建

```bash
git clone https://github.com/CMHS7910/vs-4-ds-.git
cd vs-4-ds-
npx @vscode/vsce package
code --install-extension claude-ds-monitor-1.0.0.vsix
```

## 协议

MIT
