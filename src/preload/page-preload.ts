import { ipcRenderer } from 'electron'
import { stripWebAuthnAutocompleteToken } from '../main/session/webauthn-autocomplete-policy'

/**
 * Isolated content preload injected into untrusted web pages (sandbox: true).
 * SECURITY: Exposes ZERO APIs onto window and keeps channel strings inline
 * so the compiled preload is a single self-contained file with zero chunk requires.
 */
// Direction changes only. Avoid IPC on every scroll event or on sites without this preference.
function installReadingScroll(): void {
  let last = 0
  let hidden = false
  const onScroll = () => {
    const y = Math.max(0, window.scrollY)
    if (y && Math.abs(y - last) < 44) return
    const hide = y > last && y > 72
    last = y
    if (hidden === hide) return
    hidden = hide
    ipcRenderer.send('page:reading-scroll', hide)
  }
  ipcRenderer.on('page:reading-enabled', (_, enabled, collapsed) => {
    window.removeEventListener('scroll', onScroll)
    last = window.scrollY
    hidden = Boolean(collapsed)
    if (enabled) window.addEventListener('scroll', onScroll, { passive: true })
  })
}
installReadingScroll()

function sanitizeWebAuthnAutocompleteElement(element: Element): void {
  const current = element.getAttribute('autocomplete')
  if (!current) return
  const sanitized = stripWebAuthnAutocompleteToken(current)
  if (sanitized) {
    if (sanitized !== current) element.setAttribute('autocomplete', sanitized)
  } else {
    element.removeAttribute('autocomplete')
  }
}

function installWebAuthnAutocompleteGuard(): void {
  const sanitize = (root: ParentNode): void => {
    if (root instanceof Element && root.hasAttribute('autocomplete')) {
      sanitizeWebAuthnAutocompleteElement(root)
    }
    root.querySelectorAll('[autocomplete]').forEach(sanitizeWebAuthnAutocompleteElement)
  }
  const run = (): void => sanitize(document)

  run()
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true })
  }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') {
        sanitizeWebAuthnAutocompleteElement(record.target as Element)
      } else {
        record.addedNodes.forEach(node => {
          if (node.nodeType === Node.ELEMENT_NODE) sanitize(node as Element)
        })
      }
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['autocomplete']
  })
}
installWebAuthnAutocompleteGuard()

const PAGE_SELECTION_SHOW = 'page:selection-show'
const PAGE_SELECTION_CLEAR = 'page:selection-clear'
const PEEK_OPEN = 'peek:open'
const PAGE_MOUSE_GESTURE = 'page:mouse-gesture'
const PAGE_PASSWORD_SUBMITTED = 'page:password-submitted'
const PAGE_PASSWORD_OPEN_POPOVER = 'page:password-open-popover'
const PAGE_PASSWORD_INPUT_FOCUS = 'page:password-input-focus'
const PAGE_PASSWORD_INPUT_BLUR = 'page:password-input-blur'
const PAGE_PASSWORD_INPUT_KEY = 'page:password-input-key'
const PAGE_PASSWORD_FILL = 'page:password-fill'
const PAGE_AUTOFILL_PROFILE = 'page:autofill-profile'
const PAGE_AGENT_CONTROL_STATE = 'page:agent-control-state'
const PAGE_AGENT_CURSOR_ACTION = 'page:agent-cursor-action'
const PAGE_AGENT_SHIELD_BYPASS = 'page:agent-shield-bypass'
const PAGE_AGENT_CONTROL_ACTION = 'page:agent-control-action'
const PAGE_GHOST_WRITER_REQUEST = 'page:ghost-writer-request'
const PAGE_GHOST_WRITER_RESULT = 'page:ghost-writer-result'
const PAGE_GHOST_WRITER_SMART_FILL = 'page:ghost-writer-smart-fill'
const PAGE_WORKFLOW_RECORD_STATE = 'page:workflow-record-state'
const PAGE_WORKFLOW_RECORD_STEP = 'page:workflow-record-step'
const PAGE_PRIVACY_SHIELD_CONFIG = 'page:privacy-shield-config'
const PAGE_PRIVACY_SHIELD_HIT = 'page:privacy-shield-hit'

// ==================== 1. Selection Floating Pill ====================
let selectionTimer: ReturnType<typeof setTimeout> | null = null
let lastSentText = ''

function extractSurroundingContext(range: Range): { before: string; after: string } {
  try {
    const container = range.commonAncestorContainer
    const el =
      container.nodeType === Node.TEXT_NODE
        ? container.parentElement
        : (container as HTMLElement | null)
    const fullText = (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim()
    const selected = range.toString().replace(/\s+/g, ' ').trim()
    const idx = fullText.indexOf(selected)
    if (idx === -1) return { before: '', after: '' }
    return {
      before: fullText.slice(Math.max(0, idx - 220), idx).trim(),
      after: fullText.slice(idx + selected.length, idx + selected.length + 220).trim()
    }
  } catch {
    return { before: '', after: '' }
  }
}

function checkSelection(): void {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
    if (lastSentText) {
      lastSentText = ''
      ipcRenderer.send(PAGE_SELECTION_CLEAR)
    }
    return
  }

  const text = sel.toString().trim()
  if (text.length < 2 || text.length > 4000) {
    if (lastSentText) {
      lastSentText = ''
      ipcRenderer.send(PAGE_SELECTION_CLEAR)
    }
    return
  }

  const range = sel.getRangeAt(0)
  const rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return

  const { before, after } = extractSurroundingContext(range)
  lastSentText = text

  ipcRenderer.send(PAGE_SELECTION_SHOW, {
    text,
    contextBefore: before,
    contextAfter: after,
    rect: {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    }
  })
}

function scheduleCheck(): void {
  if (selectionTimer) clearTimeout(selectionTimer)
  selectionTimer = setTimeout(checkSelection, 140)
}

function clearSelectionPopup(): void {
  if (selectionTimer) {
    clearTimeout(selectionTimer)
    selectionTimer = null
  }
  if (lastSentText) {
    lastSentText = ''
    ipcRenderer.send(PAGE_SELECTION_CLEAR)
  }
}

window.addEventListener('mouseup', (ev) => {
  if (ev.button === 0) scheduleCheck()
}, { passive: true })

window.addEventListener(
  'keyup',
  (ev) => {
    if (ev.key === 'Escape') {
      clearSelectionPopup()
      return
    }
    if (ev.shiftKey) scheduleCheck()
  },
  { passive: true }
)

window.addEventListener(
  'mousedown',
  (ev) => {
    if (ev.button === 0) clearSelectionPopup()
  },
  { passive: true }
)

window.addEventListener('scroll', clearSelectionPopup, { passive: true, capture: true })
window.addEventListener('blur', clearSelectionPopup, { passive: true })

// ==================== 2. Shift + Click Floating Peek Preview ====================
window.addEventListener(
  'click',
  (ev) => {
    if (!ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey || ev.button !== 0) return
    const target = ev.target as HTMLElement | null
    const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!anchor) return
    const href = anchor.href
    if (!href || !/^https?:\/\//i.test(href)) return
    ev.preventDefault()
    ev.stopPropagation()
    ipcRenderer.send(PEEK_OPEN, href)
  },
  true
)

// ==================== 3. Right-Click Mouse Gestures (Zero-RAM Trail HUD) ====================
type GestureCode = 'L' | 'R' | 'U' | 'D'
const GESTURE_MAP: Record<string, { action: string; label: string }> = {
  L: { action: 'back', label: '← 后退' },
  R: { action: 'forward', label: '→ 前进' },
  D: { action: 'new-tab', label: '↓ 新建标签页' },
  U: { action: 'scroll-top', label: '↑ 回到顶部' },
  DR: { action: 'close-tab', label: '↓→ 关闭当前标签' },
  UD: { action: 'reload', label: '↑↓ 刷新页面' }
}

let gestureTracking = false
let gestureActive = false
let suppressNextContextMenu = false
let lastX = 0
let lastY = 0
let startX = 0
let startY = 0
let dirs: GestureCode[] = []
let trailCanvas: HTMLCanvasElement | null = null
let trailCtx: CanvasRenderingContext2D | null = null
let hudPill: HTMLDivElement | null = null

function cleanupGestureVisuals(): void {
  if (trailCanvas) {
    trailCanvas.remove()
    trailCanvas = null
    trailCtx = null
  }
  if (hudPill) {
    hudPill.remove()
    hudPill = null
  }
}

function ensureGestureVisuals(): void {
  if (!trailCanvas && document.body) {
    trailCanvas = document.createElement('canvas')
    trailCanvas.width = window.innerWidth
    trailCanvas.height = window.innerHeight
    trailCanvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;'
    document.body.appendChild(trailCanvas)
    trailCtx = trailCanvas.getContext('2d')
    if (trailCtx) {
      trailCtx.strokeStyle = 'rgba(56, 189, 248, 0.85)'
      trailCtx.lineWidth = 3.5
      trailCtx.lineCap = 'round'
      trailCtx.lineJoin = 'round'
      trailCtx.shadowColor = 'rgba(56, 189, 248, 0.55)'
      trailCtx.shadowBlur = 10
    }
  }
  if (!hudPill && document.body) {
    hudPill = document.createElement('div')
    hudPill.style.cssText =
      'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);padding:10px 18px;border-radius:14px;background:rgba(15,23,42,0.86);color:#f8fafc;border:1px solid rgba(255,255,255,0.16);box-shadow:0 16px 40px rgba(0,0,0,0.45);font:600 14px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;pointer-events:none;z-index:2147483647;backdrop-filter:blur(14px);'
    document.body.appendChild(hudPill)
  }
}

window.addEventListener(
  'mousedown',
  (ev) => {
    if (ev.button !== 2) return
    gestureTracking = true
    gestureActive = false
    dirs = []
    startX = ev.clientX
    startY = ev.clientY
    lastX = ev.clientX
    lastY = ev.clientY
  },
  true
)

window.addEventListener(
  'mousemove',
  (ev) => {
    if (!gestureTracking) return
    const dxTotal = ev.clientX - startX
    const dyTotal = ev.clientY - startY
    if (!gestureActive && Math.hypot(dxTotal, dyTotal) < 32) return

    if (!gestureActive) {
      gestureActive = true
      ensureGestureVisuals()
      if (trailCtx) {
        trailCtx.beginPath()
        trailCtx.moveTo(startX, startY)
      }
    }

    if (trailCtx) {
      trailCtx.lineTo(ev.clientX, ev.clientY)
      trailCtx.stroke()
    }

    const dx = ev.clientX - lastX
    const dy = ev.clientY - lastY
    if (Math.hypot(dx, dy) >= 28) {
      const code: GestureCode =
        Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U'
      if (dirs[dirs.length - 1] !== code && dirs.length < 3) {
        dirs.push(code)
      }
      lastX = ev.clientX
      lastY = ev.clientY
    }

    if (hudPill) {
      const seq = dirs.join('')
      const matched = GESTURE_MAP[seq]
      hudPill.textContent = matched ? matched.label : seq || '手势滑动中...'
    }
  },
  true
)

