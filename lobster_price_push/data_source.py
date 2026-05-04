"""
数据源适配器：支持模拟数据、本地 CSV、外部 API 三种模式。
"""
from __future__ import annotations

import csv
import logging
import math
import random
from datetime import date, timedelta
from pathlib import Path
from typing import List, Optional

import httpx

from models import PriceRecord

logger = logging.getLogger(__name__)


class SimulatedDataSource:
    """
    模拟数据源：基于正弦周期 + 随机游走生成仿真龙虾价格，
    体现季节性波动（夏季高、冬季低）和短期随机扰动。
    """

    def __init__(self, base_price: float = 120.0, seed: int = 42):
        self.base_price = base_price
        random.seed(seed)
        self._cache: dict[date, float] = {}

    def _price_for_date(self, d: date) -> float:
        if d in self._cache:
            return self._cache[d]

        day_of_year = d.timetuple().tm_yday
        # 季节性：夏季(约第180天)最高，冬季最低，振幅约15%
        seasonal = self.base_price * 0.15 * math.sin(
            2 * math.pi * (day_of_year - 60) / 365
        )
        # 中期趋势：每年缓慢上涨约5%
        years_from_base = (d - date(2024, 1, 1)).days / 365
        trend = self.base_price * 0.05 * years_from_base

        # 短期随机游走（基于日期的确定性随机，保证幂等）
        rng = random.Random(int(d.strftime("%Y%m%d")))
        noise = rng.uniform(-8, 8)

        price = max(50.0, self.base_price + seasonal + trend + noise)
        self._cache[d] = round(price, 1)
        return self._cache[d]

    def fetch_today(self) -> PriceRecord:
        today = date.today()
        return PriceRecord(
            date=today,
            price=self._price_for_date(today),
            source="simulate",
            note="模拟数据"
        )

    def fetch_range(self, start: date, end: date) -> List[PriceRecord]:
        records = []
        current = start
        while current <= end:
            records.append(PriceRecord(
                date=current,
                price=self._price_for_date(current),
                source="simulate",
                note="模拟数据"
            ))
            current += timedelta(days=1)
        return records


class CsvDataSource:
    """从本地 CSV 文件读取价格，要求列：date,price[,source,note]。"""

    def __init__(self, csv_path: str | Path):
        self.csv_path = Path(csv_path)

    def fetch_today(self) -> Optional[PriceRecord]:
        today = date.today()
        return self._find_by_date(today)

    def fetch_range(self, start: date, end: date) -> List[PriceRecord]:
        records = []
        with open(self.csv_path, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                try:
                    d = date.fromisoformat(row["date"].strip())
                    if start <= d <= end:
                        records.append(PriceRecord(
                            date=d,
                            price=float(row["price"]),
                            source=row.get("source", "csv"),
                            note=row.get("note", "")
                        ))
                except (ValueError, KeyError) as e:
                    logger.warning("跳过无效 CSV 行: %s (%s)", row, e)
        return records

    def _find_by_date(self, target: date) -> Optional[PriceRecord]:
        with open(self.csv_path, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                try:
                    d = date.fromisoformat(row["date"].strip())
                    if d == target:
                        return PriceRecord(
                            date=d,
                            price=float(row["price"]),
                            source=row.get("source", "csv"),
                            note=row.get("note", "")
                        )
                except (ValueError, KeyError):
                    pass
        return None


class ApiDataSource:
    """从外部 HTTP API 拉取龙虾价格数据。"""

    def __init__(self, api_url: str, api_key: str = ""):
        self.api_url = api_url
        self.headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    def fetch_today(self) -> Optional[PriceRecord]:
        today = date.today()
        try:
            resp = httpx.get(
                self.api_url,
                params={"date": today.isoformat()},
                headers=self.headers,
                timeout=10.0
            )
            resp.raise_for_status()
            data = resp.json()
            return PriceRecord(
                date=date.fromisoformat(data["date"]),
                price=float(data["price"]),
                source="api",
                note=data.get("note", "")
            )
        except Exception as e:
            logger.error("API 数据获取失败: %s", e)
            return None

    def fetch_range(self, start: date, end: date) -> List[PriceRecord]:
        try:
            resp = httpx.get(
                self.api_url,
                params={"start": start.isoformat(), "end": end.isoformat()},
                headers=self.headers,
                timeout=15.0
            )
            resp.raise_for_status()
            items = resp.json()
            return [
                PriceRecord(
                    date=date.fromisoformat(item["date"]),
                    price=float(item["price"]),
                    source="api",
                    note=item.get("note", "")
                )
                for item in items
            ]
        except Exception as e:
            logger.error("API 批量数据获取失败: %s", e)
            return []


def build_data_source(config: dict):
    """工厂函数：根据配置返回对应数据源实例。"""
    mode = config.get("DATA_SOURCE", "simulate").lower()
    if mode == "simulate":
        base_price = float(config.get("INDEX_BASE_PRICE", 120.0))
        return SimulatedDataSource(base_price=base_price)
    elif mode == "csv":
        path = config.get("DATA_CSV_PATH", "./data/prices.csv")
        return CsvDataSource(csv_path=path)
    elif mode == "api":
        url = config.get("DATA_API_URL", "")
        key = config.get("DATA_API_KEY", "")
        return ApiDataSource(api_url=url, api_key=key)
    else:
        logger.warning("未知数据源模式 '%s'，回退到模拟数据", mode)
        return SimulatedDataSource()
