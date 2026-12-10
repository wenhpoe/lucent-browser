import type { VideoChapterItem, VideoDigestResult } from '@shared/types'
import type { BrowserManager } from '@main/window/browser-manager'
import { completeLlmJson, completeLlmText, hasConfiguredLlm } from '@main/ai/llm-client'

interface TranscriptCue {
  start: number
  text: string
}

interface RawVideoHarvest {
  url: string
  title: string
  platform: 'bilibili' | 'youtube' | 'html5' | 'page'
  durationSec?: number
  description: string
  cues: TranscriptCue[]
}

function formatTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`
}

const HARVEST_VIDEO_SCRIPT = `(async () => {
  const url = location.href;
  const host = location.hostname.toLowerCase();
  const video = document.querySelector('video');
  const durationSec = video && Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : undefined;

  let platform = video ? 'html5' : 'page';
  if (host.includes('bilibili.com')) platform = 'bilibili';
  else if (host.includes('youtube.com') || host.includes('youtu.be')) platform = 'youtube';

  const cues = [];
  let description = '';

  // 1. YouTube native captionTracks extraction (runs with user's logged-in cookies!)
  if (platform === 'youtube') {
    try {
      const pr = window.ytInitialPlayerResponse;
      const desc = pr?.videoDetails?.shortDescription || document.querySelector('#description-inline-expander, #description')?.innerText || '';
      description = String(desc).slice(0, 2200);
      const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
      if (tracks.length > 0) {
        const preferred =
          tracks.find((t) => /^zh/i.test(t.languageCode || '') && !t.kind) ||
          tracks.find((t) => /^zh/i.test(t.languageCode || '')) ||
          tracks.find((t) => /^en/i.test(t.languageCode || '') && !t.kind) ||
          tracks[0];
        if (preferred && preferred.baseUrl) {
          const capUrl = preferred.baseUrl + (preferred.baseUrl.includes('?') ? '&' : '?') + 'fmt=json3';
          const res = await fetch(capUrl, { credentials: 'include' });
          if (res.ok) {
            const json = await res.json();
            for (const ev of (json.events || [])) {
              const segs = (ev.segs || []).map((s) => s.utf8 || '').join('').replace(/\\s+/g, ' ').trim();
              if (segs) {
                cues.push({ start: Math.floor((ev.tStartMs || 0) / 1000), text: segs });
              }
            }
          }
        }
      }
    } catch {}
  }

  // 2. Bilibili subtitle extraction using logged-in page session
  if (platform === 'bilibili' && cues.length === 0) {
    try {
      const st = window.__INITIAL_STATE__ || {};
      const vdata = st.videoData || {};
      description = String(vdata.desc || document.querySelector('.basic-desc-info, .desc-info-text')?.innerText || '').slice(0, 2200);
      const bvid = vdata.bvid || (url.match(/BV[0-9A-Za-z]+/) || [])[0] || '';
      const cid = vdata.cid || (Array.isArray(vdata.pages) && vdata.pages[0]?.cid) || '';
      if (bvid && cid) {
        const res = await fetch('https://api.bilibili.com/x/player/wbi/v2?bvid=' + encodeURIComponent(bvid) + '&cid=' + encodeURIComponent(cid), {
          credentials: 'include'
        });
        if (res.ok) {
          const json = await res.json();
          const subs = json?.data?.subtitle?.subtitles || [];
          const picked =
            subs.find((s) => /zh/i.test(s.lan || '') && !/ai/i.test(s.lan || '')) ||
            subs.find((s) => /zh/i.test(s.lan || '')) ||
            subs[0];
          if (picked && picked.subtitle_url) {
            const subUrl = picked.subtitle_url.startsWith('//') ? 'https:' + picked.subtitle_url : picked.subtitle_url;
            const subRes = await fetch(subUrl);
            if (subRes.ok) {
              const subJson = await subRes.json();
              for (const row of (subJson.body || [])) {
                const txt = String(row.content || '').replace(/\\s+/g, ' ').trim();
                if (txt) cues.push({ start: Math.floor(Number(row.from) || 0), text: txt });
              }
            }
          }
        }
      }
    } catch {}
  }

  // 3. Generic HTML5 <video> textTracks or <track> WebVTT fallback
  if (video && cues.length === 0) {
    try {
      for (const track of Array.from(video.textTracks || [])) {
        if (track.cues && track.cues.length > 0) {
          for (const cue of Array.from(track.cues)) {
            const txt = String(cue.text || '').replace(/<[^>]+>/g, '').replace(/\\s+/g, ' ').trim();
            if (txt) cues.push({ start: Math.floor(cue.startTime || 0), text: txt });
          }
          break;
        }
      }
      if (cues.length === 0) {
        const trackEl = video.querySelector('track[src]');
        if (trackEl && trackEl.src) {
          const vttRes = await fetch(trackEl.src);
          if (vttRes.ok) {
            const vtt = await vttRes.text();
            const blocks = vtt.split(/\\n\\s*\\n/);
            for (const b of blocks) {
              const m = b.match(/(\\d{1,2}:)?(\\d{2}):(\\d{2})[.,]\\d+\\s*-->/);
              if (!m) continue;
              const h = m[1] ? parseInt(m[1], 10) : 0;
              const min = parseInt(m[2], 10);
              const sec = parseInt(m[3], 10);
              const txt = b.split(/\\n/).filter((l) => !l.includes('-->') && !/^\\d+$/.test(l.trim()) && !/^WEBVTT/i.test(l.trim())).join(' ').replace(/<[^>]+>/g, '').trim();
              if (txt) cues.push({ start: h * 3600 + min * 60 + sec, text: txt });
            }
          }
        }
      }
    } catch {}
  }

  if (!description) {
    description = (document.querySelector('meta[name="description"]')?.getAttribute('content') || document.body?.innerText || '')
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 2600);
  }

  return {
    url,
    title: document.title || '当前视频',
    platform,
    durationSec,
    description,
    cues: cues.slice(0, 900)
  };
})()`

function compactTranscriptForLlm(cues: TranscriptCue[], maxChars = 14_000): string {
  if (cues.length === 0) return ''
  // Merge short consecutive cues into ~20s timestamped chunks for clean chaptering
  const merged: Array<{ start: number; text: string }> = []
  let bucketStart = cues[0].start
  let bucketText = ''

  for (const cue of cues) {
    if (cue.start - bucketStart >= 22 && bucketText.length > 0) {
      merged.push({ start: bucketStart, text: bucketText.trim() })
      bucketStart = cue.start
      bucketText = cue.text
    } else {
      bucketText += (bucketText ? ' ' : '') + cue.text
    }
  }
  if (bucketText.trim()) merged.push({ start: bucketStart, text: bucketText.trim() })

  const lines = merged.map((b) => `[${formatTimestamp(b.start)}] ${b.text}`)
  const joined = lines.join('\n')
  if (joined.length <= maxChars) return joined

  // Evenly sample across full video duration so ending chapters aren't cut off
  const step = Math.ceil(lines.length / 95)
  return lines
    .filter((_, i) => i % step === 0 || i === lines.length - 1)
    .join('\n')
    .slice(0, maxChars)
}

function deterministicChaptersFromCues(cues: TranscriptCue[]): VideoChapterItem[] {
  if (cues.length === 0) return []
  const chunkCount = Math.min(6, Math.max(2, Math.ceil(cues.length / 35)))
  const per = Math.max(1, Math.ceil(cues.length / chunkCount))
  const out: VideoChapterItem[] = []
  for (let i = 0; i < cues.length; i += per) {
    const slice = cues.slice(i, i + per)
    const start = slice[0].start
    const snippet = slice
      .slice(0, 6)
      .map((s) => s.text)
      .join(' ')
      .slice(0, 95)
    out.push({
      seconds: start,
      timestampLabel: formatTimestamp(start),
      title: `片段 ${out.length + 1}`,
      summary: snippet
    })
  }
  return out
}

export class VideoDigestEngine {
  private lastDigestByTab = new Map<string, { digest: VideoDigestResult; fullTranscript: string }>()

  constructor(private browser: BrowserManager) {}

  async digestActiveVideo(tabId?: string): Promise<VideoDigestResult> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) throw new Error('请先打开一个视频或播客页面。')
    const info = this.browser.getTabInfo(id)
    const wc = this.browser.getTabWebContents(id)
    if (!info || !wc || info.isInternal || wc.isDestroyed()) {
      throw new Error('请先切换到包含视频的网页再启动视频精读。')
    }

    const harvest = (await wc.executeJavaScript(HARVEST_VIDEO_SCRIPT)) as RawVideoHarvest

    // Also inspect X-Ray captures for any intercepted subtitle JSON (Bilibili / YouTube / podcast)
    if (harvest.cues.length === 0) {
      const xrayItems = this.browser.cdp.getCaptures(id)
      for (const item of xrayItems) {
        if (!/(subtitle|timedtext|caption|aisubtitle)/i.test(item.url)) continue
        try {
          const parsed = JSON.parse(item.bodyText) as {
            body?: Array<{ from?: number; content?: string }>
            events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>
          }
          if (Array.isArray(parsed.body)) {
            for (const row of parsed.body) {
              if (row.content?.trim()) {
                harvest.cues.push({ start: Math.floor(Number(row.from) || 0), text: row.content.trim() })
              }
            }
          } else if (Array.isArray(parsed.events)) {
            for (const ev of parsed.events) {
              const txt = (ev.segs ?? []).map((s) => s.utf8 ?? '').join('').trim()
              if (txt) {
                harvest.cues.push({ start: Math.floor((ev.tStartMs ?? 0) / 1000), text: txt })
              }
            }
          }
          if (harvest.cues.length > 0) break
        } catch {
          // Ignore non-JSON capture
        }
      }
    }

    const compactTranscript = compactTranscriptForLlm(harvest.cues)
    const settings = this.browser.settings.get()

    if (!hasConfiguredLlm(settings)) {
      const fallback: VideoDigestResult = {
        tabId: id,
        url: harvest.url,
        title: harvest.title,
        platform: harvest.platform,
        durationSec: harvest.durationSec,
        hasTranscript: harvest.cues.length > 0,
        transcriptCount: harvest.cues.length,
        overview:
          harvest.cues.length > 0
            ? `已提取 ${harvest.cues.length} 条真实字幕轨（配置 DeepSeek/OpenAI API Key 后可生成深度 AI 章节精读与问答）。`
            : harvest.description.slice(0, 260) || '未检测到字幕轨，可开启 X-Ray 并播放视频加载字幕后重试。',
        keyTakeaways: harvest.cues.slice(0, 4).map((c) => `[${formatTimestamp(c.start)}] ${c.text}`),
        chapters: deterministicChaptersFromCues(harvest.cues),
        rawTranscriptSnippet: compactTranscript.slice(0, 3000)
      }
      this.lastDigestByTab.set(id, { digest: fallback, fullTranscript: compactTranscript })
      return fallback
    }

    const parsed = await completeLlmJson<{
      overview?: string
      keyTakeaways?: string[]
      chapters?: Array<{ seconds?: number; title?: string; summary?: string }>
    }>(
      settings,
      `你是 Lucent 浏览器的视频/播客 AI 精读助手。根据提供的带时间戳字幕或页面简介，提炼高质量简体中文精读笔记。
