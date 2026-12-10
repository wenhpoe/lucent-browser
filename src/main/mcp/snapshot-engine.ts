export interface SnapshotOptions {
  selector?: string
  maxElements?: number
  includeText?: boolean
}

export interface SnapshotResult {
  url: string
  title: string
  viewport: { width: number; height: number }
  scroll: { x: number; y: number; maxY: number }
  interactiveCount: number
  text: string
}

/**
 * Shared in-page helper library injected lazily per document (`window.__lucentAgent`).
 * Supports @N refs (from snapshot), css=..., text=..., role=..., Shadow DOM & same-origin iframes,
 * React/Vue controlled input value setting, and compact Ego-Lite-style semantic snapshots.
 */
export const IN_PAGE_AGENT_BOOTSTRAP = `
(() => {
  if (window.__lucentAgent && window.__lucentAgent.__v === 3) return true;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'META', 'LINK', 'HEAD', 'BR', 'HR']);
  const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'SUMMARY', 'OPTION']);
  const INTERACTIVE_ROLES = new Set([
    'button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'option',
    'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox',
    'menuitemradio', 'slider', 'spinbutton', 'treeitem'
  ]);

  const refMap = new Map();
  let refSeq = 0;

  function norm(s, maxLen = 120) {
    const t = String(s || '').replace(/\\s+/g, ' ').trim();
    return t.length > maxLen ? t.slice(0, maxLen) + '…' : t;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const win = el.ownerDocument && el.ownerDocument.defaultView ? el.ownerDocument.defaultView : window;
    const style = win.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0.5 && rect.height > 0.5;
  }

  function isInteractive(el) {
    const tag = el.tagName;
    if (INTERACTIVE_TAGS.has(tag)) {
      if (tag === 'INPUT' && (el.type || '').toLowerCase() === 'hidden') return false;
      if (tag === 'A' && !el.hasAttribute('href') && !el.getAttribute('role') && el.tabIndex < 0 && !el.onclick) {
        return false;
      }
      return true;
    }
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (INTERACTIVE_ROLES.has(role)) return true;
    if (el.isContentEditable) return true;
    if (typeof el.onclick === 'function' || el.hasAttribute('onclick')) return true;
    const ti = el.getAttribute('tabindex');
    if (ti !== null && ti !== '-1' && !Number.isNaN(Number(ti))) return true;
    try {
      const win = el.ownerDocument.defaultView || window;
      const cur = win.getComputedStyle(el).cursor;
      if (cur === 'pointer' && el.childElementCount <= 3) {
        const txt = norm(el.innerText || el.getAttribute('aria-label') || '', 80);
        if (txt.length > 0 && txt.length <= 60) return true;
      }
    } catch {}
    return false;
  }

  function getRoleLabel(el) {
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (role) return role;
    const tag = el.tagName;
    if (tag === 'A') return 'link';
    if (tag === 'BUTTON') return 'button';
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'SELECT') return 'combobox';
    if (tag === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'submit' || t === 'button' || t === 'reset') return 'button';
      if (t === 'search') return 'searchbox';
      if (t === 'range') return 'slider';
      return 'textbox';
    }
    if (el.isContentEditable) return 'textbox';
    return tag.toLowerCase();
  }

  function getAccessibleName(el) {
    const aria = el.getAttribute('aria-label');
    if (aria) return norm(aria, 100);
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy && el.ownerDocument) {
      const parts = labelledBy.split(/\\s+/).map((id) => {
        const n = el.ownerDocument.getElementById(id);
        return n ? n.innerText || n.textContent || '' : '';
      }).filter(Boolean);
      if (parts.length) return norm(parts.join(' '), 100);
    }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      if (el.id && el.ownerDocument) {
        const lbl = el.ownerDocument.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (lbl) return norm(lbl.innerText || lbl.textContent || '', 100);
      }
      const wrappingLabel = el.closest && el.closest('label');
      if (wrappingLabel) {
        const cloneText = norm(wrappingLabel.innerText || '', 80);
        if (cloneText) return cloneText;
      }
      if (el.placeholder) return norm(el.placeholder, 100);
      if (el.name) return norm(el.name, 60);
    }
    const title = el.getAttribute('title');
    const inner = norm(el.innerText || el.textContent || '', 100);
    if (inner) return inner;
    if (title) return norm(title, 100);
    const alt = el.getAttribute('alt');
    if (alt) return norm(alt, 80);
    const img = el.querySelector && el.querySelector('img[alt]');
    if (img) return norm(img.getAttribute('alt') || '', 80);
    return '';
  }

  function walkDocuments(rootEl, visitor) {
    const stack = [rootEl];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || node.nodeType !== 1) continue;
      if (
        node.id === '__lucent_agent_hud__' ||
        node.id === '__lucent_ghost_writer__' ||
        node.id === '__lucent_workflow_rec__'
      )
        continue;
      if (SKIP_TAGS.has(node.tagName)) continue;
      const keepGoing = visitor(node);
      if (keepGoing === false) continue;

      // Push in reverse so traversal stays in natural DOM order
      if (node.tagName === 'IFRAME') {
        try {
          const doc = node.contentDocument;
          if (doc && doc.body) stack.push(doc.body);
        } catch {}
      }
      const children = node.children;
      if (children && children.length) {
        for (let i = children.length - 1; i >= 0; i--) {
          stack.push(children[i]);
        }
      }
      if (node.shadowRoot && node.shadowRoot.children && node.shadowRoot.children.length) {
        for (let i = node.shadowRoot.children.length - 1; i >= 0; i--) {
          stack.push(node.shadowRoot.children[i]);
        }
      }
    }
  }

  function snapshot(opts = {}) {
    const maxElements = Math.max(20, Math.min(400, Number(opts.maxElements) || 180));
    const includeText = opts.includeText !== false;
    refMap.clear();
    refSeq = 0;

    let root = document.body || document.documentElement;
    if (opts.selector) {
      const found = resolveTarget(opts.selector);
      if (found) root = found;
    }

    const lines = [];
    const seenHeadings = new Set();

    if (root) {
      walkDocuments(root, (el) => {
        if (refSeq >= maxElements) return false;
        if (!isVisible(el)) return false;

        const tag = el.tagName;
        if (includeText && /^H[1-6]$/.test(tag)) {
          const hText = norm(el.innerText || '', 120);
          if (hText && !seenHeadings.has(hText)) {
            seenHeadings.add(hText);
            lines.push('[h' + tag[1] + '] ' + hText);
          }
        }

        if (isInteractive(el)) {
          refSeq++;
          const ref = '@' + refSeq;
          refMap.set(ref, new WeakRef(el));

          const role = getRoleLabel(el);
          const name = getAccessibleName(el);
          const attrs = [];

          if (tag === 'INPUT') {
            const t = (el.type || 'text').toLowerCase();
            if (t === 'password') {
              attrs.push('type=password');
              if (el.value) attrs.push('value="••••"');
            } else if (t === 'checkbox' || t === 'radio') {
              attrs.push(el.checked ? 'checked' : 'unchecked');
            } else {
              if (t !== 'text') attrs.push('type=' + t);
              if (el.value) attrs.push('value=' + JSON.stringify(norm(el.value, 60)));
            }
            if (el.placeholder && el.placeholder !== name) {
              attrs.push('placeholder=' + JSON.stringify(norm(el.placeholder, 50)));
            }
          } else if (tag === 'TEXTAREA') {
            if (el.value) attrs.push('value=' + JSON.stringify(norm(el.value, 60)));
          } else if (tag === 'SELECT') {
            const selected = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
            if (selected) attrs.push('value=' + JSON.stringify(norm(selected.text || selected.value, 40)));
            const optPreview = Array.from(el.options || []).slice(0, 6).map((o) => norm(o.text || o.value, 24));
            if (optPreview.length) attrs.push('options=[' + optPreview.join(', ') + ']');
          } else if (tag === 'A') {
            const href = el.getAttribute('href');
            if (href && !href.startsWith('javascript:')) attrs.push('href=' + JSON.stringify(norm(href, 80)));
          } else if (el.isContentEditable) {
            const val = norm(el.innerText || '', 60);
            if (val) attrs.push('value=' + JSON.stringify(val));
          }

          if (el.disabled || el.getAttribute('aria-disabled') === 'true') attrs.push('disabled');
          if (el.getAttribute('aria-selected') === 'true') attrs.push('selected');
          if (el.getAttribute('aria-expanded') === 'true') attrs.push('expanded');
          if (el.required || el.getAttribute('aria-required') === 'true') attrs.push('required');

          const line = '[' + ref + '] ' + role + (name ? ' ' + JSON.stringify(name) : '') + (attrs.length ? ' ' + attrs.join(' ') : '');
          lines.push(line);

          // Avoid duplicate nested refs inside simple links/buttons
          if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT') {
            return false;
          }
          return true;
        }

        // Capture concise standalone status/alert/paragraph text when requested
        if (includeText && lines.length < maxElements + 60) {
          const role = (el.getAttribute('role') || '').toLowerCase();
          if (role === 'alert' || role === 'status') {
            const msg = norm(el.innerText || '', 140);
            if (msg) lines.push('[' + role + '] ' + msg);
            return false;
          }
        }
        return true;
      });
    }

    const scrollEl = document.scrollingElement || document.documentElement;
    const viewport = { width: window.innerWidth || 0, height: window.innerHeight || 0 };
    const scroll = {
      x: Math.round(window.scrollX || 0),
      y: Math.round(window.scrollY || 0),
      maxY: Math.max(0, Math.round((scrollEl ? scrollEl.scrollHeight : 0) - viewport.height))
    };

    const header =
      'Page: ' + norm(document.title || '(untitled)', 120) + ' (' + location.href + ')\\n' +
      'Viewport: ' + viewport.width + 'x' + viewport.height + ' | Scroll: ' + scroll.y + '/' + scroll.maxY + ' | Refs: ' + refSeq;

    return {
      url: location.href,
      title: document.title || '',
      viewport,
      scroll,
      interactiveCount: refSeq,
      text: header + '\\n\\n' + (lines.length ? lines.join('\\n') : '(页面暂无可交互元素，可能仍在加载或为空白页)')
    };
  }

  function resolveTarget(target) {
    if (!target) return null;
    if (typeof target !== 'string') return null;
    const raw = target.trim();
    if (!raw) return null;

    if (raw.startsWith('@')) {
      const wr = refMap.get(raw);
      const el = wr ? wr.deref() : null;
      if (el && el.isConnected) return el;
      return null;
    }

    if (raw.startsWith('text=')) {
      const needle = raw.slice(5).trim().toLowerCase();
      let best = null;
      walkDocuments(document.body || document.documentElement, (el) => {
        if (best) return false;
        if (!isVisible(el)) return false;
        const txt = norm(el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '', 160).toLowerCase();
        if (txt && txt.includes(needle) && (isInteractive(el) || el.childElementCount === 0)) {
          best = el;
          return false;
        }
        return true;
      });
      return best;
    }

    const cssSel = raw.startsWith('css=') ? raw.slice(4).trim() : raw;
    try {
      const direct = document.querySelector(cssSel);
      if (direct) return direct;
    } catch {}

    // Search Shadow DOM and accessible same-origin iframes
    let deepMatch = null;
    walkDocuments(document.body || document.documentElement, (el) => {
      if (deepMatch) return false;
      try {
        if (el.matches && el.matches(cssSel)) {
          deepMatch = el;
          return false;
        }
      } catch {}
      return true;
    });
    return deepMatch;
  }

  function getAbsoluteRect(el) {
    let rect = el.getBoundingClientRect();
    let x = rect.left;
    let y = rect.top;
    let curWin = el.ownerDocument && el.ownerDocument.defaultView;
    while (curWin && curWin !== window && curWin.frameElement) {
      const fr = curWin.frameElement.getBoundingClientRect();
      x += fr.left;
      y += fr.top;
      curWin = curWin.parent;
    }
    return { x, y, width: rect.width, height: rect.height, cx: x + rect.width / 2, cy: y + rect.height / 2 };
  }

  function click(target) {
    const el = resolveTarget(target);
    if (!el) return { ok: false, error: '未找到目标元素: ' + target + '（请先调用 snapshot 刷新 @N 引用）' };
    try {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    } catch {}
    const rect = getAbsoluteRect(el);
    try { el.focus({ preventScroll: true }); } catch {}
    const win = el.ownerDocument.defaultView || window;
    const opts = { bubbles: true, cancelable: true, view: win, clientX: rect.cx, clientY: rect.cy, button: 0 };
    try { el.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch {}
    try { el.dispatchEvent(new MouseEvent('mousedown', opts)); } catch {}
    try { el.dispatchEvent(new PointerEvent('pointerup', opts)); } catch {}
    try { el.dispatchEvent(new MouseEvent('mouseup', opts)); } catch {}
    try { el.click(); } catch {
      el.dispatchEvent(new MouseEvent('click', opts));
    }
    return {
      ok: true,
      tag: el.tagName.toLowerCase(),
      label: getAccessibleName(el),
      x: Math.round(rect.cx),
      y: Math.round(rect.cy)
    };
  }

  function fill(target, value, opts = {}) {
    const el = resolveTarget(target);
    if (!el) return { ok: false, error: '未找到输入元素: ' + target };
    try {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    } catch {}
    try { el.focus({ preventScroll: true }); } catch {}

    const strVal = String(value ?? '');
    const win = el.ownerDocument.defaultView || window;

    if (el.tagName === 'SELECT') {
      const options = Array.from(el.options || []);
      const match = options.find((o) => o.value === strVal || norm(o.text, 100) === strVal || norm(o.text, 100).toLowerCase().includes(strVal.toLowerCase()));
      if (!match) return { ok: false, error: '下拉框中未找到选项: ' + strVal };
      el.value = match.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, tag: 'select', selected: match.value };
    }

    if (el.isContentEditable) {
      el.textContent = strVal;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: strVal, inputType: 'insertText' }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
      const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') {
        desc.set.call(el, strVal);
      } else {
        el.value = strVal;
      }
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: strVal, inputType: 'insertText' }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (opts && opts.submit) {
      const kd = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true });
      const ku = new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true });
      el.dispatchEvent(kd);
      el.dispatchEvent(ku);
      if (el.form && typeof el.form.requestSubmit === 'function') {
        try { el.form.requestSubmit(); } catch {}
      }
    }

    return { ok: true, tag: el.tagName.toLowerCase(), label: getAccessibleName(el) };
  }

  function scroll(opts = {}) {
    const dir = opts.direction || 'down';
    const amount = Number(opts.amount) || Math.round((window.innerHeight || 800) * 0.75);
    const targetEl = opts.target ? resolveTarget(opts.target) : null;
    const scroller = targetEl || document.scrollingElement || document.documentElement;
    if (!scroller) return { ok: false, error: '无法定位滚动容器' };
    if (dir === 'top') scroller.scrollTop = 0;
    else if (dir === 'bottom') scroller.scrollTop = scroller.scrollHeight;
    else if (dir === 'up') scroller.scrollTop -= amount;
    else scroller.scrollTop += amount;
    return {
      ok: true,
      scrollY: Math.round(scroller.scrollTop),
      maxY: Math.max(0, Math.round(scroller.scrollHeight - (targetEl ? targetEl.clientHeight : window.innerHeight || 0)))
    };
  }

  function text(target) {
    const el = target ? resolveTarget(target) : document.body;
    return el ? (el.innerText || el.textContent || '').trim() : '';
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, Math.max(0, Math.min(30000, Number(ms) || 0))));
  }

  async function waitFor(opts = {}) {
    const timeout = Math.max(200, Math.min(30000, Number(opts.timeoutMs) || 8000));
    const start = Date.now();
    const sel = opts.selector ? String(opts.selector) : '';
    const txt = opts.text ? String(opts.text).toLowerCase() : '';
    const urlPart = opts.urlContains ? String(opts.urlContains) : '';
    while (Date.now() - start < timeout) {
      let ok = true;
      if (sel) {
        const el = resolveTarget(sel);
        if (!el || !isVisible(el)) ok = false;
      }
      if (ok && txt) {
        const bodyTxt = (document.body ? document.body.innerText : '').toLowerCase();
        if (!bodyTxt.includes(txt)) ok = false;
      }
      if (ok && urlPart) {
        if (!location.href.includes(urlPart)) ok = false;
      }
      if (ok) return { ok: true, elapsedMs: Date.now() - start, url: location.href };
      await sleep(140);
    }
    return { ok: false, timedOut: true, elapsedMs: Date.now() - start, url: location.href };
  }

  function resolveRect(target) {
    const el = resolveTarget(target);
    if (!el) return { ok: false };
    try {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    } catch {}
    const rect = getAbsoluteRect(el);
    const isPassword = el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'password';
    return {
      ok: true,
      x: Math.round(rect.cx),
      y: Math.round(rect.cy),
      label: getAccessibleName(el),
      isPassword
    };
  }

  window.__lucentAgent = {
    __v: 3,
    snapshot,
    ref: resolveTarget,
    resolveRect,
    click,
    fill,
    scroll,
    text,
    sleep,
    waitFor
  };
  return true;
})()
`

export function buildSnapshotExecScript(opts: SnapshotOptions = {}): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.snapshot(${JSON.stringify(opts)})`
}

export function buildResolveRectExecScript(target: string): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.resolveRect(${JSON.stringify(target)})`
}

export function buildClickExecScript(target: string): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.click(${JSON.stringify(target)})`
}

export function buildFillExecScript(
  target: string,
  value: string,
  submit = false
): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.fill(${JSON.stringify(target)}, ${JSON.stringify(value)}, ${JSON.stringify({ submit })})`
}

export function buildScrollExecScript(opts: {
  direction?: 'down' | 'up' | 'top' | 'bottom'
  amount?: number
  target?: string
}): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.scroll(${JSON.stringify(opts)})`
}

export function buildWaitForExecScript(opts: {
  selector?: string
  text?: string
  urlContains?: string
  timeoutMs?: number
}): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.waitFor(${JSON.stringify(opts)})`
}

export function buildRunScriptExecScript(code: string): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; (async (lucent, ego) => { ${code}\n })(window.__lucentAgent, window.__lucentAgent)`
}
