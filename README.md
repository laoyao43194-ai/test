# 码头集市 — 红黑榜诚信系统

> 渔业交易平台 · 深度整合买家信用评级 · 让诚信在决策瞬间可见

## 功能架构

| 页面 | 路由 | 展示内容 | 设计目的 |
|------|------|---------|---------|
| **首页** | `/` | 诚信之星 Top-1 聚焦卡片 + 今日行情 + 热门求购 | 极简激励，引导流量至榜单 |
| **竞价页** | `/bidding` | 每个报价卡片内联买家信用徽章 + 底部弹窗展示完整信用记录与即时警示语 | 核心决策点植入 |
| **榜单页** | `/leaderboard` | 完整红榜（诚信榜）/ 黑榜（观察名单）+ 搜索过滤 | 全量透明，供主动查询 |
| **个人页** | `/profile` | 我的诚信积分环形图 + 保证金余额 + 近期记录 | 促使渔民主动维护信誉 |

## 信用等级体系

```
SUPER_TRUST  (90+)  — 超级诚信 ★  绿色
TRUSTED      (80+)  — 优质买家 ✓  蓝色
NEUTRAL      (60+)  — 普通买家 •  灰色
BE_CAREFUL   (40+)  — 谨慎交易 !  橙色
BLACKLISTED  (<40)  — 黑榜买家 ✕  红色
```

## 核心数据逻辑

```typescript
// 当渔民查看买家报价详情时，自动关联信用等级
const getBuyerOfferDetail = (buyerID: string) => {
  const reputation = fetchReputation(buyerID);
  return {
    price: 14.5,
    demand: "500 斤",
    deposit_guaranteed: true,
    trust_tag: reputation.score > 90 ? "SUPER_TRUST" : "BE_CAREFUL",
    trust_warning: reputation.blackListRecord
      ? "曾有保证金扣除记录"
      : "诚信买家",
  };
};
```

## 技术栈

- **React 19** + **TypeScript** + **Vite**
- **Tailwind CSS v4** (via `@tailwindcss/vite`)
- **React Router v7**
- 移动端优先，`max-w-md` 居中布局

## 快速启动

```bash
cd fish-market
npm install
npm run dev
```
