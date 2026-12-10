import { net } from 'electron'
import type { LucentSettings, TriBrainModelId } from '@shared/types'

export interface ResolvedLlmRoute {
  provider: 'deepseek' | 'openai'
  model: string
  baseUrl: string
  apiKey: string
  supportsVision: boolean
}

export type LlmMessageContent =
  | string
  | Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } }
    >

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: LlmMessageContent
}

/**
 * Uses Electron's Chromium network stack (`net.fetch`) so system proxies
 * (Clash / Surge / PAC / corporate proxy) and OS TLS certificates work automatically.
 */
export async function lucentFetch(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<Response> {
  const timeoutMs = init?.timeoutMs ?? 45_000
  const externalSignal = init?.signal
  const ctrl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | null = null

  const onExternalAbort = (): void => ctrl.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      ctrl.abort()
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }
  if (timeoutMs > 0) {
    timer = setTimeout(() => ctrl.abort(), timeoutMs)
  }

  try {
    const fetchImpl = typeof net?.fetch === 'function' ? net.fetch.bind(net) : globalThis.fetch
    const { timeoutMs: _ignored, ...rest } = init ?? {}
    return await fetchImpl(url, {
      ...rest,
      signal: ctrl.signal
    })
  } finally {
    if (timer) clearTimeout(timer)
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort)
    }
  }
}

export function buildCompletionsEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (!clean) return 'https://api.deepseek.com/chat/completions'
  if (/\/chat\/completions$/i.test(clean)) return clean
  return `${clean}/chat/completions`
}

export function hasConfiguredLlm(settings: LucentSettings): boolean {
  return Boolean(settings.deepseek.apiKey.trim() || settings.openai.apiKey.trim())
}

export function resolveLlmRoute(
  settings: LucentSettings,
  opts?: {
    preference?: TriBrainModelId
    requireVision?: boolean
    preferFast?: boolean
  }
): ResolvedLlmRoute {
  const hasDeepSeek = Boolean(settings.deepseek.apiKey.trim())
  const hasOpenAI = Boolean(settings.openai.apiKey.trim())
  const preference = opts?.preference ?? 'auto'

  if (opts?.requireVision) {
    if (!hasOpenAI) {
      throw new Error('该功能需要多模态视觉模型，请前往「设置」填写 OpenAI API Key。')
    }
    return {
      provider: 'openai',
      model: settings.openai.chatModel.trim() || 'gpt-4o',
      baseUrl: settings.openai.baseUrl.trim() || 'https://api.openai.com/v1',
      apiKey: settings.openai.apiKey.trim(),
      supportsVision: true
    }
  }

  const pickDeepSeek = (useReasoner: boolean): ResolvedLlmRoute => {
    if (!hasDeepSeek) {
      throw new Error('未配置 DeepSeek API Key，请前往右上角「设置」填写后重试。')
    }
    return {
      provider: 'deepseek',
      model: useReasoner
        ? settings.deepseek.reasonerModel.trim() || 'deepseek-reasoner'
        : settings.deepseek.chatModel.trim() || 'deepseek-chat',
      baseUrl: settings.deepseek.baseUrl.trim() || 'https://api.deepseek.com',
      apiKey: settings.deepseek.apiKey.trim(),
      supportsVision: false
    }
  }

  const pickOpenAI = (fast: boolean): ResolvedLlmRoute => {
    if (!hasOpenAI) {
      throw new Error('未配置 OpenAI API Key，请前往右上角「设置」填写后重试。')
    }
    return {
      provider: 'openai',
      model: fast
        ? settings.openai.fastModel.trim() || settings.openai.chatModel.trim() || 'gpt-4o-mini'
        : settings.openai.chatModel.trim() || 'gpt-4o',
      baseUrl: settings.openai.baseUrl.trim() || 'https://api.openai.com/v1',
      apiKey: settings.openai.apiKey.trim(),
      supportsVision: true
    }
  }

  if (preference === 'deepseek-chat') return pickDeepSeek(false)
  if (preference === 'deepseek-reasoner') return pickDeepSeek(true)
  if (preference === 'openai-chat') return pickOpenAI(false)
  if (preference === 'openai-fast') return pickOpenAI(true)

  if (opts?.preferFast) {
    if (hasDeepSeek) return pickDeepSeek(false)
    if (hasOpenAI) return pickOpenAI(true)
  } else {
    if (hasDeepSeek) return pickDeepSeek(false)
    if (hasOpenAI) return pickOpenAI(false)
  }

  throw new Error('尚未配置 DeepSeek 或 OpenAI API Key，请点击右上角齿轮进入「设置」完成配置。')
}