window.addEventListener(
  'mouseup',
  (ev) => {
    if (ev.button !== 2 || !gestureTracking) return
    gestureTracking = false
    if (gestureActive) {
      const seq = dirs.join('')
      const matched = GESTURE_MAP[seq]
      suppressNextContextMenu = true
      setTimeout(() => {
        suppressNextContextMenu = false
      }, 240)
      cleanupGestureVisuals()
      gestureActive = false
      if (matched) {
        ipcRenderer.send(PAGE_MOUSE_GESTURE, matched.action)
      }
    }
  },
  true
)

window.addEventListener(
  'contextmenu',
  (ev) => {
    if (suppressNextContextMenu) {
      ev.preventDefault()
      ev.stopPropagation()
      suppressNextContextMenu = false
    }
  },
  true
)

window.addEventListener(
  'blur',
  () => {
    gestureTracking = false
    gestureActive = false
    cleanupGestureVisuals()
  },
  true
)

// ==================== 4. Encrypted Password Capture, Inline Key Badge & React-Safe Autofill ====================
const USERNAME_HINT_RE =
  /user|login|signin|sign-in|email|mail|account|phone|mobile|tel|member|uid|identifier|name|账号|帐号|登录|登陆|邮箱|手机|电话|用户/i
const OTP_HINT_RE = /otp|totp|2fa|mfa|verify|token|passcode|auth.?code|验证码|动态码|口令/i

let activeAuthInput: HTMLInputElement | null = null
let lastTypedUsername = ''
let lastTypedPassword = ''
let lastTypedAt = 0
let lastSubmittedSignature = ''
let keyBadgeHost: HTMLDivElement | null = null
let keyBadgeHideTimer: ReturnType<typeof setTimeout> | null = null
let autofillBlurTimer: ReturnType<typeof setTimeout> | null = null
let autofillInputTimer: ReturnType<typeof setTimeout> | null = null
let autofillDropdownRequested = false
let autofillArrowUsed = false
let suppressAutofillPopupUntil = 0
const autofilledValues = new WeakMap<HTMLInputElement, string>()

function isVisibleInput(el: Element | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false
  if (el.disabled || el.readOnly) return false
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false
  }
  const rect = el.getBoundingClientRect()
  return rect.width >= 24 && rect.height >= 16
}

function getVisiblePasswordInputs(root: ParentNode = document): HTMLInputElement[] {
  const list = Array.from(root.querySelectorAll('input[type="password"]'))
  return list.filter(isVisibleInput)
}

function isUsernameCandidate(el: HTMLInputElement): boolean {
  const t = (el.type || 'text').toLowerCase()
  if (t !== 'text' && t !== 'email' && t !== 'tel' && t !== 'search') return false
  const ac = (el.autocomplete || '').toLowerCase()
  if (ac.includes('username') || ac.includes('email')) return true
  const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`
  if (OTP_HINT_RE.test(hint)) return false
  return USERNAME_HINT_RE.test(hint) || t === 'email'
}

function findScopeContainer(el: HTMLInputElement): ParentNode {
  if (el.form) return el.form
  let cur: HTMLElement | null = el.parentElement
  let depth = 0
  while (cur && cur !== document.body && depth < 5) {
    const inputs = cur.querySelectorAll('input')
    if (inputs.length >= 2 && inputs.length <= 14) {
      return cur
    }
    cur = cur.parentElement
    depth++
  }
  return document
}

function findUsernameInputForPassword(pwInput: HTMLInputElement): HTMLInputElement | null {
  const scope = findScopeContainer(pwInput)
  const inputs = Array.from(scope.querySelectorAll('input')).filter(isVisibleInput)
  const pwIdx = inputs.indexOf(pwInput)
  const before = pwIdx > 0 ? inputs.slice(0, pwIdx) : inputs

  // Pass 1: explicit username / email hints before password field
  for (let i = before.length - 1; i >= 0; i--) {
    const cand = before[i]
    if (cand !== pwInput && cand.type !== 'password' && isUsernameCandidate(cand)) {
      return cand
    }
  }
  // Pass 2: nearest preceding text/email/tel input
  for (let i = before.length - 1; i >= 0; i--) {
    const cand = before[i]
    const t = (cand.type || 'text').toLowerCase()
    if (cand !== pwInput && (t === 'text' || t === 'email' || t === 'tel')) {
      return cand
    }
  }
  return null
}

function findOtpInput(): HTMLInputElement | null {
  const inputs = Array.from(document.querySelectorAll('input')).filter(isVisibleInput)
  for (const el of inputs) {
    const ac = (el.autocomplete || '').toLowerCase()
    if (ac === 'one-time-code') return el
    const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`
    if (OTP_HINT_RE.test(hint) && el.type !== 'password') return el
  }
  return null
}

