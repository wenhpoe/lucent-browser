import type {
  AutofillProfileItem,
  InlineWriterRequest,
  SmartFormFillResult
} from '@shared/types'
import type { BrowserManager } from '@main/window/browser-manager'
import {
  completeLlmJson,
  completeLlmText,
  hasConfiguredLlm,
  lucentFetch
} from '@main/ai/llm-client'

interface ScannedFormField {
  idx: number
  tag: string
  type: string
  name: string
  id: string
  placeholder: string
  label: string
  currentValue: string
  options?: string[]
}

const SCAN_FORM_FIELDS_SCRIPT = `(() => {
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const fields = [];
  const controls = Array.from(document.querySelectorAll('input, textarea, select'));
  let idx = 1;
  for (const el of controls) {
    if (fields.length >= 45) break;
    if (el.closest('#__lucent_agent_hud__,#__lucent_ghost_writer__')) continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || (tag === 'textarea' ? 'textarea' : tag)).toLowerCase();
    if (['password', 'hidden', 'submit', 'button', 'reset', 'file', 'image', 'checkbox', 'radio'].includes(type)) continue;
    if (el.disabled || el.readOnly) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 14) continue;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') continue;

    let label = '';
    if (el.id) {
      const lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (lbl) label = clean(lbl.innerText);
    }
    if (!label) {
      const wrapLabel = el.closest('label');
      if (wrapLabel) label = clean(wrapLabel.innerText);
    }
    if (!label) {
      label = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    }
    if (!label && el.previousElementSibling) {
      const prevTxt = clean(el.previousElementSibling.innerText || '');
      if (prevTxt.length <= 36) label = prevTxt;
    }
    if (!label && el.parentElement) {
      const parentText = clean(el.parentElement.innerText || '');
      if (parentText.length <= 42) label = parentText;
    }

    el.setAttribute('data-lucent-sff-idx', String(idx));
    const options = tag === 'select'
      ? Array.from(el.options).slice(0, 20).map((o) => clean(o.text || o.value))
      : undefined;

    fields.push({
      idx,
      tag,
      type,
      name: (el.getAttribute('name') || '').slice(0, 60),
      id: (el.id || '').slice(0, 60),
      placeholder: (el.getAttribute('placeholder') || '').slice(0, 80),
      label: label.slice(0, 80),
      currentValue: String(el.value || '').slice(0, 80),
      options
    });
    idx++;
  }
  return fields;
})()`

function deterministicFormMatch(
  fields: ScannedFormField[],
  profile: AutofillProfileItem | undefined
): Array<{ idx: number; value: string; label: string }> {
  if (!profile) return []
  const matches: Array<{ idx: number; value: string; label: string }> = []
  for (const f of fields) {
    if (f.currentValue.trim()) continue
    const sig = `${f.label} ${f.placeholder} ${f.name} ${f.id} ${f.type}`.toLowerCase()
    let val = ''
    if (/(email|e-mail|邮箱|邮件)/.test(sig) && profile.email) val = profile.email
    else if (/(phone|mobile|tel|手机|电话|联系方式)/.test(sig) && profile.phone) val = profile.phone
    else if (/(company|org|organization|公司|单位|企业|机构)/.test(sig) && profile.company) val = profile.company
    else if (/(tax|ein|vat|税号|信用代码)/.test(sig) && profile.taxId) val = profile.taxId
    else if (/(postal|zip|邮编|邮政编码)/.test(sig) && profile.postalCode) val = profile.postalCode
    else if (/(city|城市|市)/.test(sig) && profile.city) val = profile.city
    else if (/(address|street|地址|住址|收货)/.test(sig) && profile.address) val = profile.address
    else if (/(name|姓名|联系人|收件人|称呼)/.test(sig) && !/(user|login|账号|用户名)/.test(sig) && profile.fullName) {
      val = profile.fullName
    }
    if (val) {
      matches.push({ idx: f.idx, value: val, label: f.label || f.placeholder || f.name || `字段${f.idx}` })
    }
  }
  return matches
}

