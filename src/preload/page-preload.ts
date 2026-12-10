import { ipcRenderer } from 'electron'

/**
 * Isolated content preload injected into untrusted web pages (sandbox: true).
 * SECURITY: Exposes ZERO APIs onto window and keeps channel strings inline
 * so the compiled preload is a single self-contained file with zero chunk requires.
 */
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
