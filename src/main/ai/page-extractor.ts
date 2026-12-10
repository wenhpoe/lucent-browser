import type { WebContents } from 'electron'
import type { ExtractedPageContent } from '@shared/types'

const MAX_EXTRACTED_CHARS = 24_000

// Lazy-loaded heavy HTML/DOM/Markdown parsers (saves ~25MB Main Process RAM until AI reads a page!)
let cachedParsers: {
  Readability: typeof import('@mozilla/readability').Readability
  parseHTML: typeof import('linkedom').parseHTML
  turndown: import('turndown')
} | null = null

async function getHtmlParsers(): Promise<NonNullable<typeof cachedParsers>> {
  if (cachedParsers) return cachedParsers
  const [{ Readability }, { parseHTML }, { default: TurndownService }] = await Promise.all([
    import('@mozilla/readability'),
    import('linkedom'),
    import('turndown')
  ])
  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-'
  })
  turndown.remove(['script', 'style', 'noscript', 'iframe'])
  turndown.remove((node) => node.nodeName.toLowerCase() === 'svg')

  cachedParsers = { Readability, parseHTML, turndown }
  return cachedParsers
}

const DOM_WALKER_SCRIPT = `
(() => {
  const MAX_CHARS = 26000;
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'TEMPLATE', 'HEAD', 'META', 'LINK']);
  const root = document.querySelector('main, article, [role="main"]') || document.body;
  if (!root) return { title: document.title || '', url: location.href, text: '' };

  const chunks = [];
  let total = 0;

  const isVisible = (el) => {
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  };

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode()) && total < MAX_CHARS) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node;
      if (skipTags.has(el.tagName) || !isVisible(el)) continue;
      if (/^H[1-6]$/.test(el.tagName)) {
        const lvl = Number(el.tagName[1]);
        const headingText = (el.innerText || '').trim();
        if (headingText) {
          const line = '\\n' + '#'.repeat(lvl) + ' ' + headingText + '\\n';
          chunks.push(line);
          total += line.length;
        }
      }
      continue;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent || skipTags.has(parent.tagName) || /^H[1-6]$/.test(parent.tagName)) continue;
      if (!isVisible(parent)) continue;
      const t = (node.nodeValue || '').replace(/\\s+/g, ' ').trim();
      if (t.length >= 2) {
        chunks.push(t + ' ');
        total += t.length + 1;
      }
    }
  }

  return {
    title: document.title || '',
    url: location.href,
    text: chunks.join('').replace(/\\n{3,}/g, '\\n\\n').trim()
  };
})()
`

export async function extractPageContent(
  tabId: string,
  wc: WebContents
): Promise<ExtractedPageContent> {
  const url = wc.getURL()
  const title = wc.getTitle() || url

  // Tier 1: Readability + Turndown in Main Process (CSP-proof, lazy-loaded)
  try {
    const rawHtml = (await wc.executeJavaScript(
      'document.documentElement ? document.documentElement.outerHTML : ""',
      true
    )) as string

    if (rawHtml && rawHtml.length > 100) {
      const { Readability, parseHTML, turndown } = await getHtmlParsers()
      const { document } = parseHTML(rawHtml)
      try {
        Object.defineProperty(document, 'documentURI', { value: url, configurable: true })
      } catch {
        // Ignore if non-configurable
      }

      const reader = new Readability(document as unknown as Document)
      const article = reader.parse()
      if (article?.content) {
        const md = turndown
          .turndown(article.content)
          .replace(/\n{3,}/g, '\n\n')
          .trim()

        if (md.length >= 220) {
          const truncated = md.length > MAX_EXTRACTED_CHARS
          return {
            tabId,
            url,
            title: article.title || title,
            byline: article.byline || undefined,
            markdown: truncated ? `${md.slice(0, MAX_EXTRACTED_CHARS)}\n\n...[内容过长已截断]` : md,
            method: 'readability',
            truncated
          }
        }
      }
    }
  } catch {
    // Fall through to Tier 2 DOM walker
  }

  // Tier 2: Structured Visible-Text DOM Walker (for SPAs, dashboards, social feeds)
  try {
    const res = (await wc.executeJavaScript(DOM_WALKER_SCRIPT, true)) as {
      title?: string
      url?: string
      text?: string
    }
    const text = (res?.text || '').trim()
    const truncated = text.length > MAX_EXTRACTED_CHARS
    return {
      tabId,
      url: res?.url || url,
      title: res?.title || title,
      markdown: truncated
        ? `${text.slice(0, MAX_EXTRACTED_CHARS)}\n\n...[内容过长已截断]`
        : text || '(未能从当前页面提取到可读文本，可尝试开启截屏视觉解读或 X-Ray 网络透视)',
      method: 'dom-walker',
      truncated
    }
  } catch {
    return {
      tabId,
      url,
      title,
      markdown: '(当前页面正在加载或受限，暂时无法提取正文)',
      method: 'dom-walker',
      truncated: false
    }
  }
}

export async function captureViewportDataUrl(wc: WebContents): Promise<string | null> {
  if (wc.isDestroyed()) return null
  try {
    const image = await wc.capturePage()
    if (image.isEmpty()) return null
    const size = image.getSize()
    const target = size.width > 1280 ? image.resize({ width: 1280, quality: 'good' }) : image
    const jpeg = target.toJPEG(82)
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`
  } catch {
    return null
  }
}
