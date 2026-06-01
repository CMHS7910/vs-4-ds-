const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');

// DeepSeek 默认价格 ($/1M tokens)
const DEFAULT_PRICES = {
    input: 0.27,
    output: 1.10,
    cacheRead: 0.07,
    cacheWrite: 0.27, // cache creation same as input
};

let statusBarItem;
let refreshTimer;

function activate(context) {
    statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Right,
        100
    );
    statusBarItem.command = 'claude-ds-monitor.showDetail';
    statusBarItem.tooltip = '点击查看详细用量';
    context.subscriptions.push(statusBarItem);

    // 注册命令
    context.subscriptions.push(
        vscode.commands.registerCommand('claude-ds-monitor.refresh', () => {
            updateStatusBar();
        })
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('claude-ds-monitor.showDetail', () => {
            showDetail();
        })
    );

    // 首次刷新
    updateStatusBar();

    // 定时刷新
    startAutoRefresh();
}

function startAutoRefresh() {
    if (refreshTimer) clearInterval(refreshTimer);
    const config = vscode.workspace.getConfiguration('claudeDSMonitor');
    const seconds = config.get('autoRefreshSeconds', 30);
    refreshTimer = setInterval(updateStatusBar, seconds * 1000);
}

// 监听配置变更
function handleConfigChange(e) {
    if (e.affectsConfiguration('claudeDSMonitor.autoRefreshSeconds')) {
        startAutoRefresh();
    }
    if (e.affectsConfiguration('claudeDSMonitor')) {
        updateStatusBar();
    }
}

function getProjectsDir() {
    return path.join(os.homedir(), '.claude', 'projects');
}

function fmtNum(n) {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
    return String(n);
}

function fmtCost(n) {
    if (n >= 1) return '$' + n.toFixed(2);
    if (n >= 0.01) return '$' + n.toFixed(2);
    return '$' + n.toFixed(4);
}

async function readTodayUsage() {
    const projDir = getProjectsDir();
    if (!fs.existsSync(projDir)) return null;

    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10); // YYYY-MM-DD

    let usage = {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
    };
    let modelName = '';

    const dirs = fs.readdirSync(projDir, { withFileTypes: true });
    for (const dir of dirs) {
        if (!dir.isDirectory()) continue;
        const dirPath = path.join(projDir, dir.name);
        const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.jsonl'));

        for (const file of files) {
            const filePath = path.join(dirPath, file);
            try {
                const stream = fs.createReadStream(filePath, { encoding: 'utf-8' });
                const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

                for await (const line of rl) {
                    try {
                        const entry = JSON.parse(line);
                        // 只看 assistant 类型的消息
                        if (entry.type !== 'assistant') continue;
                        // 只看今天的
                        const ts = entry.timestamp?.slice(0, 10);
                        if (ts !== todayStr) continue;

                        // 记录模型名
                        if (!modelName && entry.message?.model) {
                            modelName = entry.message.model;
                        }

                        // 累加 usage
                        const u = entry.message?.usage;
                        if (u) {
                            usage.input_tokens += u.input_tokens || 0;
                            usage.output_tokens += u.output_tokens || 0;
                            usage.cache_creation_input_tokens += u.cache_creation_input_tokens || 0;
                            usage.cache_read_input_tokens += u.cache_read_input_tokens || 0;
                        }
                    } catch {
                        // 跳过解析失败的行
                    }
                }
                stream.destroy();
            } catch {
                // 跳过读取失败的文件
            }
        }
    }

    return { usage, modelName };
}

