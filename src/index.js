'use strict'

const { readFileSync } = require('node:fs')
const { writeFile, rename } = require('node:fs/promises')
const { join } = require('node:path')
const { homedir } = require('node:os')

/**
 * DHS API Usage — Host half
 *
 * Two jobs:
 *  1. Listen to the `llm/stream` waterfall and fold every real model call's
 *     provider-reported token usage into in-memory hourly/daily buckets.
 *  2. Resolve the deployment's DeepSeek credential (`DEEPSEEK_API_KEY`) and
 *     query the official `/user/balance` endpoint for the account balance.
 *
 * The Client half (`client/bundle.js`) fetches the JSON snapshot from the
 * HTTP route registered below (`/ds-api-usage/snapshot`) and renders the
 * settings page.
 *
 * Communication is deliberately NOT the dynamic-package `harness.handle` /
 * `host.call` pair: that channel exists only inside the dynamic Cordis
 * sandbox. As a static bundle installed via `dsh plugin add`, the host half
 * exposes an HTTP endpoint through the `webServer` service instead, and the
 * browser half calls it with plain `fetch` (the bundle runs in the real
 * page, not a sandbox).
 *
 * Note: token counts come straight from the provider-reported `usage` chunk
 * (cache hit / miss are already disjoint, matching DeepSeek's own billing
 * vocabulary). The cost figure is an ESTIMATE in CNY (CNY) computed from
 * DeepSeek's public list prices; see PRICING below.
 */

const PRICING = {
  // CNY per 1M tokens (public list prices, 2026-08 snapshot; source:
  // https://api-docs.deepseek.com/zh-cn/quick_start/pricing/).
  // cache write is not billed separately by DeepSeek, so it is excluded.
  'deepseek-v4-flash': { hit: 0.02, miss: 1, output: 2 },
  'deepseek-v4-pro': { hit: 0.025, miss: 3, output: 6 },
  'deepseek-chat': { hit: 0.5, miss: 2, output: 8 },
  'deepseek-reasoner': { hit: 1, miss: 4, output: 16 },
}

const DEFAULT_PRICE = PRICING['deepseek-v4-flash']
/** Robust model -> price lookup: exact first, then longest substring match,
 *  so wrapped/aliased route names (e.g. vision-router wrappers, case variants)
 *  still resolve to the right price table instead of silently falling back. */
const PRICE_KEYS = Object.keys(PRICING);
function priceFor(model) {
	if (typeof model !== "string") return DEFAULT_PRICE;
	const m = model.toLowerCase();
	if (PRICING[m] !== void 0) return PRICING[m];
	let best = null;
	let bestLen = 0;
	for (const key of PRICE_KEYS) {
		if (m.includes(key) && key.length > bestLen) {
			best = key;
			bestLen = key.length;
		}
	}
	return best === null ? DEFAULT_PRICE : PRICING[best];
}
const HOURLY_KEEP_MS = 48 * 3600 * 1000
const DAILY_KEEP_MS = 14 * 86400 * 1000

// ── module-scoped durable state ───────────────────────────────────────────
// Hoisted out of apply() so a Cordis re-apply (HMR config reload, a plugin
// console toggle writing cordis.patch.yml, ...) does not zero the day's
// spend, and persisted to disk so a process restart keeps it as well.
// Without this, "today's spend" visibly resets to 0 whenever the plugin
// re-mounts. Only a real local-day change zeroes it.
const hourly = new Map()
const daily = new Map()
const spendByHour = new Map()
let daySpend = 0
let lastBalance = null
let balanceSeen = false
let lastGoodCurrency = 'CNY'
const startedAt = Date.now()
const dayKeyNow = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }
let currentDayTs = dayKeyNow()

