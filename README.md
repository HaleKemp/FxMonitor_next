# FxMonitor_next

FxMonitor 的 Next.js App Router 重构项目。现有 `FxMonitor` 项目保持不变，继续使用同一个 Supabase 项目和现有四张表：`fx_users`、`fx_positions`、`fx_transactions`、`fx_notifications`。本项目没有提供数据库迁移，也不会重置现存数据。

## 启动

1. 复制 `.env.local.example` 为 `.env.local`，填入原 Supabase 项目 URL 和 server-only secret key，并设置随机 `SESSION_SECRET`。
2. 运行 `npm install`。
3. 运行 `npm run dev`。
4. 浏览器访问 `http://localhost:3000`。

生产构建运行 `npm run build`，之后用 `npm start` 启动。

## 架构

- `app/api` 使用 Next.js Route Handlers 提供登录、账户、交易、通知、操盘、重置和 SSE 行情。
- `lib/supabase.js` 仅服务端使用 Supabase secret key。
- 登录后签发 12 小时 HttpOnly、SameSite=Lax 会话 Cookie。操盘权限每次请求都重新查询 `fx_users.role`。
- 交易价格来自服务端行情，A 股 T+1 批次检查在服务端执行。
- 行情目前为内存中的随机行情，适合迁移阶段开发与本机运行，重启会重置行情历史和操盘控制状态。账户和交易数据仍写入原 Supabase 表。

## Supabase 表兼容

代码沿用现有表名和列：`fx_users(username,password_hash,cash,role)`、`fx_positions(username,symbol,quantity,avg_price,lots)`、`fx_transactions(username,symbol,side,quantity,price)`、`fx_notifications(username,type,content)`。`fx_positions` 需有 `(username,symbol)` 唯一约束以支持 upsert。保持原表 RLS 策略与服务端密钥设置。

## 当前边界

交易使用多次 PostgREST 请求，失败时缺少数据库事务回滚保证。正式多人使用前，建议将余额、持仓和交易流水写入改为单个 PostgreSQL RPC 事务，并评估会话撤销、速率限制与并发交易锁。
