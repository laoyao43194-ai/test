# 渔获赏金看板 🐟

码头实时行情看板 — 让渔民随时掌握买家需求缺口。

## 功能概述

### 首页 · 赏金看板（Module 1）

| 功能 | 说明 |
|------|------|
| **总需求大饼图** | 实时显示各鱼种的总需求分布，每次买家更新后自动闪动刷新 |
| **买家需求缺口列表** | 展示每位买家的当前总缺口量及进度条 |
| **紧急需求闪动提醒** | 当买家标记为急单时，顶部横幅滑入并持续闪烁，附溢价百分比 |
| **实时动态流** | 滚动记录最近 12 条需求变动，含时间、鱼种、变动量 |
| **WebSocket 长连接** | 优先连接 `ws://localhost:8765`；服务器不可用时自动降级为内置模拟数据 |
| **一键出海按钮** | 点击后无缝切换到 Module 2，同时开启相机扫描与 GPS 记录 |

### 扫描模式（Module 2）

| 功能 | 说明 |
|------|------|
| **相机扫描** | 调用后置摄像头（`facingMode: environment`），叠加扫描框和动态扫描线 |
| **GPS 轨迹记录** | 使用 `Geolocation.watchPosition` 持续记录轨迹点（经纬度 + 时间戳） |
| **实时坐标显示** | 显示当前纬度、经度、精度（米）及已记录轨迹点数 |

---

## 快速开始

### 1. 仅前端（内置模拟数据）

直接用浏览器打开 `dashboard.html`，无需任何服务器。
页面会自动在 2 秒内检测到 WebSocket 不可用，切换为模拟数据模式（右上角显示"模拟数据"）。

### 2. 接入实时 WebSocket 服务器

```bash
# 安装依赖
pip install websockets

# 启动服务器
python server.py
```

然后打开 `dashboard.html`，右上角将显示"实时连接"绿色指示。

---

## 数据协议

服务器向客户端推送两种消息：

```jsonc
// 初次连接时推送当前快照
{
  "type": "initial_state",
  "total_demands": { "金枪鱼": 650, "三文鱼": 500, ... },
  "buyers": [ { "id":"A", "name":"港兴水产", "total":650, "demands":{...} }, ... ],
  "timestamp": "2026-05-07T14:00:00"
}

// 每次需求变动时广播
{
  "type": "demand_update",
  "buyer_id": "B",
  "buyer_name": "鲜源海鲜",
  "fish_type": "虾",
  "new_amount": 480,
  "change": 80,
  "is_urgent": true,
  "premium": 10,
  "total_demands": { ... },
  "buyers": [ ... ],
  "timestamp": "2026-05-07T14:00:05"
}
```

前端对应处理：

```js
socket.on('demand_update', (data) => {
    updateDashboardPieChart(data.total_demands);
    if (data.is_urgent) {
        triggerFlashAlert(`买家 ${data.buyer_name} 急需 ${data.new_amount} 磅，溢价 ${data.premium}%！`);
    }
});
```

---

## 文件结构

```
dashboard.html   # 前端单页应用（赏金看板 + 扫描模式）
server.py        # Python WebSocket 服务器（实时数据推送）
snake_game.py    # 终端贪吃蛇小游戏
countdown.html   # 倒计时页面
```