export class InlineWriterEngine {
  constructor(private browser: BrowserManager) {}

  async generate(req: InlineWriterRequest): Promise<{ text: string; error?: string }> {
    const settings = this.browser.settings.get()
    const sourceText = (req.selectedText || req.surroundingText || '').trim()

    // Allow instant free translation even when no API key is configured
    if (req.action === 'translate' && !hasConfiguredLlm(settings) && sourceText) {
      const cjk = (sourceText.match(/[\u4e00-\u9fff]/g) ?? []).length
      const target = cjk > sourceText.length * 0.25 ? 'en' : 'zh-CN'
      try {
        const res = await lucentFetch(
          `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${target}&dt=t&q=${encodeURIComponent(
            sourceText.slice(0, 2000)
          )}`,
          { timeoutMs: 9000 }
        )
        if (res.ok) {
          const data = (await res.json()) as unknown[]
          if (Array.isArray(data) && Array.isArray(data[0])) {
            const joined = (data[0] as unknown[])
              .map((s) => (Array.isArray(s) && typeof s[0] === 'string' ? s[0] : ''))
              .join('')
              .trim()
            if (joined) return { text: joined }
          }
        }
      } catch {
        // Fall through
      }
    }

    const actionGuides: Record<InlineWriterRequest['action'], string> = {
      polish: '润色文字，使表达更流畅、地道、清晰，保持原意不变。',
      expand: '围绕原意自然扩写，补充清晰的论点或礼貌细节，长度适中。',
      shorten: '提炼精简内容，去除冗余词汇，保留核心信息。',
      professional: '改写为专业、得体、商务化的职场书面表达。',
      casual: '改写为自然、友好、轻松的日常交流语气。',
      translate: '如果原文以中文为主则翻译为自然地道的英文；否则翻译为流畅准确的简体中文。',
      custom: req.customPrompt?.trim() || '根据上下文生成最合适的回复或文本内容。'
    }

    try {
      const { content } = await completeLlmText(
        settings,
        [
          {
            role: 'system',
            content: `你是 Lucent 浏览器的输入框原地 AI 写作助手（Inline Ghost Writer）。
规则：
1. **只直接输出最终可填入输入框的纯文本结果**，不要加引号、不要加“好的，这是润色后的内容：”等任何解释前后缀。
2. 尊重当前网页与输入框的语境（邮件、评论、工单、Issue 或表单）。`
          },
          {
            role: 'user',
            content: `页面：${req.pageTitle} (${req.pageUrl})
输入框提示：${req.fieldLabel || '正文输入框'}
任务要求：${actionGuides[req.action]}
${req.customPrompt?.trim() && req.action !== 'custom' ? `补充说明：${req.customPrompt.trim()}` : ''}

当前输入框内容：
${sourceText || '（当前为空，请根据页面与任务要求直接起草）'}`
          }
        ],
        { preferFast: true, temperature: 0.45, timeoutMs: 35_000 }
      )
      return { text: content.trim() }
    } catch (err) {
      return {
        text: '',
        error: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async smartFillActiveForm(opts?: {
    tabId?: string
    profileId?: string
    customContext?: string
  }): Promise<SmartFormFillResult> {
    const tabId = opts?.tabId || this.browser.getStateSnapshot().activeTabId
    if (!tabId) throw new Error('当前没有可填表的网页标签。')
    const info = this.browser.getTabInfo(tabId)
    const wc = this.browser.getTabWebContents(tabId)
    if (!info || !wc || info.isInternal || wc.isDestroyed()) {
      throw new Error('请先打开包含表单的网页再使用 AI 智能填表。')
    }

    const fields = (await wc.executeJavaScript(SCAN_FORM_FIELDS_SCRIPT)) as ScannedFormField[]
    if (fields.length === 0) {
      return { filledCount: 0, fields: [], message: '当前页面未检测到可填写的常规表单输入框。' }
    }

    const profiles = this.browser.autofill.list()
    const selectedProfile =
      (opts?.profileId ? profiles.find((p) => p.id === opts.profileId) : profiles[0]) ?? profiles[0]
    const customContext = (opts?.customContext || '').trim()
    const settings = this.browser.settings.get()

    let assignments: Array<{ idx: number; value: string; label: string }> = []

    if (hasConfiguredLlm(settings) && (selectedProfile || customContext)) {
      try {
        const res = await completeLlmJson<{
          fills?: Array<{ idx?: number; value?: string }>
        }>(
          settings,
          `你是 Lucent 浏览器的智能表单填报助手。根据用户提供的本地个人/企业资料与补充说明，为页面表单中匹配的字段生成准确填入值。
严格输出 JSON：{"fills":[{"idx":1,"value":"填入值"}]}
安全与准确规则：
1. 只填写你有明确依据的字段；没有对应信息的字段宁可跳过，不要乱编手机号/身份证/银行卡。
2. 对于 select 下拉框，value 必须严格匹配 options 列表中的某一项文本。
3. 已有内容的字段除非用户补充说明明确要求覆盖，否则不要覆盖。`,
          `页面：${info.title} (${info.url})
用户档案资料：${selectedProfile ? JSON.stringify(selectedProfile) : '（未保存档案）'}
其他可用档案：${JSON.stringify(profiles.slice(0, 3))}
用户补充说明：${customContext || '无'}

页面检测到的表单字段：
${JSON.stringify(fields)}`,
          { preferFast: true, temperature: 0.1, timeoutMs: 30_000 }
        )
        const fieldMap = new Map(fields.map((f) => [f.idx, f]))
        for (const item of res.fills ?? []) {
          const idx = Number(item?.idx)
          const val = String(item?.value ?? '').trim()
          const f = fieldMap.get(idx)
          if (f && val) {
            assignments.push({
              idx,
              value: val,
              label: f.label || f.placeholder || f.name || `字段${idx}`
            })
          }
        }
      } catch {
        assignments = deterministicFormMatch(fields, selectedProfile)
      }
    } else {
      assignments = deterministicFormMatch(fields, selectedProfile)
    }

    if (assignments.length === 0) {
      return {
        filledCount: 0,
        fields: [],
        message:
          profiles.length === 0 && !customContext
            ? '请先在「设置 → 自动填充档案」保存个人/公司资料，或在输入框补充要填的信息。'
            : '未能将档案信息匹配到当前页面表单字段。'
      }
    }

    // Apply React/Vue-compatible values + subtle emerald confirmation glow on filled inputs
    const filledSummary = (await wc.executeJavaScript(`(() => {
      const items = ${JSON.stringify(assignments)};
      const ok = [];
      const setNative = (el, val) => {
        const proto = el.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : el.tagName === 'SELECT'
            ? HTMLSelectElement.prototype
            : HTMLInputElement.prototype;
        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
        if (desc && desc.set) desc.set.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      for (const it of items) {
        const el = document.querySelector('[data-lucent-sff-idx="' + it.idx + '"]');
        if (!el) continue;
        if (el.tagName === 'SELECT') {
          const opt = Array.from(el.options).find((o) =>
            o.text.trim() === it.value || o.value === it.value || o.text.includes(it.value)
          );
          if (opt) {
            setNative(el, opt.value);
          } else {
            continue;
          }
        } else {
          setNative(el, it.value);
        }
        const prevShadow = el.style.boxShadow;
        el.style.transition = 'box-shadow 0.25s ease';
        el.style.boxShadow = '0 0 0 2.5px rgba(52, 211, 153, 0.75)';
        setTimeout(() => { el.style.boxShadow = prevShadow; }, 1600);
        ok.push({ label: it.label, valuePreview: it.value.slice(0, 32) });
      }
      document.querySelectorAll('[data-lucent-sff-idx]').forEach((n) => n.removeAttribute('data-lucent-sff-idx'));
      return ok;
    })()`)) as Array<{ label: string; valuePreview: string }>

    const msg = `已智能填充 ${filledSummary.length} 个表单字段`
    this.browser.sendToast(msg, 'success')
    return {
      filledCount: filledSummary.length,
      fields: filledSummary,
      message: msg
    }
  }
}
