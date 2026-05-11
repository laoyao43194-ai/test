#!/usr/bin/env python3
"""
渔获赏金看板 — WebSocket 实时推送服务器

Usage:
    pip install websockets
    python server.py

Then open dashboard.html in a browser.
The server randomly mutates buyer demands every 2-5 seconds and broadcasts
updates to all connected clients.  ~20 % of updates are flagged as urgent
with a premium surcharge.
"""

import asyncio
import json
import random
import sys
from datetime import datetime

try:
    import websockets
    import websockets.asyncio.server as _ws_server
    _serve = _ws_server.serve
except (ImportError, AttributeError):
    try:
        from websockets.server import serve as _serve  # type: ignore[no-redef]
    except ImportError:
        print("缺少依赖，请先执行:  pip install websockets")
        sys.exit(1)


# ── 初始买家需求数据 ─────────────────────────────────────────────────────────
BUYERS: list[dict] = [
    {"id": "A", "name": "港兴水产",  "demands": {"金枪鱼": 300, "三文鱼": 200, "鲈鱼": 150}},
    {"id": "B", "name": "鲜源海鲜",  "demands": {"金枪鱼": 150, "虾":    400, "鲈鱼": 100}},
    {"id": "C", "name": "蓝海贸易",  "demands": {"螃蟹":   250, "龙虾":  100, "三文鱼": 300}},
    {"id": "D", "name": "渔港直供",  "demands": {"金枪鱼": 200, "虾":    200, "螃蟹": 150}},
]

connected: set = set()


# ── Helpers ──────────────────────────────────────────────────────────────────
def total_demands() -> dict:
    totals: dict = {}
    for b in BUYERS:
        for fish, lbs in b["demands"].items():
            totals[fish] = totals.get(fish, 0) + lbs
    return totals


def buyer_summaries() -> list:
    return [
        {
            "id":      b["id"],
            "name":    b["name"],
            "total":   sum(b["demands"].values()),
            "demands": dict(b["demands"]),
        }
        for b in BUYERS
    ]


async def broadcast(msg: str) -> None:
    if connected:
        await asyncio.gather(*(c.send(msg) for c in list(connected)))


# ── Background task: simulate changing buyer demands ─────────────────────────
async def demand_simulator() -> None:
    while True:
        await asyncio.sleep(random.uniform(2.5, 5.0))

        buyer = random.choice(BUYERS)
        fish  = random.choice(list(buyer["demands"].keys()))
        delta = random.randint(-60, 120)
        old   = buyer["demands"][fish]
        buyer["demands"][fish] = max(0, old + delta)
        actual_delta = buyer["demands"][fish] - old

        is_urgent = random.random() < 0.20
        premium   = random.choice([5, 10, 15, 20]) if is_urgent else 0

        payload = {
            "type":          "demand_update",
            "buyer_id":      buyer["id"],
            "buyer_name":    buyer["name"],
            "fish_type":     fish,
            "new_amount":    buyer["demands"][fish],
            "change":        actual_delta,
            "is_urgent":     is_urgent,
            "premium":       premium,
            "total_demands": total_demands(),
            "buyers":        buyer_summaries(),
            "timestamp":     datetime.now().isoformat(),
        }
        await broadcast(json.dumps(payload, ensure_ascii=False))

        urg_tag = f"  🔥 急单 +{premium}%" if is_urgent else ""
        print(
            f"[{datetime.now().strftime('%H:%M:%S')}]  "
            f"{buyer['name']} · {fish}: "
            f"{buyer['demands'][fish]} 磅  (Δ{actual_delta:+d}){urg_tag}"
        )


# ── WebSocket connection handler ─────────────────────────────────────────────
async def handler(websocket) -> None:
    connected.add(websocket)
    addr = websocket.remote_address
    print(f"[+] 客户端连接: {addr}   在线: {len(connected)}")

    # Send the current snapshot immediately on connect
    try:
        await websocket.send(
            json.dumps(
                {
                    "type":          "initial_state",
                    "total_demands": total_demands(),
                    "buyers":        buyer_summaries(),
                    "timestamp":     datetime.now().isoformat(),
                },
                ensure_ascii=False,
            )
        )
        async for _ in websocket:
            pass  # ignore any client messages; keep connection alive
    except websockets.exceptions.ConnectionClosedOK:
        pass
    except Exception as exc:
        print(f"[!] 连接异常: {exc}")
    finally:
        connected.discard(websocket)
        print(f"[-] 客户端断开: {addr}   在线: {len(connected)}")


# ── Main ─────────────────────────────────────────────────────────────────────
async def main() -> None:
    host, port = "localhost", 8765
    print("🐟  渔获赏金看板 — WebSocket 服务器")
    print(f"    监听地址: ws://{host}:{port}")
    print("    用浏览器打开 dashboard.html 即可查看实时看板\n")

    async with _serve(handler, host, port):
        await demand_simulator()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n服务器已停止。")