function stateFile() {
  const home = (process.env.DSH_HOME && process.env.DSH_HOME.trim()) || join(homedir(), '.dsh')
  return join(home, '.ds-api-usage-state.json')
}
function loadState() {
  const today = dayKeyNow()
  try {
    const st = JSON.parse(readFileSync(stateFile(), 'utf8'))
    if (st && typeof st === 'object' && st.dayKey === today) {
      currentDayTs = today
      daySpend = typeof st.daySpend === 'number' ? st.daySpend : 0
      lastBalance = typeof st.lastBalance === 'number' ? st.lastBalance : null
      balanceSeen = !!st.balanceSeen
      spendByHour.clear()
      if (st.spendByHour && typeof st.spendByHour === 'object') {
        for (const [k, v] of Object.entries(st.spendByHour)) {
          if (/^\d+$/.test(k) && typeof v === 'number') spendByHour.set(Number(k), v)
        }
      }
      // restore token buckets too, so requests/tokens survive a process
      // restart; only when the in-memory maps are empty (a fresh process),
      // never overwriting live data on a re-apply.
      const restoreBucket = (map, entries, keepMs) => {
        if (map.size > 0 || !entries || typeof entries !== 'object') return
        const nowMs = Date.now()
        for (const [k, v] of Object.entries(entries)) {
          if (!/^\d+$/.test(k) || !v || typeof v !== 'object') continue
          const ts = Number(k)
          if (ts < nowMs - keepMs) continue
          const b = { ts, requests: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, costCny: 0 }
          for (const f of ['requests', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'costCny']) {
            if (typeof v[f] === 'number') b[f] = v[f]
          }
          map.set(ts, b)
        }
      }
      restoreBucket(hourly, st.hourly, HOURLY_KEEP_MS)
      restoreBucket(daily, st.daily, DAILY_KEEP_MS)
      return
    }
  } catch { /* first run or unreadable state: start fresh */ }
  currentDayTs = today
  daySpend = 0
  lastBalance = null
  balanceSeen = false
  spendByHour.clear()
}
// Serialize state writes so concurrent saves (tick + manual refresh) never
// collide on the same tmp file; each save always completes before the next.
let stateWriteQueue = Promise.resolve()
function saveState() {
  stateWriteQueue = stateWriteQueue
    .catch(() => {})
    .then(async () => {
      try {
        const payload = {
          dayKey: currentDayTs,
          daySpend,
          lastBalance,
          balanceSeen,
          spendByHour: Object.fromEntries(spendByHour),
          hourly: Object.fromEntries(hourly),
          daily: Object.fromEntries(daily),
          savedAt: Date.now(),
        }
        const file = stateFile()
        const tmp = file + '.tmp'
        await writeFile(tmp, JSON.stringify(payload), 'utf8')
        await rename(tmp, file)
      } catch { /* persistence is best-effort */ }
    })
  return stateWriteQueue
}

