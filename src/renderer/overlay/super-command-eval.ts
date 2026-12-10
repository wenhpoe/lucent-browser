export interface SuperCommandHit {
  id: string
  category: string
  title: string
  subtitle: string
  copyValue?: string
  openUrl?: string
  eyedropper?: boolean
}

const DEFAULT_FX: Record<string, number> = {
  USD: 1,
  CNY: 7.24,
  RMB: 7.24,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 151.5,
  HKD: 7.78,
  TWD: 32.3,
  KRW: 1385,
  SGD: 1.34,
  AUD: 1.53,
  CAD: 1.39
}

const SITE_BANGS: Record<string, { label: string; build: (q: string) => string }> = {
  gh: { label: 'GitHub 站内搜索', build: (q) => `https://github.com/search?q=${encodeURIComponent(q)}` },
  bili: { label: 'B 站搜索', build: (q) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(q)}` },
  yt: { label: 'YouTube 搜索', build: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
  zhihu: { label: '知乎搜索', build: (q) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(q)}` },
  npm: { label: 'npm 包搜索', build: (q) => `https://www.npmjs.com/search?q=${encodeURIComponent(q)}` },
  mdn: { label: 'MDN 文档搜索', build: (q) => `https://developer.mozilla.org/zh-CN/search?q=${encodeURIComponent(q)}` },
  wiki: { label: '维基百科搜索', build: (q) => `https://zh.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}` }
}

/**
 * Safe recursive-descent arithmetic parser supporting + - * / % ^ and parentheses (zero eval!).
 */
function safeEvaluateMath(expr: string): number | null {
  const cleaned = expr.replace(/,/g, '').replace(/\s+/g, '')
  if (!/^[0-9+\-*/().%^]+$/.test(cleaned)) return null
  if (!/[+\-*/%^]/.test(cleaned)) return null
  let pos = 0

  const parseExpr = (): number => {
    let val = parseTerm()
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++]
      const rhs = parseTerm()
      val = op === '+' ? val + rhs : val - rhs
    }
    return val
  }

  const parseTerm = (): number => {
    let val = parsePower()
    while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/' || cleaned[pos] === '%')) {
      const op = cleaned[pos++]
      const rhs = parsePower()
      if (op === '*') val *= rhs
      else if (op === '/') val = rhs === 0 ? NaN : val / rhs
      else val = rhs === 0 ? NaN : val % rhs
    }
    return val
  }

  const parsePower = (): number => {
    let val = parseUnary()
    if (pos < cleaned.length && cleaned[pos] === '^') {
      pos++
      val = Math.pow(val, parsePower())
    }
    return val
  }

  const parseUnary = (): number => {
    if (cleaned[pos] === '+') {
      pos++
      return parseUnary()
    }
    if (cleaned[pos] === '-') {
      pos++
      return -parseUnary()
    }
    if (cleaned[pos] === '(') {
      pos++
      const inner = parseExpr()
      if (cleaned[pos] !== ')') return NaN
      pos++
      return inner
    }
    const start = pos
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++
    if (pos === start) return NaN
    return Number(cleaned.slice(start, pos))
  }

  const res = parseExpr()
  if (pos !== cleaned.length || !Number.isFinite(res)) return null
  return Math.round(res * 1_000_000) / 1_000_000
}

function tryUnitOrCurrency(raw: string, rates: Record<string, number>): SuperCommandHit | null {
  const m = raw
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(?:to|in|->|换算成|转)\s+([a-zA-Z]+)$/i)
  if (!m) return null
  const num = Number(m[1])
  const from = m[2].toUpperCase()
  const to = m[3].toUpperCase()
  if (!Number.isFinite(num)) return null

  // Currency conversion
  if (rates[from] && rates[to]) {
    const usd = num / rates[from]
    const converted = usd * rates[to]
    const formatted = converted.toLocaleString('en-US', { maximumFractionDigits: 2 })
    return {
      id: 'super-fx',
      category: '实时汇率换算',
      title: `${num} ${from} = ${formatted} ${to}`,
      subtitle: '回车直接复制换算结果',
      copyValue: `${converted.toFixed(2)}`
    }
  }

  // Temperature
  if (from === 'C' && to === 'F') {
    const v = (num * 9) / 5 + 32
    return {
      id: 'super-unit',
      category: '单位换算',
      title: `${num} °C = ${v.toFixed(1)} °F`,
      subtitle: '回车复制结果',
      copyValue: v.toFixed(1)
    }
  }
  if (from === 'F' && to === 'C') {
    const v = ((num - 32) * 5) / 9
    return {
      id: 'super-unit',
      category: '单位换算',
      title: `${num} °F = ${v.toFixed(1)} °C`,
      subtitle: '回车复制结果',
      copyValue: v.toFixed(1)
    }
  }

  // Length (meters base)
  const lenMap: Record<string, number> = {
    MM: 0.001,
    CM: 0.01,
    M: 1,
    KM: 1000,
    IN: 0.0254,
    FT: 0.3048,
    MI: 1609.344
  }
  if (lenMap[from] && lenMap[to]) {
    const v = (num * lenMap[from]) / lenMap[to]
    return {
      id: 'super-unit',
      category: '长度换算',
      title: `${num} ${from.toLowerCase()} = ${Number(v.toFixed(4))} ${to.toLowerCase()}`,
      subtitle: '回车复制结果',
      copyValue: String(Number(v.toFixed(4)))
    }
  }

  // Storage (bytes base)
  const byteMap: Record<string, number> = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4
  }
  if (byteMap[from] && byteMap[to]) {
    const v = (num * byteMap[from]) / byteMap[to]
    return {
      id: 'super-unit',
      category: '存储单位换算',
      title: `${num} ${from} = ${Number(v.toFixed(4))} ${to}`,
      subtitle: '回车复制结果',
      copyValue: String(Number(v.toFixed(4)))
    }
  }

  // Weight (grams base)
  const weightMap: Record<string, number> = {
    G: 1,
    KG: 1000,
    LB: 453.59237,
    OZ: 28.34952
  }
  if (weightMap[from] && weightMap[to]) {
    const v = (num * weightMap[from]) / weightMap[to]
    return {
      id: 'super-unit',
      category: '重量换算',
      title: `${num} ${from.toLowerCase()} = ${Number(v.toFixed(3))} ${to.toLowerCase()}`,
      subtitle: '回车复制结果',
      copyValue: String(Number(v.toFixed(3)))
    }
  }

  return null
}