严格输出 JSON：
{
  "overview": "2~3 句话精准概括整段视频核心主题与价值",
  "keyTakeaways": ["核心观点/金句 1", "核心观点/金句 2", "核心观点/金句 3", "核心观点/金句 4"],
  "chapters": [
    {"seconds": 0, "title": "章节标题(<=16字)", "summary": "该段核心内容(<=48字)"}
  ]
}
规则：
1. chapters 必须严格对应字幕中的真实时间秒数（整数），按时间先后排列，划分 3~8 个清晰章节。
2. 如果字幕缺失仅有简介，仍输出 overview 与 keyTakeaways，chapters 尽量提取简介里的章节时间点（若无则返回空数组）。`,
      `视频标题：${harvest.title}
平台：${harvest.platform} | 时长：${harvest.durationSec ? formatTimestamp(harvest.durationSec) : '未知'}
视频简介：${harvest.description.slice(0, 1800)}

带时间戳字幕轨（共 ${harvest.cues.length} 条）：
${compactTranscript || '（未获取到字幕轨，请结合标题与简介解读）'}`,
      { preferFast: false, temperature: 0.25, timeoutMs: 60_000 }
    )

    const chapters: VideoChapterItem[] = Array.isArray(parsed.chapters)
      ? parsed.chapters
          .map((c) => {
            const sec = Math.max(0, Math.floor(Number(c?.seconds) || 0))
            return {
              seconds: sec,
              timestampLabel: formatTimestamp(sec),
              title: String(c?.title || '章节').trim(),
              summary: String(c?.summary || '').trim()
            }
          })
          .filter((c) => Boolean(c.title))
      : []

    const result: VideoDigestResult = {
      tabId: id,
      url: harvest.url,
      title: harvest.title,
      platform: harvest.platform,
      durationSec: harvest.durationSec,
      hasTranscript: harvest.cues.length > 0,
      transcriptCount: harvest.cues.length,
      overview: parsed.overview?.trim() || '已完成视频内容提炼。',
      keyTakeaways: Array.isArray(parsed.keyTakeaways)
        ? parsed.keyTakeaways.map((k) => String(k).trim()).filter(Boolean).slice(0, 8)
        : [],
      chapters,
      rawTranscriptSnippet: compactTranscript.slice(0, 3500)
    }

    this.lastDigestByTab.set(id, { digest: result, fullTranscript: compactTranscript })
    return result
  }

  async seekVideo(seconds: number, tabId?: string): Promise<boolean> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) return false
    const wc = this.browser.getTabWebContents(id)
    if (!wc || wc.isDestroyed()) return false
    const targetSec = Math.max(0, Number(seconds) || 0)

    const ok = (await wc
      .executeJavaScript(`(() => {
        const vids = Array.from(document.querySelectorAll('video'));
        const v = vids.find((x) => x.readyState > 0 || x.duration > 0) || vids[0];
        if (!v) return false;
        v.currentTime = ${targetSec};
        if (v.paused) {
          v.play().catch(() => {});
        }
        return true;
      })()`)
      .catch(() => false)) as boolean

    if (ok) {
      this.browser.sendToast(`已跳转视频至 ${formatTimestamp(targetSec)}`, 'info')
    }
    return ok
  }

  async askQuestion(question: string, tabId?: string): Promise<string> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) throw new Error('请先打开视频页面。')
    const cached = this.lastDigestByTab.get(id)
    if (!cached) {
      throw new Error('请先点击「解析当前视频」提取字幕和章节后再提问。')
    }
    const { content } = await completeLlmText(
      this.browser.settings.get(),
      [
        {
          role: 'system',
          content:
            '你是视频内容问答专家。严格依据下方带时间戳的字幕与概要回答用户提问；在提及视频具体位置时请标注 [MM:SS] 时间戳，简洁准确。'
        },
        {
          role: 'user',
          content: `视频标题：${cached.digest.title}
摘要：${cached.digest.overview}
字幕片段：
${cached.fullTranscript.slice(0, 12_000)}

用户问题：${question}`
        }
      ],
      { preferFast: true, temperature: 0.3, timeoutMs: 40_000 }
    )
    return content
  }
}