module.exports = {
  name: 'ds-api-usage',
  inject: ['timer', 'webServer'],

  apply(ctx) {
    loadState()

    const hourKey = (ts) => {
      const d = new Date(ts)
      d.setMinutes(0, 0, 0)
      return d.getTime()
    }
    const dayKey = (ts) => {
      const d = new Date(ts)
      d.setHours(0, 0, 0, 0)
      return d.getTime()
    }
    const emptyBucket = (ts) => ({
      ts,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costCny: 0,
    })

    function recordUsage(options, usage) {
      const now = Date.now()
      const hk = hourKey(now)
      const dk = dayKey(now)
      let h = hourly.get(hk)
      if (!h) {
        h = emptyBucket(hk)
        hourly.set(hk, h)
      }
      let d = daily.get(dk)
      if (!d) {
        d = emptyBucket(dk)
        daily.set(dk, d)
      }
      const p = priceFor(options && options.model)
      const input = usage.inputTokens || 0
      const output = usage.outputTokens || 0
      const cacheRead = usage.cacheReadTokens || 0
      const cacheWrite = usage.cacheWriteTokens || 0
      const reasoning = usage.reasoningTokens || 0
      // cache hit is cheap, cache miss is full price, cache write is free; unit: CNY
      const cost = (input * p.miss + cacheRead * p.hit + output * p.output) / 1e6
      for (const b of [h, d]) {
        b.requests += 1
        b.inputTokens += input
        b.outputTokens += output
        b.cacheReadTokens += cacheRead
        b.cacheWriteTokens += cacheWrite
        b.reasoningTokens += reasoning
        b.costCny += cost
      }
      for (const k of hourly.keys()) if (k < now - HOURLY_KEEP_MS) hourly.delete(k)
      for (const k of daily.keys()) if (k < now - DAILY_KEEP_MS) daily.delete(k)
    }

    // Listen to every real model call. This is a waterfall event: MUST call
    // next() and forward the stream, otherwise the model call breaks.
    ctx.on('llm/stream', (options, next) => {
      const inner = next()
      return (async function* () {
        for await (const chunk of inner) {
          if (chunk && chunk.type === 'usage' && chunk.usage) {
            try {
              recordUsage(options, chunk.usage)
            } catch (e) {
              // accounting must never break the stream
            }
          }
          yield chunk
        }
      })()
    })

    // ── balance ──────────────────────────────────────────────────────────────
    // Reuse the deployment's own DeepSeek credential. `web.fetch` cannot send
    // an Authorization header, so we shell out to curl via the subprocess seam.
    let balanceCache = { ok: false, error: 'not fetched yet', fetchedAt: 0 }

    async function fetchBalance(force) {
      const ttlMs = balanceCache.ttlMs ?? 30000
      if (!force && balanceCache.fetchedAt && Date.now() - balanceCache.fetchedAt < ttlMs) {
        return balanceCache
      }
      const credentials = ctx.get('credentials')
      const subprocess = ctx.get('subprocess')
      if (!credentials || !subprocess) {
        // transient boot race: services mount shortly after this plugin
        // activates. Serve the last known balance (stale) and expire fast so
        // the UI shows a cached value instead of a scary error for long.
        balanceCache = {
          ok: false,
          error: 'credentials/subprocess service unavailable',
          total: lastBalance,
          currency: lastGoodCurrency,
          stale: lastBalance !== null,
          fetchedAt: Date.now(),
          ttlMs: 5000,
        }
        return balanceCache
      }
      try {
        const cred = await credentials.resolve('DEEPSEEK_API_KEY')
        if (!cred) {
          balanceCache = {
            ok: false,
            error: 'DEEPSEEK_API_KEY credential not configured',
            total: lastBalance,
            currency: lastGoodCurrency,
            stale: lastBalance !== null,
            fetchedAt: Date.now(),
            ttlMs: 5000,
          }
          return balanceCache
        }
        const sandboxPolicy = ctx.get('sandboxPolicy')
        const cwd = sandboxPolicy ? sandboxPolicy.workspaceRoot : '/'
        const handle = subprocess.spawn({
          argv: [
            'curl', '-sS', '--max-time', '15',
            '-H', 'Authorization: Bearer ' + cred.value,
            'https://api.deepseek.com/user/balance',
          ],
          cwd,
          stdio: {
            stdin: 'ignore',
            stdout: { maxBytes: 65536 },
            stderr: { maxBytes: 4096 },
          },
          graceMs: 20000,
        })
        const outcome = await handle.done
        const out = handle.collected && handle.collected.stdout
          ? handle.collected.stdout.readFrom(0).text
          : ''
        if (outcome.exitCode !== 0 || !out) {
          const err = handle.collected && handle.collected.stderr
            ? handle.collected.stderr.readFrom(0).text
            : ''
          balanceCache = {
            ok: false,
            error: 'curl exit ' + String(outcome.exitCode) + (err ? ': ' + err.slice(0, 200) : ''),
            total: lastBalance,
            currency: lastGoodCurrency,
            stale: lastBalance !== null,
            fetchedAt: Date.now(),
            ttlMs: 5000,
          }
          return balanceCache
        }
        const json = JSON.parse(out)
        const info = (json.balance_infos && json.balance_infos[0]) || {}
        lastGoodCurrency = info.currency || 'CNY'
        balanceCache = {
          ok: true,
          isAvailable: !!json.is_available,
          currency: lastGoodCurrency,
          total: info.total_balance,
          granted: info.granted_balance,
          toppedUp: info.topped_up_balance,
          fetchedAt: Date.now(),
          ttlMs: 30000,
        }
        const fetchedTotal = Number(balanceCache.total)
        if (Number.isFinite(fetchedTotal)) accountBalance(fetchedTotal)
      } catch (e) {
        balanceCache = {
          ok: false,
          error: String((e && e.message) || e),
          total: lastBalance,
          currency: lastGoodCurrency,
          stale: lastBalance !== null,
          fetchedAt: Date.now(),
          ttlMs: 5000,
        }
      }
      return balanceCache
    }

    // ── balance-delta spend tracking ────────────────────────────────────────
    // "Today's spend" is measured from the real account balance: every tick we
    // fetch /user/balance and accumulate the decrease since the previous tick
    // (current minus previous). State lives at module scope and is persisted,
    // so re-applies/restarts never zero it; only a local-day change does.
    // Account one fresh balance observation: the spend since the previous
    // observation is the real consumption. Called from fetchBalance on every
    // fresh fetch, so a manual 刷新 (?force=1) updates 今日消费 immediately
    // instead of waiting for the next 60s tick.
    function accountBalance(total) {
      const now = Date.now()
      if (lastBalance !== null && total < lastBalance) {
        const delta = lastBalance - total
        daySpend += delta
        const hk = hourKey(now)
        spendByHour.set(hk, (spendByHour.get(hk) ?? 0) + delta)
      }
      lastBalance = total
      balanceSeen = true
      for (const k of spendByHour.keys()) if (k < now - HOURLY_KEEP_MS) spendByHour.delete(k)
      saveState().catch(() => {})
    }
    async function onBalanceTick() {
      const day = dayKeyNow()
      if (day !== currentDayTs) {
        // new local calendar day: reset the day's spend baseline
        currentDayTs = day
        daySpend = 0
        lastBalance = null
        spendByHour.clear()
        saveState().catch(() => {})
      }
      const b = await fetchBalance(false)
      if (!b.ok) return false
      return true
    }
    // Poll every 60s; one tick on startup (sets the baseline). Until the first
    // baseline is established, a failed tick retries after 10s so a transient
    // boot-time failure never leaves the tracker waiting a full minute (and
    // the UI stuck on the "estimate" fallback). Steady-state failures simply
    // wait for the next 60s tick.
    let tickRunning = false
    let bootRetry = null
    async function runTick(scheduleRetry) {
      if (tickRunning) return
      tickRunning = true
      let ok = false
      try {
        ok = await onBalanceTick()
      } catch (e) {
        ok = false
      } finally {
        tickRunning = false
      }
      if (!ok && scheduleRetry !== false && bootRetry === null) {
        // retry exactly once shortly after ANY failed tick (boot race, curl
        // hiccup, ...), then wait for the next 60s tick — no retry storm.
        bootRetry = ctx.setTimeout(() => {
          bootRetry = null
          runTick(false).catch(() => {})
        }, 10000)
      }
    }
    ctx.interval(() => { runTick().catch(() => {}) }, 60000)
    runTick().catch(() => {})

    // ── snapshot assembly (shared by the HTTP route) ─────────────────────────
    async function buildSnapshot(force) {
      const balance = await fetchBalance(force)
      const now = Date.now()
      const hourlyRaw = [...hourly.values()]
        .filter((b) => b.ts >= now - 24 * 3600 * 1000)
        .sort((a, b) => a.ts - b.ts)
      // chart cost = real balance deltas per hour (0 when no delta recorded)
      const hourlyList = hourlyRaw.map((b) => ({ ...b, costCny: spendByHour.get(b.ts) ?? 0 }))
      const dailyList = [...daily.values()].sort((a, b) => a.ts - b.ts).slice(-14)
      const foldTokens = (acc, b) => {
        acc.requests += b.requests
        acc.inputTokens += b.inputTokens
        acc.outputTokens += b.outputTokens
        acc.cacheReadTokens += b.cacheReadTokens
        acc.cacheWriteTokens += b.cacheWriteTokens
        acc.reasoningTokens += b.reasoningTokens
        return acc
      }
      // "today" = the local calendar day (since 00:00), not a rolling window
      const todayStart = new Date()
      todayStart.setHours(0, 0, 0, 0)
      const todayTs = todayStart.getTime()
      const todayRaw = hourlyRaw.filter((b) => b.ts >= todayTs)
      const totals = todayRaw.reduce(foldTokens, emptyBucket(0))
      totals.costCny = daySpend
      totals.estimatedCny = todayRaw.reduce((acc, b) => acc + b.costCny, 0)
      const last24h = hourlyRaw.reduce(foldTokens, emptyBucket(0))
      const windowStart = now - 24 * 3600 * 1000
      let last24hCost = 0
      for (const [ts, cny] of spendByHour) if (ts >= windowStart) last24hCost += cny
      last24h.costCny = last24hCost
      last24h.estimatedCny = hourlyRaw.reduce((acc, b) => acc + b.costCny, 0)
      return {
        balance,
        startedAt,
        now,
        totals,
        last24h,
        hourly: hourlyList,
        daily: dailyList,
        spendMode: balanceSeen ? 'balance' : 'estimate',
        pricingNote: balanceSeen
          ? '"今日消费" is measured from the real account balance: the plugin polls /user/balance every minute and sums the decreases (previous minus current). No price table involved; the token-based estimate is kept as estimatedCny for reference. Balance granularity is ¥0.01. "today" is the local calendar day since 00:00.'
          : 'Balance polling has not succeeded yet - showing the token-based estimate until the first successful balance fetch.',
      }
    }

    // ── HTTP route for the Client half ───────────────────────────────────────
    // `?force=1` forces a fresh balance fetch; otherwise a 30s-cached value is
    // served. JSON body; errors surface as a 500 with a JSON error object.
    // `webServer` is a hard dependency (declared in inject), so the plugin
    // only activates once the web server is ready and the route always lands.
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: '/ds-api-usage/snapshot',
      handler: async (req, res) => {
        const remote = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : ''
        if (remote !== '127.0.0.1' && remote !== '::1' && remote !== '::ffff:127.0.0.1') {
          res.writeHead(403, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'loopback only' }))
          return
        }
        try {
          const force = new URL(req.url || '/', 'http://dsh.local').searchParams.get('force') === '1'
          const snapshot = await buildSnapshot(force)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(snapshot))
        } catch (e) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: String((e && e.message) || e) }))
        }
      },
    }))
  },
}
