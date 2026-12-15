import { dialog } from 'electron'
import { writeFileSync } from 'fs'
import type { ExtractedTableResult } from '@shared/types'
import type { BrowserManager } from '@main/window/browser-manager'
import { completeLlmJson, hasConfiguredLlm } from '@main/ai/llm-client'

interface DomHarvestPayload {
  url: string
  title: string
  tables: Array<{ headers: string[]; rows: string[][] }>
  repeatingLists: Array<{ selectorHint: string; items: string[][] }>
  pageTextSnippet: string
  hasNextPage: boolean
}

const HARVEST_DOM_SCRIPT = `(() => {
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const tables = [];
  for (const tbl of Array.from(document.querySelectorAll('table')).slice(0, 6)) {
    const r = tbl.getBoundingClientRect();
    if (r.width < 80 || r.height < 24) continue;
    const headerCells = Array.from(tbl.querySelectorAll('thead th, tr:first-child th')).map((c) => clean(c.innerText)).filter(Boolean);
    const bodyRows = [];
    for (const tr of Array.from(tbl.querySelectorAll('tbody tr, tr')).slice(0, 120)) {
      const cells = Array.from(tr.querySelectorAll('td')).map((c) => clean(c.innerText).slice(0, 180));
      if (cells.length >= 2 && cells.some(Boolean)) bodyRows.push(cells);
    }
    if (bodyRows.length >= 1) {
      tables.push({
        headers: headerCells.length > 0 ? headerCells : bodyRows[0].map((_, idx) => '列' + (idx + 1)),
        rows: bodyRows.slice(0, 80)
      });
    }
  }

  // Detect repeating structured cards / list items (e-commerce, API pricing, job boards, forum threads)
  const repeatingLists = [];
  const containers = Array.from(document.querySelectorAll('ul, ol, main, section, [role="list"], div'));
  const seenSig = new Set();
  for (const box of containers) {
    if (repeatingLists.length >= 4) break;
    if (box.closest('#__lucent_agent_hud__,#__lucent_ghost_writer__,nav,footer')) continue;
    const children = Array.from(box.children).filter((ch) => {
      const r = ch.getBoundingClientRect();
      return r.width >= 100 && r.height >= 24 && clean(ch.innerText).length >= 8;
    });
    if (children.length < 3 || children.length > 120) continue;
    const tag0 = children[0].tagName;
    const sameTagCount = children.filter((c) => c.tagName === tag0).length;
    if (sameTagCount < children.length * 0.75) continue;
    const sig = tag0 + ':' + children.length + ':' + clean(children[0].innerText).slice(0, 30);
    if (seenSig.has(sig)) continue;
    seenSig.add(sig);

    const items = children.slice(0, 60).map((ch) => {
      const parts = (ch.innerText || '')
        .split(/\\n+/)
        .map((line) => clean(line))
        .filter((line) => line.length >= 1)
        .slice(0, 8);
      const link = ch.querySelector('a[href]');
      if (link && link.href && !parts.includes(link.href)) {
        parts.push(link.href);
      }
      return parts;
    });
    if (items.length >= 3) {
      repeatingLists.push({ selectorHint: box.tagName.toLowerCase(), items });
    }
  }

  // Detect "Next Page" button for optional multi-page pagination
  const nextBtn = Array.from(document.querySelectorAll('a, button, [role="button"]')).find((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.height < 16) return false;
    const txt = clean(el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '');
    return /^(下一页|下页|Next|Next Page|>|»)$/i.test(txt) || /next[-_ ]?page/i.test(el.className || '');
  });

  return {
    url: location.href,
    title: document.title,
    tables,
    repeatingLists,
    pageTextSnippet: clean(document.body?.innerText || '').slice(0, 5000),
    hasNextPage: Boolean(nextBtn)
  };
})()`

