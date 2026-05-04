"""
报告生成器：将价格指数快照渲染为多种格式（纯文本、Markdown、HTML）。
"""
from __future__ import annotations

import json
import logging
from datetime import datetime
from pathlib import Path

from models import IndexSnapshot

logger = logging.getLogger(__name__)


TEXT_TEMPLATE = """
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🦞 {index_name}
   每日行情播报  {date_str}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 今日指数：{index_value:.2f}（基期={base_price}元/斤，{base_date}=100）
💰 今日价格：{price_today:.1f} 元/斤
{trend_emoji} 日涨跌幅：{change_1d}
📆 7日均价：{price_7d_avg:.1f} 元/斤  7日涨跌：{change_7d}
📅 30日均价：{price_30d_avg:.1f} 元/斤  30日涨跌：{change_30d}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
数据统计日期：{snapshot_time}
参与计算数据点：{data_points} 个
""".strip()

MARKDOWN_TEMPLATE = """
## 🦞 {index_name} · 每日行情播报

**{date_str}**

| 指标 | 数值 |
|------|------|
| 今日指数 | **{index_value:.2f}** （基期={base_date} 100点） |
| 今日价格 | **{price_today:.1f} 元/斤** |
| 日涨跌幅 | {trend_emoji} **{change_1d}** |
| 7日均价 | {price_7d_avg:.1f} 元/斤（7日涨跌：{change_7d}） |
| 30日均价 | {price_30d_avg:.1f} 元/斤（30日涨跌：{change_30d}） |

> 基准价格 {base_price} 元/斤 · 数据统计于 {snapshot_time} · 共 {data_points} 个数据点
""".strip()

HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{index_name} - 每日行情</title>
<style>
  body {{ font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; background: #f5f7fa; color: #333; margin: 0; padding: 20px; }}
  .card {{ background: #fff; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); max-width: 520px; margin: 20px auto; overflow: hidden; }}
  .header {{ background: linear-gradient(135deg, #1a6b3c, #2ecc71); color: #fff; padding: 24px 28px 16px; }}
  .header h1 {{ margin: 0; font-size: 1.3em; letter-spacing: 1px; }}
  .header .date {{ margin: 6px 0 0; font-size: 0.9em; opacity: 0.85; }}
  .body {{ padding: 20px 28px; }}
  .index-row {{ display: flex; align-items: baseline; gap: 12px; margin-bottom: 18px; border-bottom: 1px solid #eee; padding-bottom: 16px; }}
  .index-big {{ font-size: 3em; font-weight: 700; color: {index_color}; }}
  .index-label {{ color: #888; font-size: 0.85em; }}
  .price-row {{ font-size: 1.4em; font-weight: 600; margin-bottom: 4px; }}
  .change {{ font-size: 1em; font-weight: 600; color: {change_color}; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 14px; }}
  th, td {{ text-align: left; padding: 8px 6px; border-bottom: 1px solid #f0f0f0; font-size: 0.92em; }}
  th {{ color: #888; font-weight: 500; }}
  .footer {{ background: #f9fafb; padding: 12px 28px; font-size: 0.78em; color: #aaa; text-align: right; }}
</style>
</head>
<body>
<div class="card">
  <div class="header">
    <h1>🦞 {index_name}</h1>
    <div class="date">{date_str}</div>
  </div>
  <div class="body">
    <div class="index-row">
      <div class="index-big">{index_value:.2f}</div>
      <div class="index-label">指数点<br>（基期 {base_date} = 100）</div>
    </div>
    <div class="price-row">今日价格：<strong>{price_today:.1f}</strong> 元/斤</div>
    <div class="change">{trend_emoji} 日涨跌幅：{change_1d}</div>
    <table>
      <tr><th>周期</th><th>均价（元/斤）</th><th>涨跌幅</th></tr>
      <tr><td>昨日</td><td>{price_yesterday:.1f}</td><td>—</td></tr>
      <tr><td>近7日</td><td>{price_7d_avg:.1f}</td><td>{change_7d}</td></tr>
      <tr><td>近30日</td><td>{price_30d_avg:.1f}</td><td>{change_30d}</td></tr>
    </table>
  </div>
  <div class="footer">
    基准价格 {base_price} 元/斤 · 统计于 {snapshot_time} · {data_points} 个数据点
  </div>
</div>
</body>
</html>"""


def _ctx(snapshot: IndexSnapshot) -> dict:
    change_color = "#e74c3c" if snapshot.change_1d > 0 else "#27ae60" if snapshot.change_1d < 0 else "#888"
    index_color = "#e74c3c" if snapshot.index_value > 100 else "#27ae60" if snapshot.index_value < 100 else "#333"
    return {
        "index_name": snapshot.index_name,
        "date_str": snapshot.snapshot_time.strftime("%Y年%m月%d日"),
        "index_value": snapshot.index_value,
        "base_date": snapshot.base_date.isoformat(),
        "base_price": snapshot.base_price,
        "price_today": snapshot.price_today,
        "price_yesterday": snapshot.price_yesterday,
        "price_7d_avg": snapshot.price_7d_avg,
        "price_30d_avg": snapshot.price_30d_avg,
        "change_1d": snapshot.trend_label,
        "change_7d": f"+{snapshot.change_7d:.2f}%" if snapshot.change_7d > 0 else f"{snapshot.change_7d:.2f}%",
        "change_30d": f"+{snapshot.change_30d:.2f}%" if snapshot.change_30d > 0 else f"{snapshot.change_30d:.2f}%",
        "trend_emoji": snapshot.trend_emoji,
        "snapshot_time": snapshot.snapshot_time.strftime("%Y-%m-%d %H:%M"),
        "data_points": snapshot.data_points,
        "change_color": change_color,
        "index_color": index_color,
    }


class ReportGenerator:
    def __init__(self, report_dir: str | Path, save_reports: bool = True):
        self.report_dir = Path(report_dir)
        self.save_reports = save_reports

    def _ensure_dir(self) -> None:
        self.report_dir.mkdir(parents=True, exist_ok=True)

    def _filename(self, snapshot: IndexSnapshot, ext: str) -> Path:
        ts = snapshot.snapshot_time.strftime("%Y%m%d_%H%M%S")
        return self.report_dir / f"hlpi_report_{ts}.{ext}"

    def render_text(self, snapshot: IndexSnapshot) -> str:
        ctx = _ctx(snapshot)
        text = TEXT_TEMPLATE.format(**ctx)
        if self.save_reports:
            self._ensure_dir()
            self._filename(snapshot, "txt").write_text(text, encoding="utf-8")
        return text

    def render_markdown(self, snapshot: IndexSnapshot) -> str:
        ctx = _ctx(snapshot)
        md = MARKDOWN_TEMPLATE.format(**ctx)
        if self.save_reports:
            self._ensure_dir()
            self._filename(snapshot, "md").write_text(md, encoding="utf-8")
        return md

    def render_html(self, snapshot: IndexSnapshot) -> str:
        ctx = _ctx(snapshot)
        html = HTML_TEMPLATE.format(**ctx)
        if self.save_reports:
            self._ensure_dir()
            self._filename(snapshot, "html").write_text(html, encoding="utf-8")
        return html

    def render_json(self, snapshot: IndexSnapshot) -> str:
        data = snapshot.to_dict()
        text = json.dumps(data, ensure_ascii=False, indent=2)
        if self.save_reports:
            self._ensure_dir()
            self._filename(snapshot, "json").write_text(text, encoding="utf-8")
        return text