export function stripThinkingAndFences(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json|css|javascript|js|markdown|md)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
}

export function extractJsonPayload<T>(raw: string): T {
  const cleaned = stripThinkingAndFences(raw)
  try {
    return JSON.parse(cleaned) as T
  } catch {
    // Try extracting the outermost JSON object or array
    const objStart = cleaned.indexOf('{')
    const arrStart = cleaned.indexOf('[')
    let start = -1
    let end = -1
    if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
      start = objStart
      end = cleaned.lastIndexOf('}')
    } else if (arrStart !== -1) {
      start = arrStart
      end = cleaned.lastIndexOf(']')
    }
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T
    }
    throw new Error('模型未返回有效 JSON 格式，请重试。')
  }
}

export async function completeLlmText(
  settings: LucentSettings,
  messages: LlmChatMessage[],
  opts?: {
    preference?: TriBrainModelId
    preferFast?: boolean
    temperature?: number
    maxTokens?: number
    signal?: AbortSignal
    timeoutMs?: number
  }
): Promise<{ content: string; model: string; provider: 'deepseek' | 'openai' }> {
  const route = resolveLlmRoute(settings, {
    preference: opts?.preference,
    preferFast: opts?.preferFast
  })
  const endpoint = buildCompletionsEndpoint(route.baseUrl)
  const payload: Record<string, unknown> = {
    model: route.model,
    messages,
    stream: false
  }
  const isReasoner = route.model.includes('reasoner') || /^o[134]/.test(route.model)
  if (!isReasoner && typeof opts?.temperature === 'number') {
    payload.temperature = opts.temperature
  } else if (!isReasoner) {
    payload.temperature = 0.3
  }
  if (typeof opts?.maxTokens === 'number') {
    payload.max_tokens = opts.maxTokens
  }

  const res = await lucentFetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${route.apiKey}`
    },
    body: JSON.stringify(payload),
    signal: opts?.signal,
    timeoutMs: opts?.timeoutMs ?? 60_000
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`模型接口 HTTP ${res.status}: ${errText.slice(0, 240) || res.statusText}`)
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = (json.choices?.[0]?.message?.content ?? '').trim()
  if (!content) {
    throw new Error('模型返回内容为空，请检查模型配置后重试。')
  }
  return { content, model: route.model, provider: route.provider }
}

export async function completeLlmJson<T>(
  settings: LucentSettings,
  systemPrompt: string,
  userPrompt: string,
  opts?: {
    preference?: TriBrainModelId
    preferFast?: boolean
    temperature?: number
    maxTokens?: number
    signal?: AbortSignal
    timeoutMs?: number
  }
): Promise<T> {
  const { content } = await completeLlmText(
    settings,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    {
      ...opts,
      temperature: opts?.temperature ?? 0.2
    }
  )
  return extractJsonPayload<T>(content)
}

export async function streamLlmText(
  settings: LucentSettings,
  messages: LlmChatMessage[],
  onDelta: (chunk: string) => void,
  opts?: {
    preference?: TriBrainModelId
    preferFast?: boolean
    temperature?: number
    signal?: AbortSignal
    timeoutMs?: number
  }
): Promise<{ content: string; model: string; provider: 'deepseek' | 'openai' }> {
  const route = resolveLlmRoute(settings, {
    preference: opts?.preference,
    preferFast: opts?.preferFast
  })
  const endpoint = buildCompletionsEndpoint(route.baseUrl)
  const payload: Record<string, unknown> = {
    model: route.model,
    messages,
    stream: true
  }
  const isReasoner = route.model.includes('reasoner') || /^o[134]/.test(route.model)
  if (!isReasoner) {
    payload.temperature = opts?.temperature ?? 0.35
  }

  const res = await lucentFetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${route.apiKey}`
    },
    body: JSON.stringify(payload),
    signal: opts?.signal,
    timeoutMs: opts?.timeoutMs ?? 90_000
  })

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '')
    throw new Error(`模型接口 HTTP ${res.status}: ${errText.slice(0, 240) || res.statusText}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let full = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const dataStr = line.slice(5).trim()
      if (!dataStr || dataStr === '[DONE]') continue
      try {
        const parsed = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>
        }
        const piece = parsed.choices?.[0]?.delta?.content
        if (piece) {
          full += piece
          onDelta(piece)
        }
      } catch {
        // Ignore partial chunk
      }
    }
  }

  return { content: full, model: route.model, provider: route.provider }
}
