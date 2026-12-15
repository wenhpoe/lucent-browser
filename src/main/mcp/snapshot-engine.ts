export interface SnapshotOptions {
  selector?: string
  maxElements?: number
  includeText?: boolean
  viewportOnly?: boolean
  diff?: boolean
}

export interface SnapshotResult {
  url: string
  title: string
  viewport: { width: number; height: number }
  scroll: { x: number; y: number; maxY: number }
  interactiveCount: number
  isDiff?: boolean
  addedCount?: number
  changedCount?: number
  removedCount?: number
  text: string
}

export interface StructuredExtractOptions {
  selector?: string
  mode?: 'auto' | 'table' | 'list'
  maxRows?: number
}

export interface PageFetchOptions {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

/**
 * Shared in-page helper library injected lazily per document (`window.__lucentAgent`).
 * v4 features:
 * - @N semantic refs (Shadow DOM & same-origin iframes, password masking, modal/in-view badges)
 * - Incremental diff snapshots (`diff: true`) & viewport-only mode (`viewportOnly: true`)
 * - Full interaction suite: click (left/right/double), hover, dragAndDrop, fill, scroll, waitFor
 * - Set-of-Mark (SoM) visual badge overlay (`annotateRefs(true/false)`) for multimodal screenshots
 * - Structured table & repeating-card list extraction (`extractStructured`)
 * - Same-origin authenticated `pageFetch` reusing real cookies/session
 */
export const IN_PAGE_AGENT_BOOTSTRAP = `
(() => {
  if (window.__lucentAgent && window.__lucentAgent.__v === 4) return true;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'META', 'LINK', 'HEAD', 'BR', 'HR']);
  const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'SUMMARY', 'OPTION']);
  const INTERACTIVE_ROLES = new Set([
    'button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'option',
    'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox',
    'menuitemradio', 'slider', 'spinbutton', 'treeitem'
  ]);

  const refMap = new Map();
  let refSeq = 0;
  let generation = 0;
  let sequence = Math.floor(performance.timeOrigin * 1000);
  const identities = new WeakMap();
  let lastSnapUrl = '';
  let lastSnapEntries = new Map(); // stableKey -> { line, ref }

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

  function isFileInput(el) {
    return Boolean(el && el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'file');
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
      if (t === 'file') return 'fileinput';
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

  function isInActiveModal(el) {
    try {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const role = (cur.getAttribute('role') || '').toLowerCase();
        if (role === 'dialog' || role === 'alertdialog' || cur.getAttribute('aria-modal') === 'true') {
          return true;
        }
        if (cur.tagName === 'DIALOG' && cur.hasAttribute('open')) return true;
        cur = cur.parentElement;
      }
    } catch {}
    return false;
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

  function walkDocuments(rootEl, visitor) {
    const stack = [rootEl];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || node.nodeType !== 1) continue;
      if (
        node.id === '__lucent_agent_hud__' ||
        node.id === '__lucent_ghost_writer__' ||
        node.id === '__lucent_workflow_rec__' ||
        node.id === '__lucent_som_overlay__'
      )
        continue;
      if (SKIP_TAGS.has(node.tagName)) continue;
      const keepGoing = visitor(node);
      if (keepGoing === false) continue;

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

  function buildElementSignature(el, role, name, occurrenceMap) {
    const base = role + '|' + (el.id || '') + '|' + (el.getAttribute('name') || '') + '|' + (name || '') + '|' + (el.getAttribute('href') || '').slice(0, 60);
    const n = (occurrenceMap.get(base) || 0) + 1;
    occurrenceMap.set(base, n);
    return base + '#' + n;
  }

  function snapshot(opts = {}) {
    const maxElements = Math.max(20, Math.min(400, Number(opts.maxElements) || 180));
    const includeText = opts.includeText !== false;
    const viewportOnly = Boolean(opts.viewportOnly);
    const wantDiff = Boolean(opts.diff);

    refMap.clear();
    refSeq = 0;
    generation++;

    let root = document.body || document.documentElement;
    if (opts.selector) {
      const found = resolveTarget(opts.selector);
      if (found) root = found;
    }

    const vh = window.innerHeight || 860;
    const vw = window.innerWidth || 1280;

    const modalRecords = [];
    const regularRecords = [];
    const textLines = [];
    const seenHeadings = new Set();
    const crossOriginIframes = [];

    if (root) {
      walkDocuments(root, (el) => {
        if (modalRecords.length + regularRecords.length >= maxElements * 2) return false;
        const fileEl = isFileInput(el);
        const visible = isVisible(el);
        if (!visible && !fileEl) return false;

        const tag = el.tagName;
        if (tag === 'IFRAME' && visible) {
          try {
            void el.contentDocument?.body;
          } catch {
            crossOriginIframes.push(norm(el.getAttribute('src') || el.getAttribute('title') || 'cross-origin iframe', 80));
          }
        }

        const rect = visible ? getAbsoluteRect(el) : { x: 0, y: 0, width: 0, height: 0 };
        const inView = visible && rect.y + rect.height > 0 && rect.y < vh && rect.x + rect.width > 0 && rect.x < vw;

        if (includeText && /^H[1-6]$/.test(tag) && (!viewportOnly || inView)) {
          const hText = norm(el.innerText || '', 120);
          if (hText && !seenHeadings.has(hText)) {
            seenHeadings.add(hText);
            textLines.push('[h' + tag[1] + '] ' + hText);
          }
        }

        if (isInteractive(el)) {
          if (viewportOnly && !inView && !fileEl) {
            if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT') return false;
            return true;
          }
          const inModal = isInActiveModal(el);
          const rec = { el, inView, inModal, fileEl };
          if (inModal) modalRecords.push(rec);
          else regularRecords.push(rec);

          if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT') return false;
          return true;
        }

        if (includeText && textLines.length < 60 && (!viewportOnly || inView)) {
          const role = (el.getAttribute('role') || '').toLowerCase();
          if (role === 'alert' || role === 'status') {
            const msg = norm(el.innerText || '', 140);
            if (msg) textLines.push('[' + role + '] ' + msg);
            return false;
          }
        }
        return true;
      });
    }

    // Prioritize active modal elements first, then in-viewport elements, then offscreen elements
    const prioritized = [
      ...modalRecords,
      ...regularRecords.filter((r) => r.inView || r.fileEl),
      ...regularRecords.filter((r) => !r.inView && !r.fileEl)
    ].slice(0, maxElements);

    const lines = [];
    const currentEntries = new Map();
    const occMap = new Map();

    for (const rec of prioritized) {
      const el = rec.el;
      const tag = el.tagName;
      refSeq++;
      const ref = '@' + (++sequence);
      identities.set(el, { generation, ref, name: getAccessibleName(el) });
      refMap.set(ref, new WeakRef(el));

      const role = getRoleLabel(el);
      const name = getAccessibleName(el);
      const attrs = [];

      if (rec.inModal) attrs.push('[modal]');
      if (!viewportOnly && rec.inView) attrs.push('[in-view]');

      if (tag === 'INPUT') {
        const t = (el.type || 'text').toLowerCase();
        if (t === 'password') {
          attrs.push('type=password');
          if (el.value) attrs.push('value="••••"');
        } else if (t === 'checkbox' || t === 'radio') {
          attrs.push(el.checked ? 'checked' : 'unchecked');
        } else if (t === 'file') {
          attrs.push('type=file');
          if (el.accept) attrs.push('accept=' + JSON.stringify(norm(el.accept, 40)));
          if (el.multiple) attrs.push('multiple');
          if (el.files && el.files.length) attrs.push('files=' + el.files.length);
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

      const descBody = role + (name ? ' ' + JSON.stringify(name) : '') + (attrs.length ? ' ' + attrs.join(' ') : '');
      const fullLine = '[' + ref + '] ' + descBody;
      lines.push(fullLine);

      const sig = buildElementSignature(el, role, name, occMap);
      currentEntries.set(sig, { descBody, fullLine, ref });
    }

    const scrollEl = document.scrollingElement || document.documentElement;
    const viewport = { width: vw, height: vh };
    const scroll = {
      x: Math.round(window.scrollX || 0),
      y: Math.round(window.scrollY || 0),
      maxY: Math.max(0, Math.round((scrollEl ? scrollEl.scrollHeight : 0) - vh))
    };

    const canDiff = wantDiff && lastSnapUrl === location.href && lastSnapEntries.size > 0;
    let bodyText = '';
    let addedCount = 0;
    let changedCount = 0;
    let removedCount = 0;

    if (canDiff) {
      const diffLines = [];
      for (const [sig, cur] of currentEntries.entries()) {
        const prev = lastSnapEntries.get(sig);
        if (!prev) {
          addedCount++;
          diffLines.push('+ ' + cur.fullLine);
        } else if (prev.descBody !== cur.descBody) {
          changedCount++;
          diffLines.push('~ ' + cur.fullLine);
        }
      }
      for (const [sig, prev] of lastSnapEntries.entries()) {
        if (!currentEntries.has(sig)) {
          removedCount++;
          if (removedCount <= 25) {
            diffLines.push('- ' + prev.descBody);
          }
        }
      }
      bodyText = diffLines.length
        ? 'Diff vs previous: +' + addedCount + ' added, ~' + changedCount + ' changed, -' + removedCount + ' removed (refs refreshed)\\n\\n' + diffLines.join('\\n')
        : '(页面交互元素相对上次快照无变化 · Refs: ' + refSeq + ')';
    } else {
      const combined = [...textLines, ...lines];
      if (crossOriginIframes.length > 0) {
        combined.push('[cross-origin-iframes] ' + crossOriginIframes.slice(0, 4).join(', '));
      }
      bodyText = combined.length ? combined.join('\\n') : '(页面暂无可交互元素，可能仍在加载或为空白页)';
    }

    lastSnapUrl = location.href;
    lastSnapEntries = currentEntries;

    const header =
      'Page: ' + norm(document.title || '(untitled)', 120) + ' (' + location.href + ')\\n' +
      'Viewport: ' + viewport.width + 'x' + viewport.height + ' | Scroll: ' + scroll.y + '/' + scroll.maxY +
      ' | Refs: ' + refSeq +
      (viewportOnly ? ' | Mode: viewportOnly' : '') +
      (canDiff ? ' | Mode: diff' : '');

    return {
      url: location.href,
      title: document.title || '',
      viewport,
      scroll,
      interactiveCount: refSeq,
      isDiff: canDiff,
      addedCount,
      changedCount,
      removedCount,
      text: header + '\\n\\n' + bodyText
    };
  }

  function resolveTarget(target) {
    if (!target || typeof target !== 'string') return null;
    const raw = target.trim();
    if (!raw) return null;

    if (raw.startsWith('@')) {
      const wr = refMap.get(raw);
      const el = wr ? wr.deref() : null;
      const identity = el && identities.get(el);
      if (!el || !el.isConnected || identity?.generation !== generation || identity.ref !== raw ||
          identity.name !== getAccessibleName(el)) throw Error('STALE_REFERENCE: ' + raw);
      return el;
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

  function resolveRect(target) {
    const el = resolveTarget(target);
    if (!el) return { ok: false };
    try {
      if (!isFileInput(el)) {
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      }
    } catch {}
    const rect = getAbsoluteRect(el);
    const isPassword = el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'password';
    return {
      ok: true,
      x: Math.round(rect.cx),
      y: Math.round(rect.cy),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      tag: el.tagName.toLowerCase(),
      role: getRoleLabel(el),
      label: getAccessibleName(el),
      text: norm(el.innerText || el.value || '', 120),
      href: el.tagName === 'A' ? String(el.getAttribute('href') || '') : '',
      isPassword,
      isFileInput: isFileInput(el),
      isContentEditable: Boolean(el.isContentEditable)
    };
  }

  function click(target, opts = {}) {
    const el = resolveTarget(target);
    if (!el) return { ok: false, error: '未找到目标元素: ' + target + '（请先调用 snapshot 刷新 @N 引用）' };
    try {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    } catch {}
    const rect = getAbsoluteRect(el);
    try { el.focus({ preventScroll: true }); } catch {}
    const win = el.ownerDocument.defaultView || window;
    const isRight = opts && opts.button === 'right';
    const clickCount = opts && opts.clickCount === 2 ? 2 : 1;
    const button = isRight ? 2 : 0;
    const evOpts = { bubbles: true, cancelable: true, view: win, clientX: rect.cx, clientY: rect.cy, button, detail: clickCount };

    if (isRight) {
      try { el.dispatchEvent(new PointerEvent('pointerdown', evOpts)); } catch {}
      try { el.dispatchEvent(new MouseEvent('mousedown', evOpts)); } catch {}
      try { el.dispatchEvent(new PointerEvent('pointerup', evOpts)); } catch {}
      try { el.dispatchEvent(new MouseEvent('mouseup', evOpts)); } catch {}
      try { el.dispatchEvent(new MouseEvent('contextmenu', evOpts)); } catch {}
    } else {
      for (let i = 1; i <= clickCount; i++) {
        const stepOpts = { ...evOpts, detail: i };
        try { el.dispatchEvent(new PointerEvent('pointerdown', stepOpts)); } catch {}
        try { el.dispatchEvent(new MouseEvent('mousedown', stepOpts)); } catch {}
        try { el.dispatchEvent(new PointerEvent('pointerup', stepOpts)); } catch {}
        try { el.dispatchEvent(new MouseEvent('mouseup', stepOpts)); } catch {}
        if (i === 1) {
          el.click();
        } else {
          try { el.dispatchEvent(new MouseEvent('click', stepOpts)); } catch {}
          try { el.dispatchEvent(new MouseEvent('dblclick', stepOpts)); } catch {}
        }
      }
    }
    return {
      ok: true,
      tag: el.tagName.toLowerCase(),
      label: getAccessibleName(el),
      x: Math.round(rect.cx),
      y: Math.round(rect.cy),
      button: isRight ? 'right' : 'left',
      clickCount
    };
  }

  function hover(target) {
    const el = resolveTarget(target);
    if (!el) return { ok: false, error: '未找到悬停目标: ' + target };
    try {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    } catch {}
    const rect = getAbsoluteRect(el);
    const win = el.ownerDocument.defaultView || window;
    const opts = { bubbles: true, cancelable: true, view: win, clientX: rect.cx, clientY: rect.cy };
    try { el.dispatchEvent(new PointerEvent('pointerover', opts)); } catch {}
    try { el.dispatchEvent(new PointerEvent('pointerenter', { ...opts, bubbles: false })); } catch {}
    try { el.dispatchEvent(new MouseEvent('mouseover', opts)); } catch {}
    try { el.dispatchEvent(new MouseEvent('mouseenter', { ...opts, bubbles: false })); } catch {}
    try { el.dispatchEvent(new PointerEvent('pointermove', opts)); } catch {}
    try { el.dispatchEvent(new MouseEvent('mousemove', opts)); } catch {}
    return {
      ok: true,
      tag: el.tagName.toLowerCase(),
      label: getAccessibleName(el),
      x: Math.round(rect.cx),
      y: Math.round(rect.cy)
    };
  }

  function dragAndDrop(sourceTarget, destTarget) {
    const src = resolveTarget(sourceTarget);
    const dst = resolveTarget(destTarget);
    if (!src) return { ok: false, error: '未找到拖拽源元素: ' + sourceTarget };
    if (!dst) return { ok: false, error: '未找到拖拽落点元素: ' + destTarget };
    try { src.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); } catch {}
    const r1 = getAbsoluteRect(src);
    try { dst.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); } catch {}
    const r2 = getAbsoluteRect(dst);
    const win = src.ownerDocument.defaultView || window;
    const dt = typeof DataTransfer === 'function' ? new DataTransfer() : null;
    const mkDrag = (type, r) => new DragEvent(type, {
      bubbles: true,
      cancelable: true,
      view: win,
      clientX: r.cx,
      clientY: r.cy,
      dataTransfer: dt
    });
    try { src.dispatchEvent(mkDrag('dragstart', r1)); } catch {}
    try { dst.dispatchEvent(mkDrag('dragenter', r2)); } catch {}
    try { dst.dispatchEvent(mkDrag('dragover', r2)); } catch {}
    try { dst.dispatchEvent(mkDrag('drop', r2)); } catch {}
    try { src.dispatchEvent(mkDrag('dragend', r2)); } catch {}
    return {
      ok: true,
      from: { x: Math.round(r1.cx), y: Math.round(r1.cy), label: getAccessibleName(src) },
      to: { x: Math.round(r2.cx), y: Math.round(r2.cy), label: getAccessibleName(dst) }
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

  function focusForNativeType(target, clearFirst = true) {
    const el = resolveTarget(target);
    if (!el) return { ok: false, error: '未找到输入元素: ' + target };
    try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); } catch {}
    try { el.click(); } catch {}
    try { el.focus({ preventScroll: true }); } catch {}
    if (clearFirst) {
      try {
        if (el.isContentEditable) {
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(el);
          sel.removeAllRanges();
          sel.addRange(range);
        } else if (typeof el.select === 'function') {
          el.select();
        }
      } catch {}
    }
    const rect = getAbsoluteRect(el);
    return { ok: true, tag: el.tagName.toLowerCase(), label: getAccessibleName(el), x: Math.round(rect.cx), y: Math.round(rect.cy) };
  }

  function annotateRefs(enable = true) {
    const existing = document.getElementById('__lucent_som_overlay__');
    if (existing) existing.remove();
    if (!enable) return { ok: true, count: 0 };

    if (refMap.size === 0) {
      snapshot({ viewportOnly: true, maxElements: 120, includeText: false });
    }
    const overlay = document.createElement('div');
    overlay.id = '__lucent_som_overlay__';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646;overflow:hidden;';

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 860;
    let count = 0;

    for (const [ref, wr] of refMap.entries()) {
      if (count >= 120) break;
      const el = wr ? wr.deref() : null;
      if (!el || !el.isConnected || !isVisible(el)) continue;
      const rect = getAbsoluteRect(el);
      if (rect.y + rect.height <= 0 || rect.y >= vh || rect.x + rect.width <= 0 || rect.x >= vw) continue;

      const box = document.createElement('div');
      box.style.cssText =
        'position:fixed;' +
        'left:' + Math.max(0, Math.round(rect.x)) + 'px;' +
        'top:' + Math.max(0, Math.round(rect.y)) + 'px;' +
        'width:' + Math.max(4, Math.round(rect.width)) + 'px;' +
        'height:' + Math.max(4, Math.round(rect.height)) + 'px;' +
        'border:1.5px solid rgba(56,189,248,0.88);' +
        'border-radius:4px;' +
        'box-sizing:border-box;';

      const tag = document.createElement('span');
      tag.textContent = ref;
      tag.style.cssText =
        'position:absolute;top:-1px;left:-1px;padding:0 4px;height:15px;line-height:15px;' +
        'background:#0f172a;color:#38bdf8;border:1px solid #38bdf8;border-radius:3px;' +
        'font:700 10px/15px ui-monospace,Consolas,monospace;white-space:nowrap;';
      box.appendChild(tag);
      overlay.appendChild(box);
      count++;
    }
    (document.documentElement || document.body).appendChild(overlay);
    return { ok: true, count };
  }

  function extractStructured(opts = {}) {
    const mode = opts.mode || 'auto';
    const maxRows = Math.max(1, Math.min(500, Number(opts.maxRows) || 120));
    const root = opts.selector ? (resolveTarget(opts.selector) || document.body) : (document.body || document.documentElement);
    if (!root) return { tables: [], lists: [], csv: '' };

    const tables = [];
    if (mode === 'auto' || mode === 'table') {
      const tableEls = root.tagName === 'TABLE' ? [root] : Array.from(root.querySelectorAll('table'));
      for (const tbl of tableEls) {
        if (!isVisible(tbl)) continue;
        const rawRows = Array.from(tbl.querySelectorAll('tr')).filter((r) => isVisible(r));
        if (rawRows.length < 2) continue;
        const headerCells = Array.from(rawRows[0].querySelectorAll('th,td')).map((c, idx) => norm(c.innerText || '', 80) || ('col_' + (idx + 1)));
        const hasTh = rawRows[0].querySelectorAll('th').length > 0;
        const dataRows = (hasTh ? rawRows.slice(1) : rawRows).slice(0, maxRows);
        const rows = [];
        for (const tr of dataRows) {
          const cells = Array.from(tr.querySelectorAll('td,th')).map((c) => norm(c.innerText || '', 240));
          if (cells.every((c) => !c)) continue;
          const obj = {};
          for (let i = 0; i < Math.max(headerCells.length, cells.length); i++) {
            const key = hasTh ? (headerCells[i] || ('col_' + (i + 1))) : ('col_' + (i + 1));
            obj[key] = cells[i] || '';
          }
          rows.push(obj);
        }
        if (rows.length > 0) {
          tables.push({ headers: hasTh ? headerCells : Object.keys(rows[0]), rowCount: rows.length, rows });
        }
        if (tables.length >= 8) break;
      }
    }

    const lists = [];
    if (mode === 'list' || (mode === 'auto' && tables.length === 0)) {
      const containers = Array.from(root.querySelectorAll('ul, ol, [role="list"], main, section, div')).slice(0, 400);
      const seenItems = new WeakSet();
      for (const container of containers) {
        if (!isVisible(container) || container.children.length < 3) continue;
        const kids = Array.from(container.children).filter((k) => isVisible(k) && !seenItems.has(k));
        if (kids.length < 3) continue;
        const firstTag = kids[0].tagName;
        const sameTag = kids.filter((k) => k.tagName === firstTag);
        if (sameTag.length < 3 || sameTag.length < kids.length * 0.7) continue;
        const items = [];
        for (const k of sameTag.slice(0, maxRows)) {
          const text = norm(k.innerText || '', 260);
          if (text.length < 6) continue;
          const link = k.querySelector('a[href]');
          const heading = k.querySelector('h1,h2,h3,h4,strong,[role="heading"]');
          items.push({
            title: heading ? norm(heading.innerText || '', 120) : text.split('\\n')[0].slice(0, 100),
            text,
            href: link ? link.href : ''
          });
          seenItems.add(k);
        }
        if (items.length >= 3) {
          lists.push({ itemCount: items.length, items });
        }
        if (lists.length >= 4) break;
      }
    }

    let csv = '';
    if (tables.length > 0) {
      const t0 = tables[0];
      const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      csv = [t0.headers.map(esc).join(','), ...t0.rows.map((r) => t0.headers.map((h) => esc(r[h])).join(','))].join('\\n');
    } else if (lists.length > 0) {
      const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      csv = ['"title","text","href"', ...lists[0].items.map((it) => [esc(it.title), esc(it.text), esc(it.href)].join(','))].join('\\n');
    }

    return { url: location.href, title: document.title || '', tableCount: tables.length, listCount: lists.length, tables, lists, csv };
  }

  async function pageFetch(opts = {}) {
    const targetUrl = String(opts.url || '').trim();
    if (!targetUrl) return { ok: false, error: 'Missing url' };
    const method = String(opts.method || 'GET').toUpperCase();
    const timeoutMs = Math.max(1000, Math.min(25000, Number(opts.timeoutMs) || 12000));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const start = Date.now();
    try {
      const init = {
        method,
        credentials: 'include',
        headers: opts.headers && typeof opts.headers === 'object' ? opts.headers : {},
        signal: ctrl.signal
      };
      if (method !== 'GET' && method !== 'HEAD' && opts.body !== undefined) {
        init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
      }
      const res = await fetch(targetUrl, init);
      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      const truncated = rawText.length > 64000;
      const bodyText = truncated ? rawText.slice(0, 64000) : rawText;
      let json = undefined;
      if (contentType.includes('json') || bodyText.trim().startsWith('{') || bodyText.trim().startsWith('[')) {
        try { json = JSON.parse(rawText); } catch {}
      }
      const headers = {};
      res.headers.forEach((v, k) => { headers[k] = v; });
      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        durationMs: Date.now() - start,
        contentType,
        headers,
        truncated,
        ...(json !== undefined ? { json } : { text: bodyText })
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        durationMs: Date.now() - start,
        error: err && err.message ? String(err.message) : String(err)
      };
    } finally {
      clearTimeout(timer);
    }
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

  window.__lucentAgent = {
    __v: 4,
    snapshot,
    ref: resolveTarget,
    resolveRect,
    click,
    hover,
    dragAndDrop,
    fill,
    focusForNativeType,
    annotateRefs,
    extractStructured,
    pageFetch,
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

export function buildClickExecScript(
  target: string,
  opts?: { button?: 'left' | 'right'; clickCount?: 1 | 2 }
): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.click(${JSON.stringify(target)}, ${JSON.stringify(opts ?? {})})`
}

export function buildHoverExecScript(target: string): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.hover(${JSON.stringify(target)})`
}

export function buildDragAndDropExecScript(source: string, destination: string): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.dragAndDrop(${JSON.stringify(source)}, ${JSON.stringify(destination)})`
}

export function buildFillExecScript(
  target: string,
  value: string,
  submit = false
): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.fill(${JSON.stringify(target)}, ${JSON.stringify(value)}, ${JSON.stringify({ submit })})`
}

export function buildFocusForNativeTypeScript(target: string, clearFirst = true): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.focusForNativeType(${JSON.stringify(target)}, ${JSON.stringify(clearFirst)})`
}

export function buildAnnotateRefsScript(enable: boolean): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.annotateRefs(${JSON.stringify(enable)})`
}

export function buildExtractStructuredScript(opts: StructuredExtractOptions = {}): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.extractStructured(${JSON.stringify(opts)})`
}

export function buildPageFetchScript(opts: PageFetchOptions): string {
  return `${IN_PAGE_AGENT_BOOTSTRAP}; window.__lucentAgent.pageFetch(${JSON.stringify(opts)})`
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
