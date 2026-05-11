"""
调度器：基于 APScheduler（或 schedule 库）实现每日定时推送。
"""
from __future__ import annotations

import logging
import os
import sys
import time
from datetime import date, timedelta
from pathlib import Path

try:
    from apscheduler.schedulers.blocking import BlockingScheduler
    from apscheduler.triggers.cron import CronTrigger
    HAS_APSCHEDULER = True
except ImportError:
    HAS_APSCHEDULER = False

import schedule

from models import PriceStore
from data_source import build_data_source
from index_calculator import LobsterPriceIndexCalculator
from report_generator import ReportGenerator
from notifiers import build_notifiers

logger = logging.getLogger(__name__)


def run_push_job(config: dict) -> None:
    """执行一次完整的数据获取 → 计算指数 → 渲染报告 → 推送。"""
    logger.info("===== 开始执行推送任务 =====")

    # 1. 数据获取
    data_source = build_data_source(config)
    store_path = Path(config.get("DATA_STORE_PATH", "./data/price_history.json"))
    store = PriceStore(store_path=store_path)
    store.load()

    today_record = data_source.fetch_today()
    if today_record is None:
        logger.error("今日价格数据获取失败，跳过本次推送")
        return

    # 补充历史数据（若库存不足30条，模拟数据源可一次性补齐）
    if len(store.records) < 30 and hasattr(data_source, "fetch_range"):
        start = date.today() - timedelta(days=60)
        end = date.today() - timedelta(days=1)
        hist_records = data_source.fetch_range(start, end)
        for r in hist_records:
            store.upsert(r)
        logger.info("补充历史数据 %d 条", len(hist_records))

    store.upsert(today_record)
    store.save()
    logger.info("今日价格已存储: %s 元/斤 (%s)", today_record.price, today_record.date)

    # 2. 计算指数
    base_date_str = config.get("INDEX_BASE_DATE", "2024-01-01")
    base_price = float(config.get("INDEX_BASE_PRICE", 120.0))
    index_name = config.get("INDEX_NAME", "哈法龙虾价格指数（HLPI）")

    calculator = LobsterPriceIndexCalculator(
        store=store,
        base_date=date.fromisoformat(base_date_str),
        base_price=base_price,
        index_name=index_name,
    )
    snapshot = calculator.compute()
    if snapshot is None:
        logger.error("指数计算失败，跳过本次推送")
        return
    logger.info("指数计算完成: %.2f（今日价格 %.1f 元/斤）", snapshot.index_value, snapshot.price_today)

    # 3. 生成报告
    report_dir = config.get("REPORT_DIR", "./reports")
    save_reports = config.get("SAVE_REPORTS", "true").lower() == "true"
    report_gen = ReportGenerator(report_dir=report_dir, save_reports=save_reports)

    # 在终端打印文本报告
    print(report_gen.render_text(snapshot))

    # 4. 推送
    notifiers = build_notifiers(config)
    results = []
    for notifier in notifiers:
        ok = notifier.send(snapshot, report_gen)
        results.append((notifier.name, ok))

    success = sum(1 for _, ok in results if ok)
    logger.info("推送完成：%d/%d 个渠道成功 %s", success, len(results), results)
    logger.info("===== 推送任务结束 =====")


def _load_config() -> dict:
    """从环境变量或 .env 文件加载配置。"""
    env_file = Path(os.environ.get("LOBSTER_ENV_FILE", ".env"))
    if env_file.exists():
        try:
            from dotenv import dotenv_values
            cfg = dict(dotenv_values(env_file))
            logger.info("从 %s 加载配置", env_file)
            return cfg
        except ImportError:
            pass
    return dict(os.environ)


def _setup_logging(config: dict) -> None:
    level = getattr(logging, config.get("LOG_LEVEL", "INFO").upper(), logging.INFO)
    log_file = config.get("LOG_FILE", "./logs/lobster_push.log")
    Path(log_file).parent.mkdir(parents=True, exist_ok=True)
    handlers = [logging.StreamHandler(sys.stdout)]
    try:
        handlers.append(logging.FileHandler(log_file, encoding="utf-8"))
    except OSError:
        pass
    logging.basicConfig(
        level=level,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=handlers,
    )


def start_scheduler(config: dict) -> None:
    """启动定时调度（优先使用 APScheduler，回退到 schedule 库）。"""
    push_times_raw = config.get("PUSH_TIMES", "09:00")
    push_times = [t.strip() for t in push_times_raw.split(",") if t.strip()]
    timezone = config.get("TIMEZONE", "Asia/Shanghai")

    logger.info("计划推送时间: %s（时区: %s）", push_times, timezone)

    def job():
        run_push_job(config)

    if HAS_APSCHEDULER:
        scheduler = BlockingScheduler(timezone=timezone)
        for t in push_times:
            hour, minute = t.split(":")
            scheduler.add_job(
                job,
                trigger=CronTrigger(hour=int(hour), minute=int(minute), timezone=timezone),
                id=f"hlpi_push_{t.replace(':', '')}",
                name=f"HLPI推送 {t}",
                misfire_grace_time=300,
            )
        logger.info("APScheduler 调度器已启动，等待触发...")
        scheduler.start()
    else:
        for t in push_times:
            schedule.every().day.at(t).do(job)
        logger.info("schedule 调度器已启动，等待触发...")
        while True:
            schedule.run_pending()
            time.sleep(30)


def main() -> None:
    config = _load_config()
    _setup_logging(config)

    # 支持命令行参数
    import argparse
    parser = argparse.ArgumentParser(description="哈法龙虾价格指数推送系统")
    parser.add_argument(
        "--once", action="store_true",
        help="立即执行一次推送后退出（不启动调度器）"
    )
    parser.add_argument(
        "--daemon", action="store_true",
        help="以守护模式运行定时调度器"
    )
    args = parser.parse_args()

    if args.once or not args.daemon:
        run_push_job(config)
        if not args.daemon:
            return

    start_scheduler(config)


if __name__ == "__main__":
    main()
