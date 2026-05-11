"""
价格指数计算器：基于历史价格数据计算哈法龙虾价格指数（HLPI）。
"""
from __future__ import annotations

import logging
from datetime import date, timedelta
from typing import List, Optional

from models import PriceRecord, IndexSnapshot, PriceStore

logger = logging.getLogger(__name__)


class LobsterPriceIndexCalculator:
    """
    计算哈法龙虾价格指数（HLPI）。

    指数公式：HLPI = (今日价格 / 基准价格) × 100
    """

    def __init__(
        self,
        store: PriceStore,
        base_date: date,
        base_price: float,
        index_name: str = "哈法龙虾价格指数（HLPI）",
    ):
        self.store = store
        self.base_date = base_date
        self.base_price = base_price
        self.index_name = index_name

    def _avg_price(self, records: List[PriceRecord], n: int) -> float:
        recent = sorted(records, key=lambda x: x.date)[-n:]
        if not recent:
            return 0.0
        return round(sum(r.price for r in recent) / len(recent), 2)

    def _change_pct(self, current: float, previous: float) -> float:
        if previous == 0:
            return 0.0
        return round((current - previous) / previous * 100, 2)

    def compute(self, as_of: Optional[date] = None) -> Optional[IndexSnapshot]:
        """计算截至 as_of 日期的指数快照。"""
        from datetime import datetime

        if as_of is None:
            as_of = date.today()

        self.store.load()
        records = self.store.records
        if not records:
            logger.warning("价格数据为空，无法计算指数")
            return None

        sorted_records = sorted(records, key=lambda x: x.date)

        # 今日价格
        today_record = self.store.get_by_date(as_of)
        if today_record is None:
            # 取最近一条记录作为"今日"
            today_record = sorted_records[-1]
            logger.info("未找到 %s 价格，使用最近日期 %s", as_of, today_record.date)

        price_today = today_record.price

        # 昨日价格
        yesterday = as_of - timedelta(days=1)
        yesterday_record = self.store.get_by_date(yesterday)
        if yesterday_record is None:
            # 取倒数第二条
            price_yesterday = sorted_records[-2].price if len(sorted_records) >= 2 else price_today
        else:
            price_yesterday = yesterday_record.price

        # 均价
        records_up_to_today = [r for r in sorted_records if r.date <= as_of]
        price_7d_avg = self._avg_price(records_up_to_today, 7)
        price_30d_avg = self._avg_price(records_up_to_today, 30)

        # 30日前价格（用于月度涨跌幅）
        date_30d_ago = as_of - timedelta(days=30)
        record_30d = next(
            (r for r in reversed(sorted_records) if r.date <= date_30d_ago),
            None
        )
        price_30d_ago = record_30d.price if record_30d else price_today

        # 7日前价格
        date_7d_ago = as_of - timedelta(days=7)
        record_7d = next(
            (r for r in reversed(sorted_records) if r.date <= date_7d_ago),
            None
        )
        price_7d_ago = record_7d.price if record_7d else price_today

        index_value = round((price_today / self.base_price) * 100, 2)

        return IndexSnapshot(
            snapshot_time=datetime.now(),
            index_value=index_value,
            price_today=price_today,
            price_yesterday=price_yesterday,
            price_7d_avg=price_7d_avg,
            price_30d_avg=price_30d_avg,
            change_1d=self._change_pct(price_today, price_yesterday),
            change_7d=self._change_pct(price_today, price_7d_ago),
            change_30d=self._change_pct(price_today, price_30d_ago),
            base_date=self.base_date,
            base_price=self.base_price,
            index_name=self.index_name,
            data_points=len(records_up_to_today),
        )