export function evaluateSuperCommand(
  rawQuery: string,
  fxRates: Record<string, number> = DEFAULT_FX
): SuperCommandHit[] {
  const q = rawQuery.trim()
  if (!q) return []
  const hits: SuperCommandHit[] = []

  // 1. Live math calculator
  const mathVal = safeEvaluateMath(q)
  if (mathVal !== null) {
    hits.push({
      id: 'super-math',
      category: '实时计算器',
      title: `= ${mathVal.toLocaleString('en-US', { maximumFractionDigits: 6 })}`,
      subtitle: `${q} · 回车复制计算结果`,
      copyValue: String(mathVal)
    })
  }

  // 2. Currency & Unit conversion
  const conv = tryUnitOrCurrency(q, fxRates)
  if (conv) hits.push(conv)

  // 3. Site-Search Bangs (gh / bili / yt / zhihu / npm / mdn / wiki)
  const bangMatch = q.match(/^([a-zA-Z]+)\s+(.+)$/)
  if (bangMatch) {
    const prefix = bangMatch[1].toLowerCase()
    const rest = bangMatch[2].trim()
    const bang = SITE_BANGS[prefix]
    if (bang && rest) {
      hits.push({
        id: `super-bang-${prefix}`,
        category: '快捷站内搜索',
        title: `${bang.label}：${rest}`,
        subtitle: bang.build(rest),
        openUrl: bang.build(rest)
      })
    }

    // 4. Developer quick codecs (b64 / b64d / urlenc / urldec / ts)
    if (prefix === 'b64' && rest) {
      try {
        const enc = btoa(unescape(encodeURIComponent(rest)))
        hits.push({
          id: 'super-b64',
          category: '开发工具 · Base64',
          title: enc,
          subtitle: 'Base64 编码结果 · 回车复制',
          copyValue: enc
        })
      } catch {}
    } else if (prefix === 'b64d' && rest) {
      try {
        const dec = decodeURIComponent(escape(atob(rest)))
        hits.push({
          id: 'super-b64d',
          category: '开发工具 · Base64',
          title: dec,
          subtitle: 'Base64 解码结果 · 回车复制',
          copyValue: dec
        })
      } catch {}
    } else if (prefix === 'urlenc' && rest) {
      const enc = encodeURIComponent(rest)
      hits.push({
        id: 'super-urlenc',
        category: '开发工具 · URL',
        title: enc,
        subtitle: 'URL 编码结果 · 回车复制',
        copyValue: enc
      })
    } else if (prefix === 'urldec' && rest) {
      try {
        const dec = decodeURIComponent(rest)
        hits.push({
          id: 'super-urldec',
          category: '开发工具 · URL',
          title: dec,
          subtitle: 'URL 解码结果 · 回车复制',
          copyValue: dec
        })
      } catch {}
    } else if (prefix === 'ts' && /^\d{10,13}$/.test(rest)) {
      const ms = rest.length === 10 ? Number(rest) * 1000 : Number(rest)
      const formatted = new Date(ms).toLocaleString('zh-CN', { hour12: false })
      hits.push({
        id: 'super-ts',
        category: '时间戳转换',
        title: formatted,
        subtitle: `${new Date(ms).toISOString()} · 回车复制`,
        copyValue: formatted
      })
    }
  }

  // 5. Instant Timestamp / UUID / Color Eyedropper
  const lower = q.toLowerCase()
  if (lower === 'now' || lower === 'ts' || lower === '时间戳') {
    const sec = Math.floor(Date.now() / 1000)
    hits.push({
      id: 'super-now',
      category: '当前时间戳',
      title: `${sec} (${new Date().toLocaleString('zh-CN', { hour12: false })})`,
      subtitle: '回车复制 Unix 秒级时间戳',
      copyValue: String(sec)
    })
  }
  if (lower === 'uuid') {
    const uid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`
    hits.push({
      id: 'super-uuid',
      category: '随机 UUID',
      title: uid,
      subtitle: '回车复制 UUID v4',
      copyValue: uid
    })
  }
  if (lower === 'color' || lower === '取色' || lower === 'pick') {
    hits.push({
      id: 'super-color',
      category: '屏幕取色器',
      title: '启动屏幕取色器（EyeDropper）',
      subtitle: '吸取屏幕任意像素 HEX 色值并复制',
      eyedropper: true
    })
  }

  return hits
}
