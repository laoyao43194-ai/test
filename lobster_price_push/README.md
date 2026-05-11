# 🦞 哈法每日龙虾价格指数推送系统

> **Hafang Lobster Price Index（HLPI）** — 每日自动计算并推送龙虾价格指数，支持企业微信、钉钉、Slack、邮件及自定义 Webhook 多渠道推送。

---

## 功能特点

- **价格指数计算**：以指定基准日期的价格为 100 点，实时反映当前价格相对水平
- **多维度行情**：日涨跌幅、7日均价、30日均价、月度涨跌幅
- **多数据源**：支持模拟数据（演示）、本地 CSV、外部 REST API
- **多推送渠道**：企业微信群机器人、钉钉机器人（含加签）、Slack、SMTP 邮件、自定义 Webhook
- **多报告格式**：纯文本、Markdown、HTML 富文本、JSON
- **定时调度**：支持 APScheduler（推荐）或 schedule 库，可配置多个每日推送时间点
- **本地持久化**：JSON 文件存储历史价格，保证断点续传和历史回溯

---

## 目录结构

```
lobster_price_push/
├── __init__.py
├── requirements.txt        # Python 依赖
├── config.example.env      # 配置文件模板
├── models.py               # 数据模型：PriceRecord / IndexSnapshot / PriceStore
├── data_source.py          # 数据源适配器（模拟/CSV/API）
├── index_calculator.py     # 价格指数计算器
├── report_generator.py     # 报告生成器（文本/Markdown/HTML/JSON）
├── notifiers.py            # 推送渠道（企业微信/钉钉/Slack/邮件/Webhook）
├── scheduler.py            # 主入口：调度器 + CLI
├── data/                   # 自动生成：价格历史 JSON
├── reports/                # 自动生成：历史报告文件
└── logs/                   # 自动生成：运行日志
```

---

## 快速开始

### 1. 安装依赖

```bash
cd lobster_price_push
pip install -r requirements.txt
```

### 2. 配置

```bash
cp config.example.env .env
# 编辑 .env 填写你的推送渠道配置
```

### 3. 立即运行一次（测试）

```bash
python scheduler.py --once
```

### 4. 启动定时守护进程

```bash
python scheduler.py --daemon
```

---

## 配置说明

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| `DATA_SOURCE` | 数据源：`simulate` / `csv` / `api` | `simulate` |
| `INDEX_BASE_DATE` | 指数基准日期（YYYY-MM-DD） | `2024-01-01` |
| `INDEX_BASE_PRICE` | 基准价格（元/斤） | `120.0` |
| `INDEX_NAME` | 指数名称 | `哈法龙虾价格指数（HLPI）` |
| `PUSH_TIMES` | 每日推送时间，逗号分隔（如 `09:00,18:00`） | `09:00` |
| `TIMEZONE` | 时区 | `Asia/Shanghai` |
| `WECHAT_WORK_WEBHOOK_URL` | 企业微信 Webhook URL | 空（不推送） |
| `DINGTALK_WEBHOOK_URL` | 钉钉 Webhook URL | 空（不推送） |
| `DINGTALK_SECRET` | 钉钉加签密钥 | 空 |
| `SLACK_WEBHOOK_URL` | Slack Webhook URL | 空（不推送） |
| `EMAIL_SMTP_HOST` | SMTP 主机 | 空（不推送） |
| `EMAIL_TO` | 收件人列表，逗号分隔 | 空 |
| `CUSTOM_WEBHOOK_URL` | 自定义 Webhook URL | 空（不推送） |

完整配置请参考 [`config.example.env`](./config.example.env)。

---

## 推送效果示例

### 纯文本（终端 / Slack）

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🦞 哈法龙虾价格指数（HLPI）
   每日行情播报  2026年05月04日
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 今日指数：108.50（基期=120元/斤，2024-01-01=100）
💰 今日价格：130.2 元/斤
📈 日涨跌幅：+1.25%
📆 7日均价：128.6 元/斤  7日涨跌：+2.10%
📅 30日均价：125.3 元/斤  30日涨跌：+3.90%
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

### 企业微信 / 钉钉（Markdown）

以带表格的 Markdown 格式推送，支持企业微信和钉钉群机器人直接渲染。

### 邮件（HTML 富文本）

绿色主题渐变卡片风格，含指数大字、价格对比表格，适配移动端阅读。

---

## 数据源接入

### 使用真实 CSV 文件

准备如下格式的 CSV 文件（保存为 `data/prices.csv`）：

```csv
date,price,source,note
2024-01-01,120.0,市场,基准日
2024-01-02,121.5,市场,
...
```

然后在 `.env` 中设置：
```
DATA_SOURCE=csv
DATA_CSV_PATH=./data/prices.csv
```

### 接入外部 API

API 需返回如下 JSON 格式：

```json
{"date": "2026-05-04", "price": 130.2, "note": "产地直采"}
```

在 `.env` 中设置：
```
DATA_SOURCE=api
DATA_API_URL=https://your-api.example.com/lobster/price
DATA_API_KEY=your_token_here
```

---

## 许可证

MIT
