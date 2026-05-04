"""
数据模型定义：龙虾价格记录、价格指数快照。
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field, asdict
from datetime import date, datetime
from pathlib import Path
from typing import List, Optional


@dataclass
class PriceRecord:
    """单日龙虾现货价格记录。"""
    date: date
    price: float           # 元/斤
    source: str = "unknown"
    note: str = ""

    def to_dict(self) -> dict:
        d = asdict(self)
        d["date"] = self.date.isoformat()
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "PriceRecord":
        data = dict(data)
        data["date"] = date.fromisoformat(data["date"])
        return cls(**data)


@dataclass
class IndexSnapshot:
    """某时刻计算出的价格指数快照。"""
    snapshot_time: datetime
    index_value: float         # 指数值（基期=100）
    price_today: float         # 今日价格（元/斤）
    price_yesterday: float     # 昨日价格
    price_7d_avg: float        # 近7日均价
    price_30d_avg: float       # 近30日均价
    change_1d: float           # 日涨跌幅（%）
    change_7d: float           # 7日涨跌幅（%）
    change_30d: float          # 30日涨跌幅（%）
    base_date: date            # 基准日期
    base_price: float          # 基准价格
    index_name: str = "哈法龙虾价格指数（HLPI）"
    data_points: int = 0       # 参与计算的数据点数

    @property
    def trend_emoji(self) -> str:
        if self.change_1d > 1.0:
            return "📈"
        elif self.change_1d < -1.0:
            return "📉"
        return "➡️"

    @property
    def trend_label(self) -> str:
        if self.change_1d > 0:
            return f"+{self.change_1d:.2f}%"
        return f"{self.change_1d:.2f}%"

    def to_dict(self) -> dict:
        d = asdict(self)
        d["snapshot_time"] = self.snapshot_time.isoformat()
        d["base_date"] = self.base_date.isoformat()
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "IndexSnapshot":
        data = dict(data)
        data["snapshot_time"] = datetime.fromisoformat(data["snapshot_time"])
        data["base_date"] = date.fromisoformat(data["base_date"])
        return cls(**data)


@dataclass
class PriceStore:
    """本地 JSON 持久化的价格历史仓库。"""
    store_path: Path
    records: List[PriceRecord] = field(default_factory=list)

    def load(self) -> None:
        if self.store_path.exists():
            raw = json.loads(self.store_path.read_text(encoding="utf-8"))
            self.records = [PriceRecord.from_dict(r) for r in raw]

    def save(self) -> None:
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        data = [r.to_dict() for r in sorted(self.records, key=lambda x: x.date)]
        self.store_path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2),
            encoding="utf-8"
        )

    def upsert(self, record: PriceRecord) -> None:
        for i, r in enumerate(self.records):
            if r.date == record.date:
                self.records[i] = record
                return
        self.records.append(record)

    def get_recent(self, n: int) -> List[PriceRecord]:
        sorted_records = sorted(self.records, key=lambda x: x.date)
        return sorted_records[-n:] if len(sorted_records) >= n else sorted_records

    def get_by_date(self, d: date) -> Optional[PriceRecord]:
        for r in self.records:
            if r.date == d:
                return r
        return None