async function updateStatusBar() {
    const data = await readTodayUsage();
    if (!data || !data.usage) {
        statusBarItem.text = '$(pulse) DS: --';
        statusBarItem.show();
        return;
    }

    const { usage, modelName } = data;
    const totalTokens =
        usage.input_tokens +
        usage.output_tokens +
        usage.cache_creation_input_tokens +
        usage.cache_read_input_tokens;

    if (totalTokens === 0) {
        statusBarItem.text = '$(pulse) DS: idle';
        statusBarItem.show();
        return;
    }

    // 计算缓存命中率
    const cacheTotal = usage.cache_read_input_tokens + usage.cache_creation_input_tokens;
    const cacheHit = cacheTotal > 0
        ? Math.round((usage.cache_read_input_tokens / cacheTotal) * 100)
        : 0;

    // 计算费用
    const config = vscode.workspace.getConfiguration('claudeDSMonitor');
    const priceIn = config.get('inputPricePerMTok', DEFAULT_PRICES.input);
    const priceOut = config.get('outputPricePerMTok', DEFAULT_PRICES.output);
    const priceCache = config.get('cacheReadPricePerMTok', DEFAULT_PRICES.cacheRead);
    const priceCacheWrite = priceIn; // cache write = input price

    const cost =
        (usage.input_tokens / 1_000_000) * priceIn +
        (usage.output_tokens / 1_000_000) * priceOut +
        (usage.cache_creation_input_tokens / 1_000_000) * priceCacheWrite +
        (usage.cache_read_input_tokens / 1_000_000) * priceCache;

    const parts = [];
    parts.push('📊' + fmtNum(totalTokens));
    parts.push('📤' + fmtNum(usage.output_tokens));
    parts.push('💰' + fmtCost(cost));
    if (cacheHit > 0) parts.push('💾' + cacheHit + '%');

    statusBarItem.text = '$(pulse) ' + parts.join(' ');

    // 模型名作为 tooltip 的一部分
    const shortModel = modelName ? modelName.replace('deepseek-', '') : 'DS';
    statusBarItem.tooltip =
        `今日用量 — ${shortModel}\n` +
        `────────────────\n` +
        `Input:  ${fmtNum(usage.input_tokens)} tokens\n` +
        `Output: ${fmtNum(usage.output_tokens)} tokens\n` +
        `Cache Write: ${fmtNum(usage.cache_creation_input_tokens)} tokens\n` +
        `Cache Read:  ${fmtNum(usage.cache_read_input_tokens)} tokens\n` +
        `Total:  ${fmtNum(totalTokens)} tokens\n` +
        `────────────────\n` +
        `缓存命中率: ${cacheHit}%\n` +
        `今日费用:   ${fmtCost(cost)}\n` +
        `(DeepSeek 价格: in $${priceIn}/M out $${priceOut}/M cache $${priceCache}/M)`;

    statusBarItem.show();
}

async function showDetail() {
    const data = await readTodayUsage();
    if (!data || !data.usage) {
        vscode.window.showInformationMessage('暂无今日用量数据');
        return;
    }

    const { usage, modelName } = data;
    const totalTokens =
        usage.input_tokens + usage.output_tokens +
        usage.cache_creation_input_tokens + usage.cache_read_input_tokens;

    const cacheTotal = usage.cache_read_input_tokens + usage.cache_creation_input_tokens;
    const cacheHit = cacheTotal > 0
        ? Math.round((usage.cache_read_input_tokens / cacheTotal) * 100)
        : 0;

    const config = vscode.workspace.getConfiguration('claudeDSMonitor');
    const cost =
        (usage.input_tokens / 1_000_000) * config.get('inputPricePerMTok', DEFAULT_PRICES.input) +
        (usage.output_tokens / 1_000_000) * config.get('outputPricePerMTok', DEFAULT_PRICES.output) +
        (usage.cache_read_input_tokens / 1_000_000) * config.get('cacheReadPricePerMTok', DEFAULT_PRICES.cacheRead) +
        (usage.cache_creation_input_tokens / 1_000_000) * config.get('inputPricePerMTok', DEFAULT_PRICES.input);

    const message = [
        `━━━ 今日 Claude Code 用量 ━━━`,
        ``,
        `模型: ${modelName || 'DeepSeek'}`,
        ``,
        `📥 Input:        ${fmtNum(usage.input_tokens)} tokens`,
        `📤 Output:       ${fmtNum(usage.output_tokens)} tokens`,
        `📝 Cache Write:  ${fmtNum(usage.cache_creation_input_tokens)} tokens`,
        `📖 Cache Read:   ${fmtNum(usage.cache_read_input_tokens)} tokens`,
        `━━━━━━━━━━━━━━━━━━━━━`,
        `📊 总 Token:     ${fmtNum(totalTokens)}`,
        `💾 缓存命中率:   ${cacheHit}%`,
        `💰 今日费用:     ${fmtCost(cost)}`,
        ``,
        `💡 点击状态栏可再次查看`,
    ].join('\n');

    vscode.window.showInformationMessage(
        `📊 ${fmtNum(totalTokens)} tokens | 💰 ${fmtCost(cost)}`,
        { modal: true, detail: message },
        '知道了'
    );
}

function deactivate() {
    if (refreshTimer) clearInterval(refreshTimer);
}

module.exports = { activate, deactivate };
