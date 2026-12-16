"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const SYMBOLS = {
  USDCNY: "USD/CNY",
  EURUSD: "EUR/USD",
  "000001": "平安银行",
  600036: "招商银行",
};
const STOCKS = new Set(["000001", "600036"]);
const START_CASH = 100000;
const AUTH_REQUIRED = "FX_AUTH_REQUIRED";

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? AUTH_REQUIRED
        : data.error || `请求失败 (${response.status})`,
    );
  return data;
}

function money(value, digits = 2) {
  return `¥${Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
function dateLabel(value) {
  return new Date(value).toLocaleString("zh-CN");
}

export default function TradingApp() {
  const [user, setUser] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [cash, setCash] = useState(START_CASH);
  const [positions, setPositions] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [prices, setPrices] = useState({});
  const [history, setHistory] = useState({});
  const [symbol, setSymbol] = useState("USDCNY");
  const [quantity, setQuantity] = useState("100");
  const [toast, setToast] = useState(null);
  const [error, setError] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminSymbol, setAdminSymbol] = useState("USDCNY");
  const [adminMode, setAdminMode] = useState("simple");
  const [trend, setTrend] = useState(0);
  const [volatility, setVolatility] = useState(30);
  const [trendRate, setTrendRate] = useState(0);
  const [volRate, setVolRate] = useState(1.5);
  const [duration, setDuration] = useState(300);
  const [afterCurve, setAfterCurve] = useState("auto");
  const [curvePoints, setCurvePoints] = useState([]);
  const [zoom, setZoom] = useState(120);
  const [replay, setReplay] = useState(false);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const chartRef = useRef(null);
  const drawRef = useRef(null);
  const drawingRef = useRef(false);
  const pointsRef = useRef([]);
  const [crosshair, setCrosshair] = useState(null);
  const [lastAlert, setLastAlert] = useState(0);
  const [streamReady, setStreamReady] = useState(false);

  const loadAccount = useCallback(async () => {
    const data = await request("/api/account");
    setCash(data.cash);
    setPositions(data.positions || []);
    setNotifications(
      (data.notifications || []).map((n) => ({
        ...n,
        time: new Date(n.created_at).getTime(),
      })),
    );
    return data;
  }, []);

  const notify = useCallback(async (type, title, content, persist = true) => {
    const message = `${title} — ${content}`;
    setToast({ type, title, content, id: Date.now() });
    setNotifications((items) => [
      { type, content: message, time: Date.now() },
      ...items,
    ]);
    if (persist) {
      try {
        await request("/api/notification", {
          method: "POST",
          body: JSON.stringify({ type, content: message }),
        });
      } catch (e) {
        setError(`保存通知失败：${e.message}`);
      }
    }
  }, []);

  useEffect(() => {
    if (error.includes(AUTH_REQUIRED)) {
      setIsAuthenticated(false);
      setUser("");
      setIsAdmin(false);
      setAdminOpen(false);
      setError("登录已过期，请重新登录");
    }
  }, [error]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3300);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;
    request("/api/account")
      .then(async (data) => {
        if (!active) return;
        setCash(data.cash);
        setPositions(data.positions || []);
        setNotifications(
          (data.notifications || []).map((n) => ({
            ...n,
            time: new Date(n.created_at).getTime(),
          })),
        );
        setUser(data.username || "用户");
        setIsAuthenticated(true);
        setIsAdmin(Boolean(data.isAdmin));
        if (
          data.username &&
          !localStorage.getItem(`fx-guide-seen-${data.username}`)
        ) {
          setGuideOpen(true);
          localStorage.setItem(`fx-guide-seen-${data.username}`, "1");
        }
      })
      .catch((e) => {
        if (!active || e.message === AUTH_REQUIRED) return;
        setError(`账户加载失败：${e.message}`);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    const stream = new EventSource("/api/stream");
    stream.onmessage = (event) => {
      try {
        const snap = JSON.parse(event.data);
        if (!snap.prices) return;
        setPrices(snap.prices);
        setStreamReady(true);
        setHistory((prev) => {
          const next = { ...prev };
          Object.entries(snap.prices).forEach(([key, item]) => {
            if (item.history && item.history.length) {
              next[key] = item.history.slice(-7200).map(([ts, price]) => price);
            } else {
              next[key] = [...(prev[key] || []), item.price].slice(-7200);
            }
          });
          return next;
        });
      } catch {
        setError("行情数据格式错误");
      }
    };
    stream.onerror = () => {
      setError("行情连接中断，正在尝试重连");
      if (stream.readyState === EventSource.CLOSED)
        setError(`${AUTH_REQUIRED}：行情连接已关闭`);
    };
    return () => stream.close();
  }, [user]);

  useEffect(() => {
    if (!streamReady) return;
    const level = Math.floor(
      Math.abs(
        cash +
          positions.reduce(
            (s, p) => s + (prices[p.symbol]?.price || 0) * p.quantity,
            0,
          ) -
          START_CASH,
      ) / 5000,
    );
    if (level > lastAlert) {
      const total =
        cash +
        positions.reduce(
          (s, p) => s + (prices[p.symbol]?.price || 0) * p.quantity,
          0,
        );
      const pnl = total - START_CASH;
      notify(
        "alert",
        pnl >= 0 ? "盈利提醒" : "亏损警告",
        `账户${pnl >= 0 ? "盈利" : "亏损"} ${money(Math.abs(pnl))}（${((pnl / START_CASH) * 100).toFixed(2)}%）`,
      );
      setLastAlert(level);
    } else if (level < lastAlert) setLastAlert(level);
    // Notifications are thresholded by account value; updates arrive through stream and account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prices, cash, positions, streamReady]);

  const current = prices[symbol];
  const portfolio = useMemo(() => {
    const value = positions.reduce(
      (sum, p) => sum + (prices[p.symbol]?.price || 0) * p.quantity,
      0,
    );
    const total = cash + value;
    return {
      value,
      total,
      debt: Math.max(0, -cash),
      pnl: total - START_CASH,
      ratio: value ? (total / value) * 100 : null,
    };
  }, [cash, positions, prices]);

  const drawChart = useCallback(() => {
    const canvas = chartRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const w = rect.width,
      h = rect.height,
      pad = 60;
    let series = history[symbol] || [];
    if (replay) series = series.slice(0, replayIdx + 1);
    series = series.slice(-Math.max(2, zoom));
    ctx.clearRect(0, 0, w, h);
    if (series.length < 2) return;
    const min = Math.min(...series),
      max = Math.max(...series),
      range = max - min || 1;
    ctx.strokeStyle = "#1e1e1e";
    ctx.fillStyle = "#888";
    ctx.lineWidth = 1;
    ctx.font = "12px sans-serif";
    for (let i = 0; i <= 5; i++) {
      const y = pad + ((h - pad * 2) * i) / 5;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(w - pad, y);
      ctx.stroke();
      ctx.fillText((max - (range * i) / 5).toFixed(4), 4, y + 4);
    }
    ctx.strokeStyle = "#00d98e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    series.forEach((price, i) => {
      const x = pad + ((w - pad * 2) * i) / (series.length - 1);
      const y = h - pad - ((price - min) / range) * (h - pad * 2);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    const lastY = h - pad - ((series.at(-1) - min) / range) * (h - pad * 2);
    ctx.fillStyle = "#00d98e";
    ctx.beginPath();
    ctx.arc(w - pad, lastY, 4, 0, Math.PI * 2);
    ctx.fill();
  }, [history, symbol, replay, replayIdx, zoom]);

  useEffect(() => {
    drawChart();
    const resize = () => drawChart();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [drawChart]);

  useEffect(() => {
    if (!replayPlaying) return undefined;
    const timer = setInterval(
      () =>
        setReplayIdx((i) => {
          const last = (history[symbol] || []).length - 1;
          if (i >= last) {
            setReplayPlaying(false);
            return last;
          }
          return i + 1;
        }),
      50,
    );
    return () => clearInterval(timer);
  }, [replayPlaying, history, symbol]);

  useEffect(() => {
    const canvas = drawRef.current;
    if (!adminOpen || adminMode !== "draw" || !canvas) return;
    const rect = canvas.getBoundingClientRect(),
      dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#0d0d0d";
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = "#333";
    ctx.strokeRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = "#3a3a3a";
    ctx.beginPath();
    ctx.moveTo(0, rect.height / 2);
    ctx.lineTo(rect.width, rect.height / 2);
    ctx.stroke();
    ctx.fillStyle = "#666";
    ctx.font = "12px sans-serif";
    ctx.fillText("↑ 上涨", 8, 16);
    ctx.fillText("↓ 下跌", 8, rect.height - 8);
    if (curvePoints.length) {
      ctx.strokeStyle = "#00d98e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      curvePoints.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();
    }
  }, [adminOpen, adminMode, curvePoints]);

  async function login(event) {
    event.preventDefault();
    setError("");
    if (!loginName.trim() || !loginPassword) {
      setError("请输入用户名和密码");
      return;
    }
    setLoginBusy(true);
    try {
      const data = await request("/api/login", {
        method: "POST",
        body: JSON.stringify({
          username: loginName.trim(),
          password: loginPassword,
        }),
      });
      setUser(loginName.trim());
      setIsAuthenticated(true);
      setIsAdmin(Boolean(data.isAdmin));
      setLoginPassword("");
      const account = await loadAccount();
      if (!localStorage.getItem(`fx-guide-seen-${loginName.trim()}`)) {
        setGuideOpen(true);
        localStorage.setItem(`fx-guide-seen-${loginName.trim()}`, "1");
      }
      if (data.newUser)
        notify(
          "guide",
          "账户创建成功",
          `欢迎 ${loginName.trim()}，初始资金为 ¥100,000，支持2倍融资杠杆`,
          false,
        );
      if (account.username) setUser(account.username);
    } catch (e) {
      setError(`登录失败：${e.message}`);
    } finally {
      setLoginBusy(false);
    }
  }

  async function trade(side) {
    const qty = Number(quantity);
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      setError("请输入有效数量");
      return;
    }
    if (!current) {
      setError("行情尚未就绪，请稍候");
      return;
    }
    setError("");
    try {
      const data = await request("/api/trade", {
        method: "POST",
        body: JSON.stringify({ symbol, side, quantity: qty }),
      });
      setCash(data.newCash);
      await loadAccount();
      await notify(
        "guide",
        "委托成交",
        `${side === "buy" ? "买入" : "卖出"} ${qty} ${SYMBOLS[symbol]}（服务器按最新价格成交）`,
      );
    } catch (e) {
      setError(`交易失败：${e.message}`);
    }
  }

  function onChartMove(event) {
    const series = history[symbol] || [];
    if (series.length < 2) return;
    const rect = event.currentTarget.getBoundingClientRect(),
      pad = 60;
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    if (x < pad || x > rect.width - pad || y < pad || y > rect.height - pad) {
      setCrosshair(null);
      return;
    }
    const visible = replay ? series.slice(0, replayIdx + 1) : series;
    const idx = Math.round(
      ((x - pad) / (rect.width - pad * 2)) * (visible.length - 1),
    );
    setCrosshair({
      x: x + 10,
      y: y + 10,
      text: `${new Date(Date.now() - (visible.length - 1 - idx) * 1000).toLocaleTimeString("zh-CN")} | ${Number(visible[idx]).toFixed(4)}`,
    });
  }

  async function postControl(payload) {
    await request("/api/control", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await notify(
      "guide",
      "操盘已生效",
      payload.type === "curve" ? "手绘曲线控制已更新" : "行情参数已更新",
    );
    setAdminOpen(false);
  }

  async function resetControls() {
    try {
      await request("/api/reset", { method: "POST", body: "{}" });
      await notify("guide", "操盘已清除", "全部品种恢复自然波动");
      setAdminOpen(false);
    } catch (e) {
      setError(`重置失败：${e.message}`);
    }
  }

  if (!isAuthenticated)
    return (
      <main className="login-screen">
        <form className="login-box" onSubmit={login}>
          <h1>FX & A股交易</h1>
          <p className="login-sub">
            初始资金 ¥100,000 | 2倍融资杠杆 | A股T+1 | 涨跌停10%
          </p>
          <input
            aria-label="用户名"
            autoComplete="username"
            placeholder="用户名"
            value={loginName}
            onChange={(e) => setLoginName(e.target.value)}
          />
          <input
            aria-label="密码"
            type="password"
            autoComplete="current-password"
            placeholder="密码"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
          />
          {error && <p className="error-text">{error}</p>}
          <button disabled={loginBusy}>
            {loginBusy ? "登录中…" : "登录 / 注册"}
          </button>
        </form>
      </main>
    );

  return (
    <main className="trading-app">
      <header className="topbar">
        <div className="logo">FX & A股交易</div>
        <div className="balance">
          <span>
            <small>可用资金</small>
            <b>{money(cash)}</b>
          </span>
          <span>
            <small>总资产</small>
            <b>{money(portfolio.total)}</b>
          </span>
          <span className="pnl-wrap">
            <small>盈亏</small>
            <b
              className={`pnl ${portfolio.pnl >= 0 ? "positive" : "negative"}`}
            >
              {portfolio.pnl >= 0 ? "+" : ""}
              {money(portfolio.pnl)}
            </b>
            <small>({((portfolio.pnl / START_CASH) * 100).toFixed(2)}%)</small>
          </span>
        </div>
        <div className="top-actions">
          <button onClick={() => setNotificationsOpen(true)}>消息中心</button>
          {isAdmin && <button onClick={() => setAdminOpen(true)}>操盘</button>}
        </div>
      </header>
      <section className="asset-strip">
        <Metric label="持仓市值" value={money(portfolio.value, 0)} />
        <Metric label="融资负债" value={money(portfolio.debt, 0)} />
        <Metric
          label="保证金率"
          value={
            portfolio.ratio == null ? "--" : `${portfolio.ratio.toFixed(1)}%`
          }
          tone={
            portfolio.ratio < 50
              ? "danger"
              : portfolio.ratio < 100
                ? "warn"
                : ""
          }
        />
      </section>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="关闭">
            ×
          </button>
        </div>
      )}
      <section className="main-layout">
        <aside className="trade-panel">
          <select
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              setCrosshair(null);
            }}
            aria-label="交易品种"
          >
            {Object.entries(SYMBOLS).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
                {STOCKS.has(key) ? ` (${key})` : ""}
              </option>
            ))}
          </select>
          <div className="price-display">
            <div>
              <strong
                className={current?.change >= 0 ? "positive" : "negative"}
              >
                {current ? Number(current.price).toFixed(4) : "--"}
              </strong>
              <div className={current?.change >= 0 ? "positive" : "negative"}>
                {current
                  ? `${current.change >= 0 ? "+" : ""}${Number(current.change).toFixed(4)} (${current.changePct >= 0 ? "+" : ""}${Number(current.changePct).toFixed(2)}%)`
                  : "--"}
              </div>
            </div>
            {current &&
              STOCKS.has(symbol) &&
              Math.abs(current.price - current.limitUp) < 0.0001 && (
                <span className="limit-badge up">涨停</span>
              )}
            {current &&
              STOCKS.has(symbol) &&
              Math.abs(current.price - current.limitDown) < 0.0001 && (
                <span className="limit-badge down">跌停</span>
              )}
          </div>
          <div className="trade-form">
            <input
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-label="数量"
              placeholder="数量"
            />
            <p>
              预计金额：{money((current?.price || 0) * (Number(quantity) || 0))}
            </p>
            <div className="trade-buttons">
              <button className="buy" onClick={() => trade("buy")}>
                买入
              </button>
              <button className="sell" onClick={() => trade("sell")}>
                卖出
              </button>
            </div>
          </div>
        </aside>
        <section className="chart-area">
          <div className="chart-controls">
            {[
              [60, "1分"],
              [120, "2分"],
              [300, "5分"],
              [900, "15分"],
              [3600, "1时"],
              [-1, "全部"],
            ].map(([n, label]) => (
              <button
                key={n}
                className={
                  zoom === (n === -1 ? (history[symbol] || []).length : n)
                    ? "active"
                    : ""
                }
                onClick={() =>
                  setZoom(
                    n === -1 ? Math.max(2, (history[symbol] || []).length) : n,
                  )
                }
              >
                {label}
              </button>
            ))}
            <button
              className="replay-toggle"
              onClick={() => {
                const next = !replay;
                setReplay(next);
                setReplayPlaying(false);
                if (next)
                  setReplayIdx(Math.max(0, (history[symbol] || []).length - 1));
              }}
            >
              📊 回放
            </button>
          </div>
          {replay && (
            <div className="replay-bar">
              <button onClick={() => setReplayPlaying((v) => !v)}>
                {replayPlaying ? "⏸" : "▶"}
              </button>
              <input
                type="range"
                min="0"
                max={Math.max(0, (history[symbol] || []).length - 1)}
                value={Math.min(
                  replayIdx,
                  Math.max(0, (history[symbol] || []).length - 1),
                )}
                onChange={(e) => setReplayIdx(Number(e.target.value))}
              />
              <span>
                {(history[symbol] || []).length
                  ? dateLabel(
                      Date.now() -
                        ((history[symbol] || []).length - 1 - replayIdx) * 1000,
                    )
                  : "--"}
              </span>
            </div>
          )}
          <div className="chart-container">
            <canvas
              ref={chartRef}
              onWheel={(e) => {
                e.preventDefault();
                const len = (history[symbol] || []).length;
                setZoom((z) =>
                  Math.max(
                    10,
                    Math.min(
                      Math.max(len, 10),
                      Math.round(z * (e.deltaY > 0 ? 1.1 : 0.9)),
                    ),
                  ),
                );
              }}
              onMouseMove={onChartMove}
              onMouseLeave={() => setCrosshair(null)}
              aria-label="价格行情图"
            />
            {crosshair && (
              <div
                className="crosshair"
                style={{ left: crosshair.x, top: crosshair.y }}
              >
                {crosshair.text}
              </div>
            )}
          </div>
        </section>
        <aside className="positions">
          <h2>持仓</h2>
          {positions.length ? (
            positions.map((pos) => {
              const p = prices[pos.symbol];
              if (!p) return null;
              const pnl = (p.price - pos.avg_price) * pos.quantity;
              const today = new Date().toLocaleDateString("sv");
              const available = STOCKS.has(pos.symbol)
                ? (pos.lots || [])
                    .filter((l) => l.day < today)
                    .reduce((sum, l) => sum + l.qty, 0)
                : pos.quantity;
              const width = Math.min(
                100,
                Math.abs(pnl / (START_CASH * 0.05)) * 100,
              );
              return (
                <article
                  className={`position-item ${pnl < 0 ? "loss" : ""}`}
                  key={pos.symbol}
                >
                  <b className="symbol">
                    {SYMBOLS[pos.symbol]} ({pos.symbol})
                  </b>
                  <p>
                    持仓 {pos.quantity} | 可卖 {available}
                    <span>成本 {Number(pos.avg_price).toFixed(4)}</span>
                  </p>
                  <p>
                    现价 {Number(p.price).toFixed(4)}
                    <span>
                      盈亏率 {((p.price / pos.avg_price - 1) * 100).toFixed(2)}%
                    </span>
                  </p>
                  <div className="position-pnl">
                    <b className={pnl >= 0 ? "positive" : "negative"}>
                      {pnl >= 0 ? "+" : ""}
                      {money(pnl)}
                    </b>
                    <div className="pnl-track">
                      <i
                        className={pnl >= 0 ? "positive-bg" : "negative-bg"}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            <p className="muted">暂无持仓</p>
          )}
        </aside>
      </section>
      {notificationsOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => setNotificationsOpen(false)}
        >
          <aside
            className="notification-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <h2>历史消息</h2>
              <button onClick={() => setNotificationsOpen(false)}>×</button>
            </div>
            <div className="notification-list">
              {notifications.length ? (
                notifications.map((n, i) => (
                  <article
                    className={`notification-item ${n.type}`}
                    key={`${n.time}-${i}`}
                  >
                    <small>{dateLabel(n.time || n.created_at)}</small>
                    <p>{n.content}</p>
                  </article>
                ))
              ) : (
                <p className="muted">暂无消息</p>
              )}
            </div>
          </aside>
        </div>
      )}
      {adminOpen && (
        <div className="modal-backdrop" onClick={() => setAdminOpen(false)}>
          <section className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>操盘控制</h2>
              <button onClick={() => setAdminOpen(false)}>×</button>
            </div>
            <div className="admin-body">
              <select
                value={adminSymbol}
                onChange={(e) => setAdminSymbol(e.target.value)}
              >
                {Object.entries(SYMBOLS).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name} ({key})
                  </option>
                ))}
              </select>
              <div className="mode-tabs">
                {[
                  ["simple", "简化版"],
                  ["pro", "专业版"],
                  ["draw", "手绘曲线"],
                ].map(([key, label]) => (
                  <button
                    className={adminMode === key ? "active" : ""}
                    key={key}
                    onClick={() => setAdminMode(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {adminMode === "simple" && (
                <div className="mode-content">
                  <ControlRange
                    label="趋势"
                    value={trend}
                    min={-100}
                    max={100}
                    onChange={setTrend}
                  />
                  <ControlRange
                    label="波动率"
                    value={volatility}
                    min={0}
                    max={100}
                    onChange={setVolatility}
                  />
                  <p className="hint">
                    趋势滑块往右行情整体上涨、往左下跌；波动率越大每秒随机振幅越大。
                  </p>
                  <button
                    className="apply-btn"
                    onClick={() =>
                      postControl({
                        symbol: adminSymbol,
                        type: "simple",
                        params: {
                          trend: Number(trend),
                          volatility: Number(volatility),
                        },
                      }).catch((e) => setError(`应用失败：${e.message}`))
                    }
                  >
                    应用
                  </button>
                </div>
              )}
              {adminMode === "pro" && (
                <div className="mode-content">
                  <label className="control-row">
                    趋势斜率
                    <input
                      type="number"
                      step="0.01"
                      value={trendRate}
                      onChange={(e) => setTrendRate(e.target.value)}
                    />
                  </label>
                  <label className="control-row">
                    波动率(%)
                    <input
                      type="number"
                      step="0.1"
                      value={volRate}
                      onChange={(e) => setVolRate(e.target.value)}
                    />
                  </label>
                  <p className="hint">
                    趋势斜率 = 每秒百分比漂移；波动率 = 每秒随机百分比。
                  </p>
                  <button
                    className="apply-btn"
                    onClick={() =>
                      postControl({
                        symbol: adminSymbol,
                        type: "pro",
                        params: {
                          trendRate: Number(trendRate) || 0,
                          volRate: Number(volRate) || 1.5,
                        },
                      }).catch((e) => setError(`应用失败：${e.message}`))
                    }
                  >
                    应用
                  </button>
                </div>
              )}
              {adminMode === "draw" && (
                <div className="mode-content">
                  <p className="hint">
                    按住鼠标从左到右画出未来走势，中线以上代表上涨、以下代表下跌。
                  </p>
                  <canvas
                    ref={drawRef}
                    className="draw-canvas"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drawingRef.current = true;
                      pointsRef.current = [];
                      setCurvePoints([]);
                    }}
                    onPointerMove={(e) => {
                      if (!drawingRef.current) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      pointsRef.current = [
                        ...pointsRef.current,
                        { x: e.clientX - r.left, y: e.clientY - r.top },
                      ];
                      setCurvePoints(pointsRef.current);
                    }}
                    onPointerUp={() => {
                      drawingRef.current = false;
                    }}
                  />
                  <label className="control-row">
                    持续时间(秒)
                    <input
                      type="number"
                      min="10"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                    />
                  </label>
                  <label className="control-row">
                    曲线结束后
                    <select
                      value={afterCurve}
                      onChange={(e) => setAfterCurve(e.target.value)}
                    >
                      <option value="auto">自动波动</option>
                      <option value="flat">平稳</option>
                      <option value="trend-up">继续上涨</option>
                      <option value="trend-down">继续下跌</option>
                    </select>
                  </label>
                  <button
                    className="apply-btn"
                    onClick={() => {
                      const pts = pointsRef.current,
                        seconds = Math.max(10, Number(duration) || 300),
                        canvas = drawRef.current;
                      if (pts.length < 2) {
                        setError("请先绘制曲线");
                        return;
                      }
                      const step = (pts.at(-1).x - pts[0].x) / seconds;
                      if (step <= 0) {
                        setError("曲线必须从左往右画");
                        return;
                      }
                      const mid =
                        canvas.height / (window.devicePixelRatio || 1) / 2;
                      const values = Array.from({ length: seconds }, (_, i) => {
                        const x = pts[0].x + step * i;
                        const best = pts.reduce(
                          (a, p) =>
                            Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a,
                          pts[0],
                        );
                        return ((mid - best.y) / mid) * 0.06;
                      });
                      postControl({
                        symbol: adminSymbol,
                        type: "curve",
                        curvePoints: values,
                        afterCurve,
                      }).catch((e) => setError(`应用失败：${e.message}`));
                    }}
                  >
                    应用曲线
                  </button>
                </div>
              )}
              <button className="reset-btn" onClick={resetControls}>
                清除全部控制，恢复自然波动
              </button>
            </div>
          </section>
        </div>
      )}
      {guideOpen && (
        <div className="guide-backdrop">
          <section className="guide-box">
            <h2>欢迎使用 FX & A股交易系统</h2>
            <p>
              • 初始资金：¥100,000，支持2倍融资杠杆（最多借款¥100,000）
              <br />• T+1规则：A股当日买入不可卖出，次日起可卖
              <br />• 涨跌停：A股涨跌幅限制±10%
              <br />• 强制平仓：保证金率低于25%时由服务器处理
              <br />• 图表缩放：鼠标滚轮缩放时间尺度，十字光标显示坐标
              <br />• 历史回放：点击「回放」按钮拖动时间轴查看行情
            </p>
            <button onClick={() => setGuideOpen(false)}>开始交易</button>
          </section>
        </div>
      )}
      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          <b>{toast.title}</b>
          <span>{toast.content}</span>
        </div>
      )}
    </main>
  );
}

function Metric({ label, value, tone = "" }) {
  return (
    <div className="metric">
      <small>{label}</small>
      <b className={tone}>{value}</b>
    </div>
  );
}
function ControlRange({ label, value, min, max, onChange }) {
  return (
    <label className="range-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <b>{value}</b>
    </label>
  );
}