const CLICK_NEXT_PAGE_SCRIPT = `(() => {
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const nextBtn = Array.from(document.querySelectorAll('a, button, [role="button"]')).find((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.height < 16) return false;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    const txt = clean(el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '');
    return /^(下一页|下页|Next|Next Page|>|»)$/i.test(txt) || /next[-_ ]?page/i.test(el.className || '');
  });
  if (!nextBtn) return { clicked: false };
  nextBtn.scrollIntoView({ block: 'center' });
  const r = nextBtn.getBoundingClientRect();
  nextBtn.click();
  return { clicked: true, x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`

function escapeCsvCell(val: string): string {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function escapeXml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Generates an Excel SpreadsheetML (.xls) XML workbook that opens natively
 * in Microsoft Excel, WPS Office, and Apple Numbers with clean headers and zero encoding issues.
 */
function buildExcelXml(table: ExtractedTableResult): string {
  const headerCells = table.columns
    .map((c) => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`)
    .join('')
  const dataRows = table.rows
    .map((row) => {
      const cells = table.columns
        .map((col) => {
          const raw = String(row[col] ?? '')
          const isNum = /^-?\d+(\.\d+)?$/.test(raw.trim()) && raw.trim().length <= 15
          const type = isNum ? 'Number' : 'String'
          return `<Cell><Data ss:Type="${type}">${escapeXml(raw)}</Data></Cell>`
        })
        .join('')
      return `<Row>${cells}</Row>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="hdr">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="LucentData">
    <Table>
      <Row>${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`
}

function deterministicFallbackExtract(harvest: DomHarvestPayload): ExtractedTableResult {
  if (harvest.tables.length > 0) {
    // Pick largest HTML table
    const best = [...harvest.tables].sort((a, b) => b.rows.length - a.rows.length)[0]
    const columns = best.headers.map((h, i) => h || `列${i + 1}`)
    const rows = best.rows.map((cells) => {
      const rec: Record<string, string> = {}
      columns.forEach((col, i) => {
        rec[col] = cells[i] ?? ''
      })
      return rec
    })
    return {
      title: harvest.title || '网页表格数据',
      sourceUrl: harvest.url,
      pagesScanned: 1,
      usedXRay: false,
      columns,
      rows,
      summary: `直接识别 HTML 表格，共提取 ${rows.length} 条记录（免 API Key 结构解析）`
    }
  }

  if (harvest.repeatingLists.length > 0) {
    const best = [...harvest.repeatingLists].sort((a, b) => b.items.length - a.items.length)[0]
    const maxCols = Math.min(6, Math.max(...best.items.map((it) => it.length), 1))
    const columns = Array.from({ length: maxCols }, (_, i) => `字段${i + 1}`)
    const rows = best.items.map((parts) => {
      const rec: Record<string, string> = {}
      columns.forEach((col, i) => {
        rec[col] = parts[i] ?? ''
      })
      return rec
    })
    return {
      title: harvest.title || '网页列表数据',
      sourceUrl: harvest.url,
      pagesScanned: 1,
      usedXRay: false,
      columns,
      rows,
      summary: `自动识别重复列表结构，共提取 ${rows.length} 条记录`
    }
  }

  return {
    title: harvest.title || '数据抽取',
    sourceUrl: harvest.url,
    pagesScanned: 1,
    usedXRay: false,
    columns: ['内容'],
    rows: [],
    summary: '未在页面中检测到明显的表格或重复列表，可配置 AI 模型后按自然语言提取。'
  }
}

export class DataExtractorEngine {
  constructor(private browser: BrowserManager) {}

  async extract(opts: {
    tabId?: string
    instruction?: string
    maxPages?: number
    includeXRay?: boolean
  }): Promise<ExtractedTableResult> {
    const tabId = opts.tabId || this.browser.getStateSnapshot().activeTabId
    if (!tabId) throw new Error('当前没有可抽取数据的网页标签。')
    const info = this.browser.getTabInfo(tabId)
    const wc = this.browser.getTabWebContents(tabId)
    if (!info || !wc || info.isInternal || wc.isDestroyed()) {
      throw new Error('请先打开一个真实网页后再使用数据抽取器。')
    }

    const maxPages = Math.max(1, Math.min(5, opts.maxPages ?? 1))
    const instruction = (opts.instruction || '').trim()
    const settings = this.browser.settings.get()
    const spaceId = info.spaceId

    if (maxPages > 1) {
      this.browser.beginAgentControl(spaceId, {
        source: 'autopilot',
        taskTitle: `网页数据抽取（最多 ${maxPages} 页）`,
        statusText: 'Agent 正在采集数据',
        forceResetStopped: true
      })
    }

    const allHarvests: DomHarvestPayload[] = []
    let xRayDigest = ''

    try {
      if (opts.includeXRay !== false) {
        xRayDigest = this.browser.cdp.formatXRayDigest(tabId, 14_000)
      }

      for (let pageIdx = 1; pageIdx <= maxPages; pageIdx++) {
        if (maxPages > 1) this.browser.controls.check(spaceId)
        if (wc.isDestroyed()) break
        const harvest = (await wc.executeJavaScript(HARVEST_DOM_SCRIPT)) as DomHarvestPayload
        allHarvests.push(harvest)

        if (opts.includeXRay !== false) {
          const latest = this.browser.cdp.formatXRayDigest(tabId, 14_000)
          if (latest.length > xRayDigest.length) xRayDigest = latest
        }

        if (pageIdx >= maxPages || !harvest.hasNextPage) break

        // Click Next Page with live cursor animation
        this.browser.controls.check(spaceId)
        const nextClick = (await wc.executeJavaScript(CLICK_NEXT_PAGE_SCRIPT)) as {
          clicked?: boolean
          x?: number
          y?: number
        }
        if (!nextClick.clicked) break
        if (typeof nextClick.x === 'number' && typeof nextClick.y === 'number') {
          this.browser.emitAgentCursor(tabId, {
            x: nextClick.x,
            y: nextClick.y,
            label: `正在翻到第 ${pageIdx + 1} 页`,
            kind: 'click'
          })
        }
        await new Promise((r) => setTimeout(r, 1500))
      }
    } finally {
      if (maxPages > 1) {
        this.browser.clearAgentControl(spaceId)
      }
    }

    const primaryHarvest = allHarvests[0]
    if (!hasConfiguredLlm(settings)) {
      const merged = deterministicFallbackExtract({
        ...primaryHarvest,
        tables: allHarvests.flatMap((h) => h.tables),
        repeatingLists: allHarvests.flatMap((h) => h.repeatingLists)
      })
      merged.pagesScanned = allHarvests.length
      return merged
    }

    // Use LLM to intelligently synthesize clean structured columns & deduplicated rows from X-Ray + DOM
    const payloadForLlm = {
      url: primaryHarvest.url,
      title: primaryHarvest.title,
      pagesScanned: allHarvests.length,
      tables: allHarvests.flatMap((h) => h.tables).slice(0, 4),
      repeatingLists: allHarvests.flatMap((h) => h.repeatingLists).slice(0, 4),
      pageTextSnippet: allHarvests.map((h) => h.pageTextSnippet).join('\n---\n').slice(0, 7000),
      xRayJson: xRayDigest.slice(0, 10_000)
    }

    const parsed = await completeLlmJson<{
      title?: string
      summary?: string
      columns?: string[]
      rows?: Array<Record<string, unknown>>
    }>(
      settings,
      `你是高精度网页结构化数据抽取引擎。请综合 DOM 表格、重复列表卡片、正文以及 Network X-Ray 底层 JSON，按照用户要求提取干净、对齐、去重后的表格数据。
严格输出 JSON 对象：
{
  "title": "数据集标题（简洁中文）",
  "summary": "一句话说明提取了什么数据与条目数",
  "columns": ["列名1", "列名2", "..."],
  "rows": [
    {"列名1": "值1", "列名2": "值2"}
  ]
}
规则：
1. 优先采信 Network X-Ray JSON 中的精确数字、价格、时间与完整字段。
2. 所有单元格转为简洁字符串；保留有用链接；最多输出 120 行。
3. 严禁编造页面中不存在的数据。`,
      `用户提取要求：${instruction || '自动识别本页最有价值的列表、表格或产品/条目信息并整理成结构化表格。'}

原始采集数据：
${JSON.stringify(payloadForLlm).slice(0, 24_000)}`,
      { preferFast: false, temperature: 0.1, timeoutMs: 60_000 }
    )

    const columns = Array.isArray(parsed.columns)
      ? parsed.columns.map((c) => String(c).trim()).filter(Boolean)
      : []
    const rows = Array.isArray(parsed.rows)
      ? parsed.rows
          .filter((r) => r && typeof r === 'object')
          .map((r) => {
            const cleanRow: Record<string, string> = {}
            const keys = columns.length > 0 ? columns : Object.keys(r)
            for (const k of keys) {
              const val = (r as Record<string, unknown>)[k]
              cleanRow[k] = val === null || val === undefined ? '' : String(val)
            }
            return cleanRow
          })
      : []

    const finalCols = columns.length > 0 ? columns : rows[0] ? Object.keys(rows[0]) : []

    return {
      title: parsed.title?.trim() || primaryHarvest.title || '网页抽取数据',
      sourceUrl: primaryHarvest.url,
      pagesScanned: allHarvests.length,
      usedXRay: Boolean(xRayDigest),
      columns: finalCols,
      rows,
      summary: parsed.summary?.trim() || `已从 ${allHarvests.length} 页提取 ${rows.length} 条记录`
    }
  }

  async exportTable(
    table: ExtractedTableResult,
    format: 'csv' | 'excel' | 'json' | 'markdown'
  ): Promise<{ saved: boolean; filePath?: string }> {
    const safeName = (table.title || 'lucent-data')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 46)

    const filterMap = {
      csv: { ext: 'csv', name: 'CSV 表格 (Excel 兼容)' },
      excel: { ext: 'xls', name: 'Excel 工作簿 (.xls)' },
      json: { ext: 'json', name: 'JSON 数据文件' },
      markdown: { ext: 'md', name: 'Markdown 表格' }
    }[format]

    const res = await dialog.showSaveDialog(this.browser.window, {
      title: `导出数据 (${filterMap.name})`,
      defaultPath: `${safeName}.${filterMap.ext}`,
      filters: [{ name: filterMap.name, extensions: [filterMap.ext] }]
    })
    if (res.canceled || !res.filePath) return { saved: false }

    if (format === 'csv') {
      const header = table.columns.map(escapeCsvCell).join(',')
      const lines = table.rows.map((r) => table.columns.map((c) => escapeCsvCell(r[c] ?? '')).join(','))
      // UTF-8 BOM so Microsoft Excel displays Chinese cleanly
      writeFileSync(res.filePath, '\uFEFF' + [header, ...lines].join('\r\n'), 'utf-8')
    } else if (format === 'excel') {
      writeFileSync(res.filePath, buildExcelXml(table), 'utf-8')
    } else if (format === 'json') {
      writeFileSync(res.filePath, JSON.stringify(table.rows, null, 2), 'utf-8')
    } else {
      const header = `| ${table.columns.join(' | ')} |`
      const sep = `| ${table.columns.map(() => '---').join(' | ')} |`
      const body = table.rows.map(
        (r) => `| ${table.columns.map((c) => (r[c] ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`
      )
      writeFileSync(res.filePath, `# ${table.title}\n\n${header}\n${sep}\n${body.join('\n')}\n`, 'utf-8')
    }

    this.browser.sendToast(`已导出 ${table.rows.length} 条数据到 ${filterMap.ext.toUpperCase()}`, 'success')
    return { saved: true, filePath: res.filePath }
  }
}
