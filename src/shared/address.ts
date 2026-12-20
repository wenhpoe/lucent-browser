import type { OmniboxSuggestion } from './types'

/**
 * Safe recursive-descent arithmetic parser supporting + - * / % ^ and parentheses (zero eval!).
 */
export function safeEvaluateMath(expr: string): number | null {
  if (expr.length > 160) return null
  const cleaned = expr.replaceAll('×', '*').replaceAll('÷', '/').replace(/,/g, '').replace(/\s+/g, '')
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
  return Number(res.toPrecision(14))
}

export function addressCalculation(input: string): OmniboxSuggestion | undefined {
  if (!/[0-9)]\s*[+*/%^×÷-]/.test(input) || /\d\s+\d/.test(input)) return
  const result = safeEvaluateMath(input)
  if (result === null) return
  return { id: 'math', kind: 'calculation', title: String(result), subtitle: '回车复制结果', url: '' }
}

export function category(item: OmniboxSuggestion): string {
  switch (item.kind) {
    case 'tab': return '已打开'
    case 'history': return '历史记录'
    case 'bookmark': return '书签'
    case 'internal': return '浏览器'
    case 'url': return '网址'
    case 'calculation': return '计算结果'
    default: return '更多操作'
  }
}