function isAuthField(el: HTMLInputElement): boolean {
  if (!isVisibleInput(el)) return false
  const t = (el.type || 'text').toLowerCase()
  if (t === 'password') return true
  if (t !== 'text' && t !== 'email' && t !== 'tel' && t !== 'search') return false
  const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`
  if (OTP_HINT_RE.test(hint)) return false

  const pagePwInputs = getVisiblePasswordInputs(document)
  if (isUsernameCandidate(el)) {
    if (pagePwInputs.length > 0) return true
    const ac = (el.autocomplete || '').toLowerCase()
    if (ac.includes('username') || ac.includes('email')) return true
    if (t === 'email') return true
  }

  // Fallback for Chinese/SPA login forms whose username input lacks English hints
  // but directly precedes a visible <input type="password"> in the same form/container!
  if (pagePwInputs.length > 0 && t !== 'search') {
    for (const pw of pagePwInputs) {
      if (findUsernameInputForPassword(pw) === el) {
        return true
      }
    }
  }
  return false
}

function isFormAlreadyFilled(input: HTMLInputElement): boolean {
  const remembered = autofilledValues.get(input)
  if (remembered && input.value === remembered) return true
  if (input.type === 'password' && input.value.length > 0) return true
  if (input.type !== 'password' && input.value.trim().length > 0) {
    const scope = findScopeContainer(input)
    const pwList = getVisiblePasswordInputs(scope)
    if (pwList.some((p) => p.value.length > 0)) return true
  }
  return false
}

function sendAutofillFocus(input: HTMLInputElement): void {
  if (!document.contains(input)) return
  if (Date.now() < suppressAutofillPopupUntil) return
  if (isFormAlreadyFilled(input)) {
    if (autofillDropdownRequested) {
      autofillDropdownRequested = false
      autofillArrowUsed = false
      ipcRenderer.send(PAGE_PASSWORD_INPUT_BLUR)
    }
    return
  }
  const r = input.getBoundingClientRect()
  if (r.width < 24 || r.height < 16 || r.bottom < 0 || r.top > window.innerHeight) return
  if (autofillBlurTimer) {
    clearTimeout(autofillBlurTimer)
    autofillBlurTimer = null
  }
  autofillDropdownRequested = true
  ipcRenderer.send(PAGE_PASSWORD_INPUT_FOCUS, {
    fieldType: input.type === 'password' ? 'password' : 'username',
    query: input.type === 'password' ? '' : input.value.trim(),
    rect: {
      x: Math.round(r.left),
      y: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height)
    }
  })
}

function scheduleAutofillBlur(): void {
  if (!autofillDropdownRequested) return
  if (autofillBlurTimer) clearTimeout(autofillBlurTimer)
  autofillBlurTimer = setTimeout(() => {
    autofillBlurTimer = null
    autofillDropdownRequested = false
    autofillArrowUsed = false
    ipcRenderer.send(PAGE_PASSWORD_INPUT_BLUR)
  }, 240)
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const proto = window.HTMLInputElement?.prototype
  const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : undefined
  if (setter) {
    setter.call(input, value)
  } else {
    input.value = value
  }
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  try {
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' }))
  } catch {
    // Ignore synthetic KeyboardEvent issues
  }
  const prevTransition = input.style.transition
  const prevShadow = input.style.boxShadow
  input.style.transition = 'box-shadow 220ms ease'
  input.style.boxShadow = '0 0 0 2px rgba(29, 78, 216, 0.45), 0 0 14px rgba(56, 189, 248, 0.35)'
  setTimeout(() => {
    input.style.boxShadow = prevShadow
    input.style.transition = prevTransition
  }, 700)
}

function removeKeyBadge(): void {
  if (keyBadgeHideTimer) {
    clearTimeout(keyBadgeHideTimer)
    keyBadgeHideTimer = null
  }
  if (keyBadgeHost) {
    keyBadgeHost.remove()
    keyBadgeHost = null
  }
}

function positionKeyBadge(input: HTMLInputElement): void {
  if (!keyBadgeHost || !document.contains(input)) {
    removeKeyBadge()
    return
  }
  const rect = input.getBoundingClientRect()
  if (rect.width < 48 || rect.height < 18 || rect.bottom < 0 || rect.top > window.innerHeight) {
    removeKeyBadge()
    return
  }
  const size = 22
  const left = Math.min(window.innerWidth - size - 6, Math.round(rect.right - size - 6))
  const top = Math.round(rect.top + (rect.height - size) / 2)
  keyBadgeHost.style.left = `${left}px`
  keyBadgeHost.style.top = `${top}px`
}

function showKeyBadgeForInput(input: HTMLInputElement): void {
  if (keyBadgeHideTimer) {
    clearTimeout(keyBadgeHideTimer)
    keyBadgeHideTimer = null
  }
  activeAuthInput = input
  if (!keyBadgeHost && document.documentElement) {
    const host = document.createElement('div')
    host.style.cssText =
      'position:fixed;width:22px;height:22px;z-index:2147483646;pointer-events:auto;'
    const shadow = host.attachShadow({ mode: 'closed' })
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.title = 'Lucent 密码库 · 一键填充账号密码或生成强密码'
    btn.style.cssText =
      'width:22px;height:22px;border-radius:7px;border:1px solid rgba(255,255,255,0.45);background:linear-gradient(135deg,rgba(15,23,42,0.82),rgba(29,78,216,0.86));color:#ffffff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;box-shadow:0 3px 10px rgba(15,23,42,0.28);backdrop-filter:blur(8px);transition:transform 120ms ease,opacity 120ms ease;opacity:0.9;'
    btn.innerHTML =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>'
    btn.addEventListener('mouseenter', () => {
      btn.style.opacity = '1'
      btn.style.transform = 'scale(1.08)'
    })
    btn.addEventListener('mouseleave', () => {
      btn.style.opacity = '0.9'
      btn.style.transform = 'scale(1)'
    })
    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault()
      ev.stopPropagation()
      if (!activeAuthInput) return
      const r = activeAuthInput.getBoundingClientRect()
      ipcRenderer.send(PAGE_PASSWORD_OPEN_POPOVER, {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height)
      })
    })
    shadow.appendChild(btn)
    document.documentElement.appendChild(host)
    keyBadgeHost = host
  }
  positionKeyBadge(input)
}

function captureCredentialsFromContext(root?: ParentNode): { username: string; password: string } | null {
  const pwInputs = getVisiblePasswordInputs(root || document)
  const filledPw = pwInputs.find((p) => p.value.length > 0)
  if (filledPw) {
    const userInput = findUsernameInputForPassword(filledPw)
    const username = (userInput?.value || lastTypedUsername || '').trim()
    return { username, password: filledPw.value }
  }
  if (lastTypedPassword && Date.now() - lastTypedAt < 60_000) {
    return { username: lastTypedUsername.trim(), password: lastTypedPassword }
  }
  return null
}

function emitCapturedCredentials(root?: ParentNode): void {
  const creds = captureCredentialsFromContext(root)
  if (!creds || !creds.password) return
  const origin = window.location.origin
  if (!origin || !/^https?:\/\//i.test(origin)) return
  const sig = `${origin}|${creds.username}|${creds.password}`
  if (sig === lastSubmittedSignature) return
  lastSubmittedSignature = sig
  ipcRenderer.send(PAGE_PASSWORD_SUBMITTED, {
    url: window.location.href,
    title: document.title || window.location.hostname,
    username: creds.username,
    password: creds.password
  })
}

document.addEventListener(
  'focusin',
  (ev) => {
    const target = ev.target
    if (target instanceof HTMLInputElement && isAuthField(target)) {
      autofillArrowUsed = false
      showKeyBadgeForInput(target)
      sendAutofillFocus(target)
    } else {
      if (keyBadgeHost) {
        keyBadgeHideTimer = setTimeout(removeKeyBadge, 180)
      }
      scheduleAutofillBlur()
    }
  },
  true
)

document.addEventListener(
  'mousedown',
  (ev) => {
    if (ev.button !== 0) return
    const target = ev.target
    if (target instanceof HTMLInputElement && isAuthField(target)) {
      autofillArrowUsed = false
      showKeyBadgeForInput(target)
      sendAutofillFocus(target)
    }
  },
  true
)

document.addEventListener(
  'focusout',
  () => {
    if (keyBadgeHost) {
      keyBadgeHideTimer = setTimeout(removeKeyBadge, 180)
    }
    scheduleAutofillBlur()
  },
  true
)

document.addEventListener(
  'input',
  (ev) => {
    const target = ev.target
    if (!(target instanceof HTMLInputElement)) return
    if (target.type === 'password') {
      lastTypedPassword = target.value
      lastTypedAt = Date.now()
      const userEl = findUsernameInputForPassword(target)
      if (userEl && userEl.value.trim()) {
        lastTypedUsername = userEl.value.trim()
      }
    } else if ((isUsernameCandidate(target) || target === activeAuthInput) && target.value.trim()) {
      lastTypedUsername = target.value.trim()
      lastTypedAt = Date.now()
    }
    if (target.value !== autofilledValues.get(target)) {
      autofilledValues.delete(target)
    }
    if (target === activeAuthInput && target.type !== 'password' && Date.now() >= suppressAutofillPopupUntil) {
      if (autofillDropdownRequested || target.value === '') {
        if (autofillInputTimer) clearTimeout(autofillInputTimer)
        autofillInputTimer = setTimeout(() => {
          autofillInputTimer = null
          if (activeAuthInput === target && document.activeElement === target) {
            sendAutofillFocus(target)
          }
        }, 45)
      }
    }
  },
  true
)

document.addEventListener(
  'submit',
  (ev) => {
    const form = ev.target instanceof HTMLFormElement ? ev.target : undefined
    emitCapturedCredentials(form)
    if (autofillDropdownRequested) {
      autofillDropdownRequested = false
      ipcRenderer.send(PAGE_PASSWORD_INPUT_BLUR)
    }
  },
  true
)

document.addEventListener(
  'keydown',
  (ev) => {
    const target = ev.target
    if (!(target instanceof HTMLInputElement)) return
    if (autofillDropdownRequested && target === activeAuthInput) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault()
        autofillArrowUsed = true
        ipcRenderer.send(PAGE_PASSWORD_INPUT_KEY, ev.key)
        return
      }
      if (ev.key === 'Escape') {
        autofillDropdownRequested = false
        autofillArrowUsed = false
        ipcRenderer.send(PAGE_PASSWORD_INPUT_KEY, 'Escape')
        return
      }
      if (ev.key === 'Enter' && autofillArrowUsed) {
        ev.preventDefault()
        autofillArrowUsed = false
        ipcRenderer.send(PAGE_PASSWORD_INPUT_KEY, 'Enter')
        return
      }
    }
    if (ev.key !== 'Enter') return
    if (isAuthField(target)) {
      emitCapturedCredentials(findScopeContainer(target))
    }
  },
  true
)

document.addEventListener(
  'click',
  (ev) => {
    const target = ev.target as HTMLElement | null
    if (!target) return
    const btn = target.closest('button, input[type="submit"], [role="button"]') as HTMLElement | null
    if (!btn) return
    const pwList = getVisiblePasswordInputs(document)
    if (pwList.some((p) => p.value.length > 0)) {
      const scope = pwList[0] ? findScopeContainer(pwList[0]) : document
      emitCapturedCredentials(scope)
    }
  },
  true
)

window.addEventListener(
  'pagehide',
  () => {
    emitCapturedCredentials(document)
    removeKeyBadge()
    if (autofillDropdownRequested) {
      autofillDropdownRequested = false
      ipcRenderer.send(PAGE_PASSWORD_INPUT_BLUR)
    }
  },
  true
)

window.addEventListener(
  'scroll',
  () => {
    if (activeAuthInput && keyBadgeHost) {
      positionKeyBadge(activeAuthInput)
    }
    if (activeAuthInput && autofillDropdownRequested && document.activeElement === activeAuthInput) {
      sendAutofillFocus(activeAuthInput)
    }
  },
  { passive: true, capture: true }
)

window.addEventListener(
  'resize',
  () => {
    if (activeAuthInput && keyBadgeHost) {
      positionKeyBadge(activeAuthInput)
    }
    if (activeAuthInput && autofillDropdownRequested && document.activeElement === activeAuthInput) {
      sendAutofillFocus(activeAuthInput)
    }
  },
  { passive: true }
)

ipcRenderer.on(
  PAGE_PASSWORD_FILL,
  (
    _ev,
    payload: { username?: string; password?: string; totpCode?: string; generatedPassword?: string }
  ) => {
    if (!payload) return
    suppressAutofillPopupUntil = Date.now() + 900
    autofillDropdownRequested = false
    autofillArrowUsed = false
    if (autofillInputTimer) {
      clearTimeout(autofillInputTimer)
      autofillInputTimer = null
    }
    if (autofillBlurTimer) {
      clearTimeout(autofillBlurTimer)
      autofillBlurTimer = null
    }
    if (payload.generatedPassword) {
      const scope = activeAuthInput ? findScopeContainer(activeAuthInput) : document
      const pwInputs = getVisiblePasswordInputs(scope)
      const targets = pwInputs.length > 0 ? pwInputs.slice(0, 2) : activeAuthInput ? [activeAuthInput] : []
      for (const el of targets) {
        autofilledValues.set(el, payload.generatedPassword)
        setNativeInputValue(el, payload.generatedPassword)
      }
      lastTypedPassword = payload.generatedPassword
      lastTypedAt = Date.now()
      return
    }

    const scope = activeAuthInput ? findScopeContainer(activeAuthInput) : document
    let pwInputs = getVisiblePasswordInputs(scope)
    if (pwInputs.length === 0) {
      pwInputs = getVisiblePasswordInputs(document)
    }

    const primaryPw =
      activeAuthInput && activeAuthInput.type === 'password'
        ? activeAuthInput
        : pwInputs[0] || null

    let userEl: HTMLInputElement | null = null
    if (activeAuthInput && activeAuthInput.type !== 'password' && isVisibleInput(activeAuthInput)) {
      userEl = activeAuthInput
    } else if (primaryPw) {
      userEl = findUsernameInputForPassword(primaryPw)
    } else {
      const all = Array.from(document.querySelectorAll('input')).filter(isVisibleInput)
      userEl = all.find(isUsernameCandidate) || null
    }

    if (userEl && typeof payload.username === 'string' && payload.username) {
      autofilledValues.set(userEl, payload.username)
      setNativeInputValue(userEl, payload.username)
      lastTypedUsername = payload.username
    }
    if (primaryPw && typeof payload.password === 'string' && payload.password) {
      autofilledValues.set(primaryPw, payload.password)
      setNativeInputValue(primaryPw, payload.password)
      lastTypedPassword = payload.password
      lastTypedAt = Date.now()
      // Suppress redundant save prompt when filling an already-saved credential
      lastSubmittedSignature = `${window.location.origin}|${payload.username || ''}|${payload.password}`
    }
    if (payload.totpCode) {
      const otpEl = findOtpInput()
      if (otpEl) {
        setNativeInputValue(otpEl, payload.totpCode)
      }
    }
  }
)

// ==================== 5. General Form Profile Autofill (Name / Email / Phone / Address / Company / Tax) ====================
ipcRenderer.on(
  PAGE_AUTOFILL_PROFILE,
  (
    _ev,
    profile: {
      fullName?: string
      email?: string
      phone?: string
      company?: string
      address?: string
      city?: string
      postalCode?: string
      taxId?: string
    }
  ) => {
    if (!profile) return
    const fields = Array.from(document.querySelectorAll('input, textarea'))
    for (const node of fields) {
      if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) continue
      if (node.disabled || node.readOnly) continue
      if (node instanceof HTMLInputElement) {
        const t = (node.type || 'text').toLowerCase()
        if (['password', 'hidden', 'submit', 'button', 'checkbox', 'radio', 'file'].includes(t)) {
          continue
        }
      }
      const rect = node.getBoundingClientRect()
      if (rect.width < 24 || rect.height < 14) continue

      const ac = (node.autocomplete || '').toLowerCase()
      const hint = `${ac} ${node.name || ''} ${node.id || ''} ${node.placeholder || ''} ${node.getAttribute('aria-label') || ''}`.toLowerCase()

      let valueToSet = ''
      if (profile.email && (ac.includes('email') || (node instanceof HTMLInputElement && node.type === 'email') || /email|e-mail|邮箱/.test(hint))) {
        valueToSet = profile.email
      } else if (profile.phone && (ac.includes('tel') || (node instanceof HTMLInputElement && node.type === 'tel') || /phone|mobile|tel|手机|电话/.test(hint))) {
        valueToSet = profile.phone
      } else if (profile.postalCode && (ac.includes('postal-code') || /zip|postal|postcode|邮编/.test(hint))) {
        valueToSet = profile.postalCode
      } else if (profile.city && (ac.includes('address-level2') || /city|城市|市/.test(hint))) {
        valueToSet = profile.city
      } else if (profile.taxId && /tax|invoice|credit.?code|税号|纳税人/.test(hint)) {
        valueToSet = profile.taxId
      } else if (profile.company && (ac.includes('organization') || /company|org|firm|抬头|公司|单位/.test(hint))) {
        valueToSet = profile.company
      } else if (profile.address && (ac.includes('street-address') || ac.includes('address-line') || /address|addr|street|地址|街道|收货/.test(hint))) {
        valueToSet = profile.address
      } else if (profile.fullName && (ac.includes('name') || /fullname|full_name|contact|receiver|姓名|收件人|联系人/.test(hint))) {
        valueToSet = profile.fullName
      }

      if (valueToSet) {
        if (node instanceof HTMLInputElement) {
          setNativeInputValue(node, valueToSet)
        } else {
          const proto = window.HTMLTextAreaElement?.prototype
          const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : undefined
          if (setter) setter.call(node, valueToSet)
          else node.value = valueToSet
          node.dispatchEvent(new Event('input', { bubbles: true }))
          node.dispatchEvent(new Event('change', { bubbles: true }))
        }
      }
    }
  }
)

// ==================== 6. Ego-Style Agent Live Control HUD, Interaction Lock & Virtual Cursor ====================
interface AgentHudStatePayload {
  spaceId: string
  mode: 'inactive' | 'agent-controlling' | 'user-controlling'
  source: 'mcp' | 'autopilot'
  taskTitle: string
  statusText: string
  handoffReason?: string
  topBannerText?: string
  cursor?: {
    x?: number
    y?: number
    label?: string
    kind?: 'move' | 'click' | 'fill' | 'scroll' | 'browse'
    seq: number
  }
}

interface AgentCursorPayload {
  x?: number
  y?: number
  label?: string
  kind?: 'move' | 'click' | 'fill' | 'scroll' | 'browse'
  seq: number
}

let agentHudState: AgentHudStatePayload | null = null
let agentShieldBypassed = false
let agentHostEl: HTMLDivElement | null = null
let lastEdit = -Infinity
window.addEventListener('input', event => {
  if (!event.isTrusted || performance.now() - lastEdit < 2000) return
  lastEdit = performance.now()
  ipcRenderer.send('page:editing')
}, true)
let suppressHud = false
ipcRenderer.on('page:agent-hud-suppress', (_, hidden: boolean) => {
  suppressHud = hidden
  if (hidden) agentHostEl?.style.setProperty('display', 'none', 'important')
  else agentHostEl?.style.removeProperty('display')
})
let agentShadow: ShadowRoot | null = null
let agentAuraEl: HTMLDivElement | null = null
let agentShieldEl: HTMLDivElement | null = null
let agentTopPillEl: HTMLDivElement | null = null
let agentTopPillTextEl: HTMLSpanElement | null = null
let agentCursorWrapEl: HTMLDivElement | null = null
let agentCursorPointerEl: HTMLDivElement | null = null
let agentCursorLabelEl: HTMLDivElement | null = null
let agentRippleLayerEl: HTMLDivElement | null = null
let agentDockEl: HTMLDivElement | null = null
let agentSpinnerEl: HTMLDivElement | null = null
let agentTitleEl: HTMLDivElement | null = null
let agentSubEl: HTMLDivElement | null = null
let agentToggleBtnEl: HTMLButtonElement | null = null
let agentHintTimer: ReturnType<typeof setTimeout> | null = null
let agentCursorX = 0
let agentCursorY = 0
let agentCursorInitialized = false
let agentLastCursorSeq = -1
let agentDockOffsetX = 0
let agentDockOffsetY = 0

function isAgentLockActive(): boolean {
  return Boolean(agentHudState && agentHudState.mode === 'agent-controlling' && !agentShieldBypassed)
}

function showTemporaryTopHint(message: string, durationMs = 2200): void {
  if (!agentTopPillEl || !agentTopPillTextEl) return
  agentTopPillTextEl.textContent = message
  agentTopPillEl.classList.add('visible')
  if (agentHintTimer) clearTimeout(agentHintTimer)
  agentHintTimer = setTimeout(() => {
    agentHintTimer = null
    if (!agentTopPillEl || !agentTopPillTextEl) return
    if (agentHudState?.topBannerText) {
      agentTopPillTextEl.textContent = agentHudState.topBannerText
      agentTopPillEl.classList.add('visible')
    } else {
      agentTopPillEl.classList.remove('visible')
    }
  }, durationMs)
}

function pulseTakeoverButton(): void {
  if (!agentToggleBtnEl) return
  agentToggleBtnEl.classList.remove('pulse-hint')
  void agentToggleBtnEl.offsetWidth
  agentToggleBtnEl.classList.add('pulse-hint')
}

function spawnCursorRipple(x: number, y: number, kind: 'click' | 'fill' = 'click'): void {
  if (!agentRippleLayerEl) return
  const ring = document.createElement('div')
  ring.className = kind === 'fill' ? 'ripple fill' : 'ripple'
  ring.style.left = `${x}px`
  ring.style.top = `${y}px`
  agentRippleLayerEl.appendChild(ring)
  setTimeout(() => {
    try {
      ring.remove()
    } catch {
      // Ignore
    }
  }, 520)
}

function applyAgentCursor(payload: AgentCursorPayload): void {
  if (!agentCursorWrapEl || !agentCursorLabelEl || !agentCursorPointerEl) return
  if (typeof payload.seq === 'number' && payload.seq === agentLastCursorSeq) return
  if (typeof payload.seq === 'number') agentLastCursorSeq = payload.seq

  const vw = Math.max(320, window.innerWidth || 1280)
  const vh = Math.max(240, window.innerHeight || 800)

  let targetX: number
  let targetY: number
  if (typeof payload.x === 'number' && typeof payload.y === 'number') {
    targetX = Math.max(12, Math.min(vw - 24, payload.x))
    targetY = Math.max(12, Math.min(vh - 72, payload.y))
  } else {
    // Organic browsing position across the center-right viewport
    const seed = (payload.seq || 1) * 1.6180339
    const fracX = 0.42 + ((seed * 37) % 1) * 0.28
    const fracY = 0.34 + ((seed * 53) % 1) * 0.28
    targetX = Math.round(vw * fracX)
    targetY = Math.round(vh * fracY)
  }

  if (!agentCursorInitialized) {
    agentCursorInitialized = true
    agentCursorX = Math.round(vw * 0.5)
    agentCursorY = Math.round(vh * 0.52)
    agentCursorWrapEl.style.transition = 'none'
    agentCursorWrapEl.style.transform = `translate3d(${agentCursorX}px, ${agentCursorY}px, 0)`
    void agentCursorWrapEl.offsetWidth
    agentCursorWrapEl.style.transition = ''
  }

  agentCursorX = targetX
  agentCursorY = targetY
  agentCursorWrapEl.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`
  agentCursorWrapEl.classList.add('visible')

  const label = (payload.label || '正在浏览网页').trim().slice(0, 36)
  agentCursorLabelEl.textContent = label

  // Flip badge to left side when near right viewport edge
  if (targetX > vw - 190) {
    agentCursorWrapEl.classList.add('flip-left')
  } else {
    agentCursorWrapEl.classList.remove('flip-left')
  }

  if (payload.kind === 'click' || payload.kind === 'fill') {
    const kind = payload.kind
    setTimeout(() => {
      if (!agentCursorPointerEl || agentHudState?.mode !== 'agent-controlling') return
      agentCursorPointerEl.classList.remove('pressing')
      void agentCursorPointerEl.offsetWidth
      agentCursorPointerEl.classList.add('pressing')
      spawnCursorRipple(targetX, targetY, kind)
    }, 180)
  }
}

function mountAgentHudIfNeeded(): boolean {
  const rootTarget = document.documentElement || document.body
  if (!rootTarget) return false
  if (agentHostEl && agentHostEl.isConnected && agentShadow) return true

  const existing = document.getElementById('__lucent_agent_hud__')
  if (existing) {
    try {
      existing.remove()
    } catch {
      // Ignore
    }
  }

  const host = document.createElement('div')
  host.id = '__lucent_agent_hud__'
  host.setAttribute('data-lucent-internal', 'agent-hud')
  host.style.cssText =
    'position:fixed !important;inset:0 !important;width:100vw !important;height:100vh !important;z-index:2147483647 !important;pointer-events:none !important;contain:layout style;'

  const shadow = host.attachShadow({ mode: 'closed' })
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
      }
      * { box-sizing: border-box; }

      .aura {
        position: fixed;
        inset: 0;
        pointer-events: none;
        opacity: 0;
        transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 320ms ease, border-color 320ms ease;
        border: 1.5px solid transparent;
      }
      .aura.agent {
        opacity: 1;
        border-color: rgba(88, 172, 255, 0.68);
        box-shadow:
          inset 0 0 32px 7px rgba(45, 146, 255, 0.68),
          inset 0 0 96px 15px rgba(31, 106, 245, 0.34);
      }
      @media (prefers-reduced-motion: no-preference) {
        .aura.agent {
          animation: lucent-aura-breathe 3.2s steps(16) infinite;
        }
      }
      .aura.user {
        opacity: 1;
        border-color: rgba(88, 172, 255, 0.34);
        box-shadow:
          inset 0 0 20px 3px rgba(45, 140, 255, 0.30),
          inset 0 0 56px 8px rgba(29, 98, 235, 0.12);
        animation: none;
      }
      /* Composite one painted glow instead of rasterizing two full-page blurs every frame. */
      @keyframes lucent-aura-breathe {
        0%, 100% { opacity: 0.74; }
        50% { opacity: 1; }
      }

      .shield {
        position: fixed;
        inset: 0;
        pointer-events: none;
        display: none;
        cursor: default;
        background: transparent;
      }
      .shield.locked {
        display: block;
        pointer-events: auto;
      }

      .top-pill {
        position: fixed;
        top: 14px;
        left: 50%;
        transform: translate3d(-50%, -12px, 0) scale(0.96);
        opacity: 0;
        pointer-events: none;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 8px 15px;
        border-radius: 9999px;
        background: rgba(255, 255, 255, 0.94);
        color: #111827;
        font-size: 12px;
        font-weight: 500;
        letter-spacing: 0.01em;
        border: 1px solid rgba(15, 23, 42, 0.08);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.24), 0 2px 6px rgba(0, 0, 0, 0.12);
        backdrop-filter: blur(16px) saturate(160%);
        transition: opacity 220ms ease, transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
        max-width: min(560px, 82vw);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .top-pill.visible {
        opacity: 1;
        transform: translate3d(-50%, 0, 0) scale(1);
      }
      .top-pill-icon {
        width: 15px;
        height: 15px;
        border-radius: 9999px;
        border: 1.5px solid #475569;
        color: #334155;
        font-size: 10px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .ripple-layer {
        position: fixed;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
      }
      .ripple {
        position: fixed;
        width: 28px;
        height: 28px;
        margin-left: -14px;
        margin-top: -14px;
        border-radius: 9999px;
        border: 2px solid rgba(96, 182, 255, 0.95);
        background: radial-gradient(circle, rgba(56, 152, 255, 0.36) 0%, transparent 70%);
        animation: lucent-ripple-out 460ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }
      .ripple.fill {
        border-color: rgba(52, 211, 153, 0.92);
        background: radial-gradient(circle, rgba(52, 211, 153, 0.30) 0%, transparent 70%);
      }
      @keyframes lucent-ripple-out {
        0% { transform: scale(0.35); opacity: 0.95; }
        100% { transform: scale(2.45); opacity: 0; }
      }

      .cursor-wrap {
        position: fixed;
        left: 0;
        top: 0;
        pointer-events: none;
        opacity: 0;
        transform: translate3d(50vw, 48vh, 0);
        transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
        will-change: transform, opacity;
      }
      .cursor-wrap.visible {
        opacity: 1;
      }
      .cursor-halo {
        position: absolute;
        left: -16px;
        top: -16px;
        width: 38px;
        height: 38px;
        border-radius: 9999px;
        background: radial-gradient(circle, rgba(56, 152, 255, 0.34) 0%, transparent 72%);
        pointer-events: none;
      }
      .cursor-pointer {
        position: relative;
        width: 22px;
        height: 24px;
        margin-left: -4px;
        margin-top: -3px;
        transform-origin: 4px 3px;
        filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.52));
        transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .cursor-pointer.pressing {
        animation: lucent-cursor-press 260ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes lucent-cursor-press {
        0% { transform: scale(1); }
        40% { transform: scale(0.82); }
        100% { transform: scale(1); }
      }
      .cursor-label {
        position: absolute;
        left: 16px;
        top: 17px;
        padding: 4px 10px;
        border-radius: 9px;
        background: rgba(15, 21, 33, 0.88);
        color: rgba(248, 250, 252, 0.96);
        font-size: 11.5px;
        font-weight: 500;
        line-height: 1.3;
        white-space: nowrap;
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
        backdrop-filter: blur(12px);
      }
      .cursor-wrap.flip-left .cursor-label {
        left: auto;
        right: 12px;
      }

      .dock {
        position: fixed;
        left: 50%;
        bottom: 18px;
        transform: translate3d(-50%, 18px, 0) scale(0.95);
        opacity: 0;
        pointer-events: none;
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 9px 12px 9px 10px;
        border-radius: 16px;
        background: rgba(14, 19, 30, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, 0.14),
          0 16px 44px rgba(0, 0, 0, 0.52),
          0 4px 12px rgba(0, 0, 0, 0.28);
        backdrop-filter: blur(20px) saturate(180%);
        color: #f8fafc;
        user-select: none;
        transition: opacity 240ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .dock.visible {
        opacity: 1;
        pointer-events: auto;
      }
      .grip {
        display: flex;
        flex-direction: column;
        gap: 2.5px;
        padding: 4px 2px;
        cursor: grab;
        opacity: 0.38;
        transition: opacity 150ms ease;
      }
      .grip:hover { opacity: 0.78; }
      .grip:active { cursor: grabbing; }
      .grip span {
        display: flex;
        gap: 2.5px;
      }
      .grip i {
        display: block;
        width: 2.5px;
        height: 2.5px;
        border-radius: 9999px;
        background: #cbd5e1;
      }

      .spinner {
        width: 18px;
        height: 18px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .spinner svg {
        width: 18px;
        height: 18px;
      }
      @media (prefers-reduced-motion: no-preference) {
        .dock.visible .spinner:not(.paused) svg {
          animation: lucent-spin 1.15s steps(30) infinite;
        }
      }
      .spinner.paused svg {
        opacity: 0.72;
      }
      @keyframes lucent-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      .meta {
        display: flex;
        flex-direction: column;
        min-width: 140px;
        max-width: 250px;
        gap: 1.5px;
        margin-right: 4px;
      }
      .meta-title {
        font-size: 12.5px;
        font-weight: 600;
        color: rgba(248, 250, 252, 0.96);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.3;
      }
      .meta-sub {
        font-size: 11px;
        font-weight: 500;
        color: #60a5fa;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.25;
      }
      .meta-sub.user {
        color: #7dd3fc;
      }
      .meta-sub.attention {
        color: #fbbf24;
      }

      .actions {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-shrink: 0;
      }
      .btn {
        appearance: none;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.10);
        color: rgba(248, 250, 252, 0.96);
        height: 30px;
        padding: 0 13px;
        border-radius: 9px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 150ms ease, border-color 150ms ease, transform 120ms ease, box-shadow 200ms ease;
        white-space: nowrap;
        font-family: inherit;
      }
      .btn:hover {
        background: rgba(255, 255, 255, 0.19);
        border-color: rgba(255, 255, 255, 0.26);
      }
      .btn:active {
        transform: scale(0.95);
      }
      .btn-handback {
        background: rgba(56, 152, 255, 0.24);
        border-color: rgba(96, 178, 255, 0.48);
        color: #e0f2fe;
      }
      .btn-handback:hover {
        background: rgba(56, 152, 255, 0.38);
        border-color: rgba(125, 200, 255, 0.72);
      }
      .btn-stop {
        background: rgba(239, 68, 68, 0.16);
        border-color: rgba(248, 113, 113, 0.30);
        color: #fca5a5;
      }
      .btn-stop:hover {
        background: rgba(239, 68, 68, 0.30);
        border-color: rgba(248, 113, 113, 0.54);
        color: #fecaca;
      }
      .btn.pulse-hint {
        animation: lucent-btn-pulse 520ms ease;
      }
      @keyframes lucent-btn-pulse {
        0% { box-shadow: 0 0 0 0 rgba(96, 165, 250, 0.85); }
        100% { box-shadow: 0 0 0 11px rgba(96, 165, 250, 0); }
      }
    </style>

    <div class="aura" id="aura"></div>
    <div class="shield" id="shield"></div>
    <div class="ripple-layer" id="ripples"></div>

    <div class="top-pill" id="topPill">
      <span class="top-pill-icon">i</span>
      <span id="topPillText"></span>
    </div>

    <div class="cursor-wrap" id="cursorWrap">
      <div class="cursor-halo"></div>
      <div class="cursor-pointer" id="cursorPointer">
        <svg viewBox="0 0 24 24" width="21" height="23" fill="none">
          <path d="M4.2 2.8L19.6 11.4L12.6 13.5L9.1 20.1L4.2 2.8Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.75" stroke-linejoin="round"/>
        </svg>
      </div>
      <div class="cursor-label" id="cursorLabel">正在浏览网页</div>
    </div>

    <div class="dock" id="dock">
      <div class="grip" id="grip" title="拖动调整悬浮条位置">
        <span><i></i><i></i></span>
        <span><i></i><i></i></span>
        <span><i></i><i></i></span>
      </div>
      <div class="spinner" id="spinner">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">
          <path d="M12 2.5v3.2" stroke-opacity="1"/>
          <path d="M18.7 5.3l-2.3 2.3" stroke-opacity="0.85"/>
          <path d="M21.5 12h-3.2" stroke-opacity="0.7"/>
          <path d="M18.7 18.7l-2.3-2.3" stroke-opacity="0.55"/>
          <path d="M12 21.5v-3.2" stroke-opacity="0.4"/>
          <path d="M5.3 18.7l2.3-2.3" stroke-opacity="0.28"/>
          <path d="M2.5 12h3.2" stroke-opacity="0.18"/>
          <path d="M5.3 5.3l2.3 2.3" stroke-opacity="0.12"/>
        </svg>
      </div>
      <div class="meta">
        <div class="meta-title" id="title">Lucent Agent</div>
        <div class="meta-sub" id="sub">Agent 正在控制</div>
      </div>
      <div class="actions">
        <button type="button" class="btn" id="toggleBtn">接管</button>
        <button type="button" class="btn btn-stop" id="stopBtn">终止任务</button>
      </div>
    </div>
  `

  rootTarget.appendChild(host)
  agentHostEl = host
  if (suppressHud) host.style.setProperty('display', 'none', 'important')
  agentShadow = shadow
  agentAuraEl = shadow.getElementById('aura') as HTMLDivElement
  agentShieldEl = shadow.getElementById('shield') as HTMLDivElement
  agentTopPillEl = shadow.getElementById('topPill') as HTMLDivElement
  agentTopPillTextEl = shadow.getElementById('topPillText') as HTMLSpanElement
  agentCursorWrapEl = shadow.getElementById('cursorWrap') as HTMLDivElement
  agentCursorPointerEl = shadow.getElementById('cursorPointer') as HTMLDivElement
  agentCursorLabelEl = shadow.getElementById('cursorLabel') as HTMLDivElement
  agentRippleLayerEl = shadow.getElementById('ripples') as HTMLDivElement
  agentDockEl = shadow.getElementById('dock') as HTMLDivElement
  agentSpinnerEl = shadow.getElementById('spinner') as HTMLDivElement
  agentTitleEl = shadow.getElementById('title') as HTMLDivElement
  agentSubEl = shadow.getElementById('sub') as HTMLDivElement
  agentToggleBtnEl = shadow.getElementById('toggleBtn') as HTMLButtonElement
  const stopBtn = shadow.getElementById('stopBtn') as HTMLButtonElement
  const gripEl = shadow.getElementById('grip') as HTMLDivElement

  // Shield intercepts all user pointer & wheel attempts while Agent is controlling
  const blockUserPointer = (ev: Event): void => {
    if (!isAgentLockActive()) return
    ev.preventDefault()
    ev.stopPropagation()
    if (ev.type === 'mousedown' || ev.type === 'pointerdown') {
      pulseTakeoverButton()
      showTemporaryTopHint('Agent 正在控制页面 · 点击下方「接管」即可切换为手动操作', 2000)
    }
  }
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart']) {
    agentShieldEl.addEventListener(type, blockUserPointer, { passive: false })
  }

  agentToggleBtnEl.addEventListener('click', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    const nextAction = agentHudState?.mode === 'user-controlling' ? 'handback' : 'takeover'
    ipcRenderer.send(PAGE_AGENT_CONTROL_ACTION, { action: nextAction })
  })

  stopBtn.addEventListener('click', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    ipcRenderer.send(PAGE_AGENT_CONTROL_ACTION, { action: 'stop' })
  })

  // Allow user to smoothly drag the bottom control capsule if it covers a page button
  gripEl.addEventListener('pointerdown', (startEv) => {
    if (!agentDockEl) return
    startEv.preventDefault()
    startEv.stopPropagation()
    const sx = startEv.clientX
    const sy = startEv.clientY
    const baseX = agentDockOffsetX
    const baseY = agentDockOffsetY
    agentDockEl.style.transition = 'none'
    const onMove = (moveEv: PointerEvent): void => {
      if (!agentDockEl) return
      agentDockOffsetX = baseX + (moveEv.clientX - sx)
      agentDockOffsetY = baseY + (moveEv.clientY - sy)
      agentDockEl.style.transform = `translate3d(calc(-50% + ${agentDockOffsetX}px), ${agentDockOffsetY}px, 0) scale(1)`
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      if (agentDockEl) agentDockEl.style.transition = ''
    }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
  })

  return true
}

function renderAgentHud(): void {
  const state = agentHudState
  if (!state || state.mode === 'inactive') {
    if (agentHintTimer) {
      clearTimeout(agentHintTimer)
      agentHintTimer = null
    }
    if (agentAuraEl) agentAuraEl.className = 'aura'
    if (agentShieldEl) agentShieldEl.className = 'shield'
    if (agentTopPillEl) agentTopPillEl.classList.remove('visible')
    if (agentCursorWrapEl) agentCursorWrapEl.classList.remove('visible')
    if (agentDockEl) {
      agentDockEl.classList.remove('visible')
      agentDockEl.style.transform = `translate3d(calc(-50% + ${agentDockOffsetX}px), calc(${agentDockOffsetY}px + 18px), 0) scale(0.95)`
    }
    return
  }

  if (!mountAgentHudIfNeeded()) return

  const isAgent = state.mode === 'agent-controlling'
  if (!isAgent && agentHintTimer) {
    clearTimeout(agentHintTimer)
    agentHintTimer = null
  }
  if (agentAuraEl) {
    agentAuraEl.className = isAgent ? 'aura agent' : 'aura user'
  }
  if (agentShieldEl) {
    agentShieldEl.className = isAgent && !agentShieldBypassed ? 'shield locked' : 'shield'
  }
  if (agentDockEl) {
    agentDockEl.classList.add('visible')
    agentDockEl.style.transform = `translate3d(calc(-50% + ${agentDockOffsetX}px), ${agentDockOffsetY}px, 0) scale(1)`
  }
  if (agentSpinnerEl) {
    agentSpinnerEl.className = isAgent ? 'spinner' : 'spinner paused'
  }
  if (agentTitleEl) {
    agentTitleEl.textContent = state.taskTitle || 'Lucent Agent 任务'
    agentTitleEl.title = state.taskTitle || ''
  }
  if (agentSubEl) {
    if (isAgent) {
      agentSubEl.textContent = state.statusText || 'Agent 正在控制'
      agentSubEl.className = 'meta-sub'
    } else if (state.handoffReason) {
      agentSubEl.textContent = `你正在控制 · ${state.handoffReason}`
      agentSubEl.className = 'meta-sub attention'
    } else {
      agentSubEl.textContent = '你正在控制'
      agentSubEl.className = 'meta-sub user'
    }
  }
  if (agentToggleBtnEl) {
    if (isAgent) {
      agentToggleBtnEl.textContent = '接管'
      agentToggleBtnEl.className = 'btn'
      agentToggleBtnEl.title = '切换为你手动操作当前网页'
    } else {
      agentToggleBtnEl.textContent = '交还给 Agent'
      agentToggleBtnEl.className = 'btn btn-handback'
      agentToggleBtnEl.title = '将控制权交还给 Agent 继续执行'
    }
  }

  if (agentTopPillEl && agentTopPillTextEl && !agentHintTimer) {
    if (state.topBannerText) {
      agentTopPillTextEl.textContent = state.topBannerText
      agentTopPillEl.classList.add('visible')
    } else {
      agentTopPillEl.classList.remove('visible')
    }
  }

  if (isAgent) {
    if (state.cursor) {
      applyAgentCursor(state.cursor)
    } else if (agentCursorWrapEl && !agentCursorInitialized) {
      applyAgentCursor({ label: '正在浏览网页', kind: 'browse', seq: 0 })
    } else if (agentCursorWrapEl) {
      agentCursorWrapEl.classList.add('visible')
    }
  } else if (agentCursorWrapEl) {
    agentCursorWrapEl.classList.remove('visible')
  }
}

// Block user keyboard typing into page inputs while Agent is actively controlling
window.addEventListener(
  'keydown',
  (ev) => {
    if (!isAgentLockActive()) return
    // Always allow browser-level space switching (Alt+S) and DevTools / Escape takeover hint
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.key === 'F12' || ev.key === 'F11') return
    ev.preventDefault()
    ev.stopPropagation()
    if (ev.key === 'Escape') {
      pulseTakeoverButton()
      showTemporaryTopHint('点击下方「接管」或「终止任务」即可结束 Agent 锁定', 2000)
    }
  },
  true
)

document.addEventListener('DOMContentLoaded', () => {
  if (agentHudState && agentHudState.mode !== 'inactive') {
    renderAgentHud()
  }
})

ipcRenderer.on(PAGE_AGENT_CONTROL_STATE, (_ev, state: AgentHudStatePayload | null) => {
  agentHudState = state
  if (!state || state.mode === 'inactive') {
    agentCursorInitialized = false
    agentLastCursorSeq = -1
  }
  renderAgentHud()
})

ipcRenderer.on(PAGE_AGENT_CURSOR_ACTION, (_ev, payload: AgentCursorPayload) => {
  if (!payload) return
  if (agentHudState && agentHudState.mode === 'agent-controlling') {
    if (mountAgentHudIfNeeded()) {
      applyAgentCursor(payload)
    }
  }
})

ipcRenderer.on(PAGE_AGENT_SHIELD_BYPASS, (_ev, bypass: boolean) => {
  agentShieldBypassed = Boolean(bypass)
  if (agentShieldEl) {
    agentShieldEl.className = isAgentLockActive() ? 'shield locked' : 'shield'
  }
})

// ==================== 6. Inline Ghost Writer (Alt+/ or Ctrl+Shift+Space or //ai) ====================
let gwHostEl: HTMLDivElement | null = null
let gwShadow: ShadowRoot | null = null
let gwPanelEl: HTMLDivElement | null = null
let gwPromptInput: HTMLInputElement | null = null
let gwStatusEl: HTMLDivElement | null = null
let gwPreviewEl: HTMLDivElement | null = null
let gwFooterEl: HTMLDivElement | null = null
let gwTargetEl: HTMLElement | null = null
let gwActiveReqId = ''
let gwGeneratedText = ''
let gwOpen = false

function isGhostWritableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.closest('#__lucent_agent_hud__,#__lucent_ghost_writer__,#__lucent_workflow_rec__')) return false
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly
  if (el instanceof HTMLInputElement) {
    const t = (el.type || 'text').toLowerCase()
    if (['password', 'hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'range', 'color', 'date'].includes(t)) {
      return false
    }
    return !el.disabled && !el.readOnly
  }
  if (el.isContentEditable) return true
  return false
}

function getEditableText(el: HTMLElement): { selected: string; full: string } {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const full = el.value || ''
    const start = el.selectionStart ?? 0
    const end = el.selectionEnd ?? 0
    const selected = end > start ? full.slice(start, end) : ''
    return { selected, full }
  }
  const sel = window.getSelection()
  const selected = sel ? sel.toString() : ''
  const full = (el.innerText || el.textContent || '').trim()
  return { selected, full }
}

function applyTextToEditable(el: HTMLElement, text: string, mode: 'replace' | 'append'): void {
  el.focus()
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const proto =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const desc = Object.getOwnPropertyDescriptor(proto, 'value')
    const cur = el.value || ''
    let nextVal: string
    if (mode === 'replace') {
      const s = el.selectionStart ?? 0
      const e = el.selectionEnd ?? 0
      nextVal = e > s ? cur.slice(0, s) + text + cur.slice(e) : text
    } else {
      nextVal = cur ? `${cur}\n${text}` : text
    }
    if (desc && desc.set) desc.set.call(el, nextVal)
    else el.value = nextVal
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return
  }

  if (el.isContentEditable) {
    if (mode === 'replace') {
      const sel = window.getSelection()
      if (!sel || sel.toString().length === 0) {
        const range = document.createRange()
        range.selectNodeContents(el)
        sel?.removeAllRanges()
        sel?.addRange(range)
      }
      document.execCommand('insertText', false, text)
    } else {
      const range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      document.execCommand('insertText', false, (el.innerText ? '\n' : '') + text)
    }
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
}

function closeGhostWriter(): void {
  gwOpen = false
  if (gwPanelEl) {
    gwPanelEl.classList.remove('visible')
  }
}

function mountGhostWriterIfNeeded(): boolean {
  const root = document.documentElement || document.body
  if (!root) return false
  if (gwHostEl && gwHostEl.isConnected && gwShadow) return true

  const host = document.createElement('div')
  host.id = '__lucent_ghost_writer__'
  host.setAttribute('data-lucent-internal', 'ghost-writer')
  host.style.cssText =
    'position:fixed !important;inset:0 !important;width:100vw !important;height:100vh !important;z-index:2147483646 !important;pointer-events:none !important;'

  const shadow = host.attachShadow({ mode: 'closed' })
  shadow.innerHTML = `
    <style>
      :host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "PingFang SC", "Microsoft YaHei", sans-serif; }
      * { box-sizing: border-box; }
      .gw-panel {
        position: fixed;
        width: min(410px, calc(100vw - 24px));
        border-radius: 16px;
        background: rgba(15, 20, 32, 0.92);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.14), 0 20px 54px rgba(0, 0, 0, 0.52);
        backdrop-filter: blur(20px) saturate(180%);
        color: #f8fafc;
        padding: 11px 12px;
        opacity: 0;
        transform: translateY(6px) scale(0.97);
        pointer-events: none;
        transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .gw-panel.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }
      .gw-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; }
      .gw-brand { display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; color:#e0f2fe; }
      .gw-kbd { font-size:10px; color:#94a3b8; background:rgba(255,255,255,0.08); padding:1px 6px; border-radius:6px; }
      .gw-close { appearance:none; border:none; background:transparent; color:#94a3b8; cursor:pointer; font-size:15px; line-height:1; padding:2px 5px; border-radius:6px; }
      .gw-close:hover { background:rgba(255,255,255,0.12); color:#fff; }
      .gw-chips { display:flex; flex-wrap:wrap; gap:5px; margin-bottom:8px; }
      .gw-chip {
        appearance:none; border:1px solid rgba(255,255,255,0.13); background:rgba(255,255,255,0.07);
        color:#e2e8f0; border-radius:999px; padding:4px 9px; font-size:11px; font-weight:500; cursor:pointer;
        transition: background 140ms ease, border-color 140ms ease; font-family:inherit;
      }
      .gw-chip:hover { background:rgba(56,152,255,0.26); border-color:rgba(96,178,255,0.52); color:#fff; }
      .gw-chip.fill { background:rgba(16,185,129,0.18); border-color:rgba(52,211,153,0.42); color:#a7f3d0; }
      .gw-chip.fill:hover { background:rgba(16,185,129,0.34); color:#ecfdf5; }
      .gw-row { display:flex; gap:6px; }
      .gw-input {
        flex:1; height:32px; border-radius:10px; border:1px solid rgba(255,255,255,0.14);
        background:rgba(255,255,255,0.07); color:#f8fafc; padding:0 10px; font-size:12px; outline:none; font-family:inherit;
      }
      .gw-input:focus { border-color:rgba(96,165,250,0.7); }
      .gw-send {
        height:32px; padding:0 12px; border-radius:10px; border:none;
        background:linear-gradient(135deg,#3b82f6,#2563eb); color:#fff; font-size:12px; font-weight:600; cursor:pointer; font-family:inherit;
      }
      .gw-send:hover { filter:brightness(1.08); }
      .gw-status { font-size:11px; color:#93c5fd; margin-top:7px; min-height:0; }
      .gw-status.err { color:#fca5a5; }
      .gw-preview {
        display:none; margin-top:8px; max-height:160px; overflow-y:auto; padding:8px 10px;
        border-radius:10px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.1);
        font-size:12px; line-height:1.58; color:#f1f5f9; white-space:pre-wrap; word-break:break-word;
      }
      .gw-preview.show { display:block; }
      .gw-foot { display:none; justify-content:flex-end; gap:6px; margin-top:8px; }
      .gw-foot.show { display:flex; }
      .gw-act {
        height:28px; padding:0 11px; border-radius:8px; border:1px solid rgba(255,255,255,0.14);
        background:rgba(255,255,255,0.09); color:#f8fafc; font-size:11.5px; font-weight:500; cursor:pointer; font-family:inherit;
      }
      .gw-act.primary { background:#2563eb; border-color:#60a5fa; }
      .gw-act:hover { filter:brightness(1.1); }
    </style>
    <div class="gw-panel" id="panel">
      <div class="gw-head">
        <div class="gw-brand"><span>✦ Lucent AI 写作</span><span class="gw-kbd">Alt+/ · //ai</span></div>
        <button type="button" class="gw-close" id="closeBtn">×</button>
      </div>
      <div class="gw-chips" id="chips">
        <button type="button" class="gw-chip" data-act="polish">润色</button>
        <button type="button" class="gw-chip" data-act="expand">扩写</button>
        <button type="button" class="gw-chip" data-act="shorten">精简</button>
        <button type="button" class="gw-chip" data-act="professional">专业语气</button>
        <button type="button" class="gw-chip" data-act="translate">中英互译</button>
        <button type="button" class="gw-chip fill" data-act="smart-fill">✦ AI 填整表</button>
      </div>
      <div class="gw-row">
        <input type="text" class="gw-input" id="promptInput" placeholder="输入自定义写作要求，回车生成..." />
        <button type="button" class="gw-send" id="sendBtn">生成</button>
      </div>
      <div class="gw-status" id="status"></div>
      <div class="gw-preview" id="preview"></div>
      <div class="gw-foot" id="foot">
        <button type="button" class="gw-act" id="appendBtn">追加插入</button>
        <button type="button" class="gw-act primary" id="replaceBtn">替换原文</button>
      </div>
    </div>
  `

  root.appendChild(host)
  gwHostEl = host
  gwShadow = shadow
  gwPanelEl = shadow.getElementById('panel') as HTMLDivElement
  gwPromptInput = shadow.getElementById('promptInput') as HTMLInputElement
  gwStatusEl = shadow.getElementById('status') as HTMLDivElement
  gwPreviewEl = shadow.getElementById('preview') as HTMLDivElement
  gwFooterEl = shadow.getElementById('foot') as HTMLDivElement

  const triggerRequest = (
    action: 'polish' | 'expand' | 'shorten' | 'professional' | 'casual' | 'translate' | 'custom',
    customPrompt?: string
  ): void => {
    if (!gwTargetEl || !gwStatusEl || !gwPreviewEl || !gwFooterEl) return
    const { selected, full } = getEditableText(gwTargetEl)
    const reqId = `gw-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
    gwActiveReqId = reqId
    gwGeneratedText = ''
    gwStatusEl.className = 'gw-status'
    gwStatusEl.textContent = 'AI 正在起草内容...'
    gwPreviewEl.classList.remove('show')
    gwFooterEl.classList.remove('show')

    const fieldLabel =
      gwTargetEl.getAttribute('aria-label') ||
      gwTargetEl.getAttribute('placeholder') ||
      gwTargetEl.getAttribute('name') ||
      ''
    ipcRenderer.send(PAGE_GHOST_WRITER_REQUEST, {
      requestId: reqId,
      action,
      customPrompt,
      selectedText: selected,
      surroundingText: full.slice(0, 2400),
      fieldLabel,
      pageTitle: document.title,
      pageUrl: location.href
    })
  }

  shadow.getElementById('closeBtn')?.addEventListener('click', () => closeGhostWriter())
  shadow.getElementById('chips')?.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest?.('[data-act]') as HTMLElement | null
    const act = btn?.getAttribute('data-act')
    if (!act) return
    if (act === 'smart-fill') {
      const reqId = `gw-sf-${Date.now()}`
      gwActiveReqId = reqId
      if (gwStatusEl) {
        gwStatusEl.className = 'gw-status'
        gwStatusEl.textContent = 'AI 正在结合档案智能填写本页表单...'
      }
      ipcRenderer.send(PAGE_GHOST_WRITER_SMART_FILL, {
        requestId: reqId,
        customContext: gwPromptInput?.value?.trim() || ''
      })
      return
    }
    triggerRequest(act as 'polish' | 'expand' | 'shorten' | 'professional' | 'translate')
  })

  const submitCustom = (): void => {
    const q = gwPromptInput?.value?.trim() || ''
    if (!q) {
      triggerRequest('polish')
      return
    }
    triggerRequest('custom', q)
  }

  shadow.getElementById('sendBtn')?.addEventListener('click', submitCustom)
  gwPromptInput.addEventListener('keydown', (ev) => {
    ev.stopPropagation()
    if (ev.key === 'Enter') {
      ev.preventDefault()
      submitCustom()
    } else if (ev.key === 'Escape') {
      ev.preventDefault()
      closeGhostWriter()
      gwTargetEl?.focus()
    }
  })

  shadow.getElementById('replaceBtn')?.addEventListener('click', () => {
    if (gwTargetEl && gwGeneratedText) {
      applyTextToEditable(gwTargetEl, gwGeneratedText, 'replace')
    }
    closeGhostWriter()
  })
  shadow.getElementById('appendBtn')?.addEventListener('click', () => {
    if (gwTargetEl && gwGeneratedText) {
      applyTextToEditable(gwTargetEl, gwGeneratedText, 'append')
    }
    closeGhostWriter()
  })

  return true
}

function openGhostWriterFor(el: HTMLElement): void {
  if (!mountGhostWriterIfNeeded() || !gwPanelEl || !gwStatusEl || !gwPreviewEl || !gwFooterEl) return
  gwTargetEl = el
  gwOpen = true
  gwGeneratedText = ''
  gwStatusEl.textContent = ''
  gwStatusEl.className = 'gw-status'
  gwPreviewEl.classList.remove('show')
  gwFooterEl.classList.remove('show')
  if (gwPromptInput) gwPromptInput.value = ''

  const r = el.getBoundingClientRect()
  const vw = window.innerWidth || 1280
  const vh = window.innerHeight || 800
  const panelW = Math.min(410, vw - 24)
  const left = Math.max(12, Math.min(vw - panelW - 12, r.left))
  const top = r.bottom + 260 < vh ? Math.max(12, r.bottom + 8) : Math.max(12, r.top - 220)
  gwPanelEl.style.left = `${Math.round(left)}px`
  gwPanelEl.style.top = `${Math.round(top)}px`
  gwPanelEl.classList.add('visible')
  setTimeout(() => gwPromptInput?.focus(), 40)
}

window.addEventListener(
  'keydown',
  (ev) => {
    if (isAgentLockActive()) return
    const isAltSlash = ev.altKey && !ev.ctrlKey && !ev.metaKey && (ev.key === '/' || ev.code === 'Slash')
    const isCtrlShiftSpace = (ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.code === 'Space'
    if (isAltSlash || isCtrlShiftSpace) {
      const active = document.activeElement
      if (isGhostWritableElement(active)) {
        ev.preventDefault()
        ev.stopPropagation()
        openGhostWriterFor(active)
      }
    } else if (ev.key === 'Escape' && gwOpen) {
      closeGhostWriter()
    }
  },
  true
)

// Typing "//ai " inside any editable input triggers Inline Ghost Writer automatically
window.addEventListener(
  'input',
  (ev) => {
    if (isAgentLockActive()) return
    const target = ev.target as Element | null
    if (!isGhostWritableElement(target)) return
    const { full } = getEditableText(target)
    if (/(?:^|\s)\/\/ai\s$/i.test(full)) {
      const stripped = full.replace(/(?:^|\s)\/\/ai\s$/i, '')
      applyTextToEditable(target, stripped, 'replace')
      openGhostWriterFor(target)
    }
  },
  true
)

window.addEventListener(
  'mousedown',
  (ev) => {
    if (!gwOpen) return
    const path = ev.composedPath?.() ?? []
    if (gwHostEl && path.includes(gwHostEl)) return
    closeGhostWriter()
  },
  true
)

ipcRenderer.on(
  PAGE_GHOST_WRITER_RESULT,
  (
    _ev,
    payload: {
      requestId?: string
      text?: string
      error?: string
      smartFillMessage?: string
      filledCount?: number
    }
  ) => {
    if (!payload || payload.requestId !== gwActiveReqId || !gwStatusEl || !gwPreviewEl || !gwFooterEl) return
    if (payload.error) {
      gwStatusEl.className = 'gw-status err'
      gwStatusEl.textContent = payload.error
      return
    }
    if (payload.smartFillMessage) {
      gwStatusEl.className = 'gw-status'
      gwStatusEl.textContent = payload.smartFillMessage
      if ((payload.filledCount ?? 0) > 0) {
        setTimeout(() => closeGhostWriter(), 1100)
      }
      return
    }
    gwGeneratedText = (payload.text || '').trim()
    gwStatusEl.textContent = '已生成结果，点击下方按钮一键填入：'
    gwPreviewEl.textContent = gwGeneratedText
    gwPreviewEl.classList.add('show')
    gwFooterEl.classList.add('show')
  }
)

// ==================== 7. Workflow Live Recorder Pill & Event Capture ====================
let wfRecording = false
let wfRecHost: HTMLDivElement | null = null
let wfRecTextEl: HTMLSpanElement | null = null

function buildStableSelector(el: HTMLElement): string {
  if (el.id && /^[a-zA-Z][\w-]{0,40}$/.test(el.id)) return `#${el.id}`
  const testId = el.getAttribute('data-testid') || el.getAttribute('name')
  if (testId && testId.length <= 48) {
    const attr = el.getAttribute('data-testid') ? 'data-testid' : 'name'
    return `${el.tagName.toLowerCase()}[${attr}="${testId.replace(/"/g, '\\"')}"]`
  }
  const parts: string[] = []
  let cur: HTMLElement | null = el
  let depth = 0
  while (cur && depth < 4 && cur !== document.body) {
    let seg = cur.tagName.toLowerCase()
    if (cur.id && /^[a-zA-Z][\w-]{0,40}$/.test(cur.id)) {
      parts.unshift(`#${cur.id}`)
      break
    }
    const parent: HTMLElement | null = cur.parentElement
    if (parent) {
      const sameTag = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName)
      if (sameTag.length > 1) {
        seg += `:nth-of-type(${sameTag.indexOf(cur) + 1})`
      }
    }
    parts.unshift(seg)
    cur = parent
    depth++
  }
  return parts.join(' > ')
}

function updateWorkflowRecBadge(recording: boolean, count: number): void {
  wfRecording = recording
  if (!recording) {
    if (wfRecHost) {
      wfRecHost.remove()
      wfRecHost = null
      wfRecTextEl = null
    }
    return
  }
  const root = document.documentElement || document.body
  if (!root) return
  if (!wfRecHost || !wfRecHost.isConnected) {
    const host = document.createElement('div')
    host.id = '__lucent_workflow_rec__'
    host.style.cssText =
      'position:fixed !important;top:14px !important;right:16px !important;z-index:2147483646 !important;pointer-events:none !important;'
    const shadow = host.attachShadow({ mode: 'closed' })
    shadow.innerHTML = `
      <style>
        .pill { display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;
          background:rgba(15,20,30,0.88);border:1px solid rgba(248,113,113,0.55);color:#fecaca;
          font:600 12px/1.3 -apple-system,Segoe UI,PingFang SC,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.4);backdrop-filter:blur(12px); }
        .dot { width:8px;height:8px;border-radius:999px;background:#ef4444;animation:p 1.2s ease-in-out infinite; }
        @keyframes p { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.4;transform:scale(0.82)} }
      </style>
      <div class="pill"><span class="dot"></span><span id="txt">正在录制技能 · 0 步</span></div>
    `
    root.appendChild(host)
    wfRecHost = host
    wfRecTextEl = shadow.getElementById('txt') as HTMLSpanElement
  }
  if (wfRecTextEl) {
    wfRecTextEl.textContent = `正在录制技能 · 已捕获 ${count} 步`
  }
}

ipcRenderer.on(PAGE_WORKFLOW_RECORD_STATE, (_ev, payload: { recording?: boolean; count?: number }) => {
  updateWorkflowRecBadge(Boolean(payload?.recording), Number(payload?.count || 0))
})

window.addEventListener(
  'click',
  (ev) => {
    if (!wfRecording) return
    const target = ev.target as HTMLElement | null
    if (!target || target.closest('#__lucent_agent_hud__,#__lucent_ghost_writer__,#__lucent_workflow_rec__')) return
    const interactive =
      (target.closest('a,button,input,select,textarea,[role="button"],[role="tab"],[role="menuitem"]') as HTMLElement | null) ||
      target
    const tag = interactive.tagName.toLowerCase()
    if (tag === 'input' || tag === 'textarea') return // Captured on change/blur as fill step
    const textHint = (interactive.innerText || interactive.getAttribute('aria-label') || interactive.getAttribute('title') || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 42)
    const ariaHint = (interactive.getAttribute('aria-label') || '').trim().slice(0, 42)
    ipcRenderer.send(PAGE_WORKFLOW_RECORD_STEP, {
      kind: 'click',
      label: textHint ? `点击「${textHint.slice(0, 18)}」` : `点击 ${tag}`,
      selector: buildStableSelector(interactive),
      textHint: textHint || undefined,
      ariaHint: ariaHint || undefined
    })
  },
  true
)

window.addEventListener(
  'change',
  (ev) => {
    if (!wfRecording) return
    const target = ev.target as HTMLElement | null
    if (!target || !(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) {
      return
    }
    if (target instanceof HTMLInputElement && target.type === 'password') return
    const val = (target.value || '').slice(0, 120)
    const hint = (target.getAttribute('placeholder') || target.getAttribute('aria-label') || target.name || '输入框').slice(0, 24)
    ipcRenderer.send(PAGE_WORKFLOW_RECORD_STEP, {
      kind: 'fill',
      label: `在「${hint}」输入 "${val.slice(0, 16)}"`,
      selector: buildStableSelector(target),
      textHint: hint,
      ariaHint: (target.getAttribute('aria-label') || '').slice(0, 32) || undefined,
      value: val
    })
  },
  true
)

window.addEventListener(
  'keydown',
  (ev) => {
    if (!wfRecording) return
    if (ev.key === 'Enter') {
      ipcRenderer.send(PAGE_WORKFLOW_RECORD_STEP, {
        kind: 'press_key',
        label: '按下 Enter 回车确认',
        key: 'Enter'
      })
    }
  },
  true
)

// ==================== 8. Privacy Shield (Auto Cookie-Banner Dismisser + Fingerprint/WebRTC Shield) ====================
let privacyShieldActive = {
  autoDismissCookies: false,
  canvasFingerprintNoise: false,
  blockWebRtcLeak: false
}
let privacyMainWorldInjected = false

function tryAutoDismissCookieBanners(): void {
  if (!privacyShieldActive.autoDismissCookies) return
  try {
    // 1. Known consent platform reject / dismiss buttons (prefer privacy-preserving Reject All)
    const rejectSelectors = [
      '#onetrust-reject-all-handler',
      '.onetrust-close-btn-handler',
      '#CybotCookiebotDialogBodyButtonDecline',
      'button[id*="reject" i][id*="cookie" i]',
      'button[class*="reject" i][class*="cookie" i]',
      '.didomi-continue-without-agreeing',
      '.qc-cmp2-summary-buttons button[mode="secondary"]',
      '[data-testid*="cookie" i] button[data-testid*="reject" i]',
      '[class*="cookie" i] button[class*="decline" i]',
      '[class*="consent" i] button[class*="reject" i]'
    ]
    for (const sel of rejectSelectors) {
      const btn = document.querySelector(sel) as HTMLElement | null
      if (btn && btn.offsetParent !== null && !btn.hasAttribute('data-lucent-cookie-done')) {
        btn.setAttribute('data-lucent-cookie-done', '1')
        btn.click()
        ipcRenderer.send(PAGE_PRIVACY_SHIELD_HIT, { kind: 'cookie' })
        return
      }
    }

    // 2. Heuristic banner container detection (only fixed/sticky overlays mentioning cookie/privacy consent)
    const overlays = Array.from(
      document.querySelectorAll(
        '[id*="cookie" i], [class*="cookie-banner" i], [class*="cookie-consent" i], [class*="consent-banner" i], [aria-label*="cookie" i], [role="dialog"]'
      )
    ).slice(0, 12)
    for (const el of overlays) {
      if (!(el instanceof HTMLElement)) continue
      if (el.id.startsWith('__lucent') || el.hasAttribute('data-lucent-cookie-done')) continue
      const st = window.getComputedStyle(el)
      if (st.display === 'none' || st.visibility === 'hidden') continue
      if (st.position !== 'fixed' && st.position !== 'sticky') continue
      const txt = (el.innerText || '').toLowerCase()
      if (!/(cookie|隐私选择|privacy choices|consent|accept all|全部接受)/i.test(txt)) continue
      if (txt.length > 900) continue

      const btns = Array.from(el.querySelectorAll('button, a[role="button"]')) as HTMLElement[]
      const rejectBtn = btns.find((b) =>
        /^(全部拒绝|拒绝|仅必要|reject all|decline|necessary only|deny|essential only)$/i.test(
          (b.innerText || '').trim()
        )
      )
      el.setAttribute('data-lucent-cookie-done', '1')
      if (rejectBtn) {
        rejectBtn.click()
      } else {
        el.style.setProperty('display', 'none', 'important')
      }
      ipcRenderer.send(PAGE_PRIVACY_SHIELD_HIT, { kind: 'cookie' })
      return
    }
  } catch {
    // Ignore DOM errors
  }
}

function injectMainWorldPrivacyProtections(canvasNoise: boolean, blockWebRtc: boolean): void {
  if (privacyMainWorldInjected || (!canvasNoise && !blockWebRtc)) return
  const root = document.head || document.documentElement
  if (!root) return
  privacyMainWorldInjected = true
  try {
    const script = document.createElement('script')
    script.textContent = `(() => {
      if (${canvasNoise ? 'true' : 'false'}) {
        try {
          const seed = Math.floor(Math.random() * 4) + 1;
          const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
          HTMLCanvasElement.prototype.toDataURL = function(...args) {
            try {
              if (this.width > 16 && this.height > 16 && this.width < 600 && this.height < 600) {
                const ctx = this.getContext('2d');
                if (ctx) {
                  const img = ctx.getImageData(0, 0, 1, 1);
                  img.data[0] = (img.data[0] + seed) % 255;
                  ctx.putImageData(img, 0, 0);
                }
              }
            } catch {}
            return origToDataURL.apply(this, args);
          };
        } catch {}
      }
      if (${blockWebRtc ? 'true' : 'false'}) {
        try {
          const OrigRTC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
          if (OrigRTC) {
            const PatchedRTC = function(cfg, constraints) {
              const next = Object.assign({}, cfg || {}, { iceTransportPolicy: 'relay' });
              return new OrigRTC(next, constraints);
            };
            PatchedRTC.prototype = OrigRTC.prototype;
            window.RTCPeerConnection = PatchedRTC;
          }
        } catch {}
      }
    })();`
    root.appendChild(script)
    script.remove()
  } catch {
    // Blocked by strict CSP — silently ignore
  }
}

ipcRenderer.on(
  PAGE_PRIVACY_SHIELD_CONFIG,
  (
    _ev,
    cfg: {
      canvasFingerprintNoise?: boolean
      autoDismissCookies?: boolean
      blockWebRtcLeak?: boolean
    }
  ) => {
    privacyShieldActive = {
      autoDismissCookies: Boolean(cfg?.autoDismissCookies),
      canvasFingerprintNoise: Boolean(cfg?.canvasFingerprintNoise),
      blockWebRtcLeak: Boolean(cfg?.blockWebRtcLeak)
    }
    injectMainWorldPrivacyProtections(
      privacyShieldActive.canvasFingerprintNoise,
      privacyShieldActive.blockWebRtcLeak
    )
    if (privacyShieldActive.autoDismissCookies) {
      setTimeout(tryAutoDismissCookieBanners, 450)
      setTimeout(tryAutoDismissCookieBanners, 1800)
    }
  }
)
