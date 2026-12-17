import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Cable,
  Check,
  CheckCircle2,
  ChevronRight,
  FolderOpen,
  HardDrive,
  Layers,
  Loader2,
  Minus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle
} from 'lucide-react'
import { LucentMark } from '@renderer/components/LucentMark'
import { WebGLFluidBackdrop } from '@renderer/components/WebGLFluidBackdrop'
import { applyThemeVars, CLASSIC_THEMES } from '@renderer/styles/themes'
import type { ThemeId } from '@shared/types'
import type {
  InstallerInitPayload,
  InstallerProgressPayload
} from '../preload/installer-preload'
import './styles/globals.css'

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const

const SPOTLIGHTS = [
  {
    icon: Layers,
    title: 'Liquid Glass 2.0 自由拼装',
    desc: '单行 / 双行 / 垂直玻璃栏所见即所得热切换，60fps 丝滑手风琴与弹簧动效。'
  },
  {
    icon: Cable,
    title: '后台 AI 空间 & 本地 MCP',
    desc: '独立 AI Task Space 共享真实登录态、不抢焦点，一键接入 Claude Code / Cursor / Codex。'
  },
  {
    icon: ShieldCheck,
    title: '0MB 休眠 & DPAPI 加密密码库',
    desc: '多标签智能休眠释放内存，系统硬件级账号加密与页面内无缝智能填充。'
  }
]

const INSTALL_STAGES: Array<{ id: InstallerProgressPayload['phase']; label: string }> = [
  { id: 'prepare', label: '校验空间与运行环境' },
  { id: 'copy', label: '部署核心引擎与光学界面' },
  { id: 'shortcuts', label: '创建桌面与开始菜单图标' },
  { id: 'registry', label: '注册 Windows 应用与卸载入口' },
  { id: 'skill', label: '配置本地 MCP 与 Agent Skill' }
]

const PHASE_ORDER: Record<string, number> = {
  prepare: 0,
  copy: 1,
  shortcuts: 2,
  registry: 3,
  skill: 4,
  cleanup: 4,
  done: 5
}

type ViewStep =
  | 'welcome'
  | 'installing'
  | 'complete'
  | 'uninstall-confirm'
  | 'uninstalling'
  | 'uninstall-done'
  | 'error'

function InstallerToggle({
  checked,
  onChange
}: {
  checked: boolean
  onChange: (next: boolean) => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 cursor-pointer shrink-0 ${
        checked
          ? 'bg-[var(--tint)] shadow-[0_0_12px_var(--tint-soft)]'
          : 'bg-[var(--bg-hover)] border border-[var(--border-hairline)]'
      }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        className={`block w-4 h-4 rounded-full shadow-sm ${
          checked ? 'bg-white ml-auto' : 'bg-[var(--bg-active)]'
        }`}
      />
    </button>
  )
}

function InstallerApp(): React.JSX.Element {
  const [theme, setTheme] = useState<ThemeId>('graphite')
  const [info, setInfo] = useState<InstallerInitPayload | null>(null)
  const [step, setStep] = useState<ViewStep>('welcome')
  const [spotlightIdx, setSpotlightIdx] = useState(0)

  // Install config
  const [installDir, setInstallDir] = useState('')
  const [freeDiskGB, setFreeDiskGB] = useState<number | null>(null)
  const [optionsExpanded, setOptionsExpanded] = useState(false)
  const [createDesktopShortcut, setCreateDesktopShortcut] = useState(true)
  const [createStartMenuShortcut, setCreateStartMenuShortcut] = useState(true)
  const [installAgentSkill, setInstallAgentSkill] = useState(true)
  const [autoStart, setAutoStart] = useState(false)

  // Complete options
  const [launchAfter, setLaunchAfter] = useState(true)
  const [openDefaultApps, setOpenDefaultApps] = useState(false)
  const [installedExePath, setInstalledExePath] = useState('')
  const [installedSkillPath, setInstalledSkillPath] = useState<string | undefined>()

  // Uninstall config
  const [removeUserData, setRemoveUserData] = useState(false)

  // Progress & error
  const [progress, setProgress] = useState<InstallerProgressPayload>({
    phase: 'prepare',
    percent: 0,
    message: '正在准备安装环境...'
  })
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    applyThemeVars(theme)
    document.documentElement.dataset.surfaceStyle = 'liquid-glass'
    document.documentElement.dataset.cornerStyle = 'pill'
    document.documentElement.style.setProperty('--lucent-glass-alpha', '0.72')
  }, [theme])

  useEffect(() => {
    void window.lucentInstaller.getInfo().then((data) => {
      setInfo(data)
      setInstallDir(data.defaultInstallDir)
      setFreeDiskGB(data.freeDiskGB)
      if (data.mode === 'uninstall') {
        setStep('uninstall-confirm')
      } else if (data.autoUpdate) {
        // Seamless one-click auto-update mode: immediately run in-place upgrade & auto-relaunch!
        setStep('installing')
        setProgress({
          phase: 'prepare',
          percent: 5,
          message: `正在无缝升级至 Lucent v${data.version}...`,
          detail: data.defaultInstallDir
        })
        void window.lucentInstaller
          .startInstall({
            installDir: data.defaultInstallDir,
            createDesktopShortcut: true,
            createStartMenuShortcut: true,
            autoStart: false,
            installAgentSkill: true
          })
          .then(async (res) => {
            if (res.ok) {
              setInstalledExePath(res.exePath)
              setInstalledSkillPath(res.skillInstalledPath)
              setStep('complete')
              setTimeout(() => {
                void window.lucentInstaller.finishAndExit({
                  launchApp: true,
                  exePath: res.exePath
                })
              }, 900)
            } else {
              setErrorMessage(res.error || '自动更新失败，请重试。')
              setStep('error')
            }
          })
      }
    })
    const unsub = window.lucentInstaller.onProgress((ev) => {
      setProgress(ev)
    })
    return () => unsub()
  }, [])

  // Auto-rotate feature spotlight cards
  useEffect(() => {
    const timer = setInterval(() => {
      setSpotlightIdx((i) => (i + 1) % SPOTLIGHTS.length)
    }, 4500)
    return () => clearInterval(timer)
  }, [])

  // Demo capture hook for automated visual verification
  useEffect(() => {
    window.__setInstallerDemoState = (targetState: string) => {
      if (targetState === 'options') {
        setStep('welcome')
        setOptionsExpanded(true)
      } else if (targetState === 'installing') {
        setStep('installing')
        setProgress({
          phase: 'copy',
          percent: 68,
          message: '正在部署 Chromium / Electron 35 核心引擎...',
          detail: 'resources/app/out/renderer/assets/chrome.js'
        })
      } else if (targetState === 'complete') {
        setStep('complete')
        setInstalledExePath(installDir ? `${installDir}\\Lucent.exe` : 'C:\\Users\\admin\\AppData\\Local\\Programs\\Lucent Browser\\Lucent.exe')
      } else if (targetState === 'uninstall') {
        setStep('uninstall-confirm')
      } else if (targetState === 'alabaster') {
        setTheme('alabaster')
      }
    }
    return () => {
      delete window.__setInstallerDemoState
    }
  }, [installDir])

  const isMac = window.lucentInstaller.platform === 'darwin'
  const isBusy = step === 'installing' || step === 'uninstalling'
  const isUpgrade = Boolean(info?.existingInstallDir)

  const handleBrowse = async (): Promise<void> => {
    const res = await window.lucentInstaller.browseDir(installDir)
    if (res) {
      setInstallDir(res.path)
      setFreeDiskGB(res.freeDiskGB)
    }
  }

  const handleStartInstall = async (): Promise<void> => {
    setStep('installing')
    setProgress({ phase: 'prepare', percent: 3, message: '正在初始化安装任务...', detail: installDir })
    const res = await window.lucentInstaller.startInstall({
      installDir,
      createDesktopShortcut,
      createStartMenuShortcut,
      autoStart,
      installAgentSkill
    })
    if (res.ok) {
      setInstalledExePath(res.exePath)
      setInstalledSkillPath(res.skillInstalledPath)
      setStep('complete')
    } else {
      setErrorMessage(res.error || '安装失败，请检查目标目录写入权限后重试。')
      setStep('error')
    }
  }

  const handleStartUninstall = async (): Promise<void> => {
    setStep('uninstalling')
    setProgress({ phase: 'prepare', percent: 8, message: '正在准备卸载 Lucent Browser...' })
    const res = await window.lucentInstaller.startUninstall({
      installDir: info?.existingInstallDir || installDir,
      removeUserData
    })
    if (res.ok) {
      setStep('uninstall-done')
    } else {
      setErrorMessage(res.error || '卸载过程中遇到错误，请关闭浏览器后重试。')
      setStep('error')
    }
  }

  const handleFinish = async (): Promise<void> => {
    await window.lucentInstaller.finishAndExit({
      launchApp: step === 'complete' ? launchAfter : false,
      exePath: installedExePath,
      openDefaultApps: step === 'complete' ? openDefaultApps : false
    })
  }

  const activeSpotlight = SPOTLIGHTS[spotlightIdx]
  const SpotlightIcon = activeSpotlight.icon
  const activePhaseRank = PHASE_ORDER[progress.phase] ?? 0

  return (
    <div className="w-screen h-screen p-[14px] flex items-center justify-center bg-transparent">
      {/* Main Sculpted Floating Liquid Glass Chassis */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
        style={{
          boxShadow:
            '0 24px 64px rgba(0, 0, 0, 0.45), 0 4px 16px rgba(0, 0, 0, 0.25), inset 0 1.5px 0 rgba(255, 255, 255, 0.34), inset 0 -1px 0 rgba(0, 0, 0, 0.28)'
        }}
        className="relative w-full h-full rounded-[24px] overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-canvas)] flex flex-col"
      >
        {/* Dynamic Lucent WebGL Silk Light-Field Backdrop */}
        <WebGLFluidBackdrop theme={theme} quality="smooth" occludedByWebpage={false} />

        {/* Subtle Atmospheric Vignette for Crisp Contrast */}
        <div
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            background:
              theme === 'graphite'
                ? 'radial-gradient(circle at 20% 20%, rgba(124,140,255,0.16), transparent 55%), linear-gradient(135deg, rgba(10,12,20,0.45), rgba(10,12,20,0.22))'
                : 'radial-gradient(circle at 18% 18%, rgba(255,255,255,0.28), transparent 55%), linear-gradient(135deg, rgba(15,23,42,0.12), rgba(15,23,42,0.04))'
          }}
        />

        {/* Custom Draggable Titlebar */}
        <header className="relative z-20 h-[48px] px-5 flex items-center justify-between shrink-0 app-drag">
          <div className="flex items-center gap-2">
            <LucentMark size={18} thinking={isBusy} />
            <span className="text-[12.5px] font-semibold tracking-tight text-white/95 hero-legibility">
              Lucent Browser
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/14 border border-white/20 text-[10px] font-mono text-white/90 backdrop-blur-md">
              {step.startsWith('uninstall')
                ? '卸载向导'
                : `Setup v${info?.version || '1.0.0'} · ${isMac ? 'macOS' : 'Win x64'}`}
            </span>
          </div>

          <div className="flex items-center gap-2 app-no-drag">
            {/* Live Theme Scene Switcher Pill */}
            <div className="h-7 px-2 rounded-full bg-black/22 border border-white/18 backdrop-blur-md flex items-center gap-1.5">
              {CLASSIC_THEMES.map((t) => {
                const active = t.id === theme
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={`预览「${t.name}」光影主题`}
                    onClick={() => setTheme(t.id)}
                    style={{
                      background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]}, ${t.swatch[2]})`
                    }}
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform duration-200 ${
                      active
                        ? 'scale-115 ring-2 ring-white shadow-sm'
                        : 'opacity-75 hover:opacity-100 hover:scale-105'
                    }`}
                  />
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => window.lucentInstaller.minimize()}
              title="最小化"
              className="w-7 h-7 rounded-full bg-black/20 hover:bg-white/22 border border-white/16 text-white/90 flex items-center justify-center cursor-pointer transition active:scale-90"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => window.lucentInstaller.close()}
              title={isBusy ? '请等待当前任务完成' : '关闭'}
              className="w-7 h-7 rounded-full bg-black/20 hover:bg-rose-500/85 border border-white/16 text-white/90 flex items-center justify-center cursor-pointer transition active:scale-90 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Main Two-Column Spatial Layout */}
        <main className="relative z-10 flex-1 flex gap-5 px-6 pb-6 pt-1.5 min-h-0">
          {/* Left Editorial Showcase Pillar */}
          <div className="w-[264px] shrink-0 flex flex-col justify-between py-1">
            <div className="space-y-4">
              {/* Floating 3D Porcelain Dichroic Wing Emblem */}
              <motion.div
                animate={{ y: [0, -5, 0] }}
                transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut' }}
                className="relative w-[96px] h-[96px] flex items-center justify-center"
              >
                <div
                  className="pointer-events-none absolute inset-1 rounded-[28px] opacity-55 blur-xl"
                  style={{
                    background:
                      'linear-gradient(135deg, var(--irid-1), var(--irid-2), var(--irid-3))'
                  }}
                />
                {info?.iconDataUrl ? (
                  <img
                    src={info.iconDataUrl}
                    alt="Lucent"
                    className="relative z-10 w-[94px] h-[94px] object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.42)]"
                    draggable={false}
                  />
                ) : (
                  <div className="relative z-10 w-[84px] h-[84px] rounded-[24px] lucent-iridescent-subtle flex items-center justify-center">
                    <LucentMark size={52} thinking={isBusy} />
                  </div>
                )}
              </motion.div>

              <div>
                <h1 className="text-[28px] font-semibold tracking-tight text-white leading-tight hero-legibility">
                  Lucent
                </h1>
                <p className="text-[12.5px] text-white/85 mt-1 leading-relaxed hero-legibility">
                  本地优先 · AI 原生液态玻璃浏览器
                </p>
              </div>
            </div>

            {/* Interactive Feature Spotlight Glass Carousel */}
            <div className="rounded-[18px] bg-black/26 border border-white/18 backdrop-blur-xl p-4 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
              <div className="min-h-[82px]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={spotlightIdx}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-white font-semibold text-[12.5px]">
                      <span className="w-6 h-6 rounded-lg bg-white/14 border border-white/20 flex items-center justify-center shrink-0">
                        <SpotlightIcon className="w-3.5 h-3.5 text-sky-300" />
                      </span>
                      <span className="truncate">{activeSpotlight.title}</span>
                    </div>
                    <p className="text-[11.5px] text-white/78 leading-relaxed">
                      {activeSpotlight.desc}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="flex items-center gap-1.5">
                {SPOTLIGHTS.map((item, idx) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => setSpotlightIdx(idx)}
                    aria-label={item.title}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      idx === spotlightIdx ? 'w-6 bg-white' : 'w-1.5 bg-white/35 hover:bg-white/60'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Right Frosted Optical Glass Vessel Card */}
          <section className="flex-1 min-w-0 rounded-[20px] lucent-glass-vessel p-6 flex flex-col overflow-hidden">
            <AnimatePresence mode="wait">
              {/* ==================== STEP 1: WELCOME / CONFIG ==================== */}
              {step === 'welcome' && (
                <motion.div
                  key="welcome"
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className="flex-1 flex flex-col justify-between min-h-0"
                >
                  <div className="space-y-3.5 overflow-y-auto no-scrollbar min-h-0">
                    <div>
                      {isUpgrade ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 dark:text-emerald-300 text-[11px] font-semibold mb-2">
                          <Sparkles className="w-3 h-3" />
                          <span>检测到已安装版本 · 将保留书签与密码无损升级</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--tint-soft)] border border-[var(--tint-border)] text-[var(--tint)] text-[11px] font-semibold mb-2">
                          <Sparkles className="w-3 h-3" />
                          <span>全新纯净安装 · 无需管理员权限</span>
                        </div>
                      )}
                      <h2 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                        {isUpgrade ? '升级 Lucent Browser' : '准备安装 Lucent Browser'}
                      </h2>
                      <p className="text-[12px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                        {isUpgrade
                          ? '将平滑更新核心引擎、光学玻璃界面与本地 MCP 套件，你的书签、加密密码库与空间数据将完整保留。'
                          : '包含完整 Chromium 35 内核、Liquid Glass 2.0 界面、本地加密密码库与 MCP / CLI AI 操控套件。'}
                      </p>
                    </div>

                    {/* Install Path Recessed Well */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="font-medium text-[var(--text-secondary)]">安装位置</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] font-mono">
                          <HardDrive className="w-3 h-3" />
                          需约 {info?.estimatedSizeMB || 280} MB
                          {freeDiskGB !== null ? ` · 可用 ${freeDiskGB} GB` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 h-9 px-3 rounded-xl lucent-glass-recessed flex items-center text-[12px] font-mono text-[var(--text-primary)]">
                          <span className="truncate" title={installDir}>
                            {installDir || '正在读取默认路径...'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleBrowse()}
                          className="h-9 px-3 rounded-xl bg-[var(--bg-active)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition active:scale-95 shrink-0"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-[var(--tint)]" />
                          <span>更改</span>
                        </button>
                      </div>
                    </div>

                    {/* Silky CSS Grid-Row Accordion for Custom Options */}
                    <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3">
                      <button
                        type="button"
                        onClick={() => setOptionsExpanded((v) => !v)}
                        className="w-full flex items-center justify-between text-[12.5px] font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            style={{
                              transform: optionsExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                              transition: 'transform 240ms cubic-bezier(0.34, 1.4, 0.64, 1)'
                            }}
                            className="inline-flex"
                          >
                            <ChevronRight className="w-3.5 h-3.5 opacity-75" />
                          </span>
                          <span>自定义安装选项</span>
                        </span>
                        <span className="text-[11px] font-normal text-[var(--text-muted)]">
                          {isMac
                            ? [installAgentSkill && 'AI Skill', autoStart && '登录自启']
                                .filter(Boolean)
                                .join(' · ') || '精简安装'
                            : [
                                createDesktopShortcut && '桌面图标',
                                createStartMenuShortcut && '开始菜单',
                                installAgentSkill && 'AI Skill',
                                autoStart && '开机自启'
                              ]
                                .filter(Boolean)
                                .join(' · ') || '精简安装'}
                        </span>
                      </button>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateRows: optionsExpanded ? '1fr' : '0fr',
                          opacity: optionsExpanded ? 1 : 0,
                          transition:
                            'grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease'
                        }}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <div className="pt-2.5 space-y-2 text-[12px]">
                            {!isMac && (
                              <>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[var(--text-primary)]">创建桌面快捷方式</span>
                                  <InstallerToggle
                                    checked={createDesktopShortcut}
                                    onChange={setCreateDesktopShortcut}
                                  />
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[var(--text-primary)]">添加到 Windows 开始菜单</span>
                                  <InstallerToggle
                                    checked={createStartMenuShortcut}
                                    onChange={setCreateStartMenuShortcut}
                                  />
                                </div>
                              </>
                            )}
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <div className="text-[var(--text-primary)]">
                                  自动安装 AI Agent Skill（lucent-browser）
                                </div>
                                <div className="text-[10.5px] text-[var(--text-muted)]">
                                  安装后 Claude Code / Codex / Antigravity 可直接驱动浏览器
                                </div>
                              </div>
                              <InstallerToggle
                                checked={installAgentSkill}
                                onChange={setInstallAgentSkill}
                              />
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[var(--text-primary)]">
                                {isMac ? '登录 macOS 时自动启动 Lucent' : '开机自动启动 Lucent'}
                              </span>
                              <InstallerToggle checked={autoStart} onChange={setAutoStart} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Footer */}
                  <div className="pt-4 border-t border-[var(--glass-divider)] flex items-center justify-between gap-3">
                    {isUpgrade ? (
                      <button
                        type="button"
                        onClick={() => setStep('uninstall-confirm')}
                        className="text-[12px] text-[var(--text-muted)] hover:text-rose-400 flex items-center gap-1 cursor-pointer transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>卸载现有版本</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        安装即表示同意本地离线运行许可
                      </span>
                    )}

                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => void handleStartInstall()}
                      className="group h-10 px-6 rounded-full lucent-cta text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <span>{isUpgrade ? '立即无损升级' : '立即安装 Lucent'}</span>
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* ==================== STEP 2: INSTALLING ==================== */}
              {step === 'installing' && (
                <motion.div
                  key="installing"
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className="flex-1 flex flex-col justify-between min-h-0"
                >
                  <div className="space-y-5">
                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-[var(--tint)] uppercase tracking-wider">
                          Installing Lucent Browser
                        </div>
                        <h2 className="text-[18px] font-semibold text-[var(--text-primary)] mt-1 truncate">
                          {progress.message}
                        </h2>
                      </div>
                      <div className="text-[32px] font-semibold tabular-nums leading-none text-[var(--text-primary)] shrink-0">
                        {progress.percent}
                        <span className="text-[15px] text-[var(--text-muted)] ml-0.5">%</span>
                      </div>
                    </div>

                    {/* Iridescent Liquid Progress Track */}
                    <div className="space-y-2">
                      <div className="relative h-3 rounded-full lucent-glass-recessed overflow-hidden p-[2px]">
                        <motion.div
                          initial={{ width: '4%' }}
                          animate={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                          transition={{ type: 'spring', stiffness: 180, damping: 28 }}
                          style={{
                            background:
                              'linear-gradient(90deg, var(--irid-1), var(--irid-2), var(--irid-3), var(--irid-4))',
                            boxShadow: '0 0 14px rgba(96, 165, 250, 0.55), inset 0 1px 0 rgba(255,255,255,0.6)'
                          }}
                          className="relative h-full rounded-full overflow-hidden"
                        >
                          <div className="absolute inset-0 w-1/2 animate-progress opacity-75" />
                        </motion.div>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-muted)] truncate h-4">
                        {progress.detail || installDir}
                      </div>
                    </div>

                    {/* 5-Stage Live Stepper */}
                    <div className="space-y-2 pt-1">
                      {INSTALL_STAGES.filter((s) => installAgentSkill || s.id !== 'skill').map((st) => {
                        const rank = PHASE_ORDER[st.id]
                        const done = activePhaseRank > rank
                        const active = activePhaseRank === rank
                        return (
                          <div
                            key={st.id}
                            className={`px-3 py-2 rounded-xl border flex items-center justify-between text-[12px] transition-all duration-200 ${
                              active
                                ? 'bg-[var(--bg-active)] border-[var(--border-strong)] text-[var(--text-primary)] font-semibold'
                                : done
                                  ? 'bg-[var(--bg-subtle)] border-transparent text-[var(--text-primary)]/85'
                                  : 'bg-transparent border-transparent text-[var(--text-muted)]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              {done ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              ) : active ? (
                                <Loader2 className="w-4 h-4 text-[var(--tint)] animate-spin shrink-0" />
                              ) : (
                                <span className="w-4 h-4 rounded-full border border-[var(--border-hairline)] shrink-0" />
                              )}
                              <span>{st.label}</span>
                            </div>
                            <span className="text-[10.5px] font-mono opacity-75">
                              {done ? '完成' : active ? '进行中' : '等待'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="text-[11px] text-[var(--text-muted)] text-center">
                    正在高速写入本机固态存储，通常仅需数秒...
                  </div>
                </motion.div>
              )}

              {/* ==================== STEP 3: COMPLETE ==================== */}
              {step === 'complete' && (
                <motion.div
                  key="complete"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                  className="flex-1 flex flex-col justify-between min-h-0"
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-3.5">
                      <motion.div
                        initial={{ scale: 0.4, rotate: -15 }}
                        animate={{ scale: 1, rotate: 0 }}
                        transition={{ type: 'spring', stiffness: 360, damping: 20 }}
                        className="w-12 h-12 rounded-2xl bg-emerald-500/18 border border-emerald-400/40 flex items-center justify-center shadow-[0_0_24px_rgba(52,211,153,0.3)] shrink-0"
                      >
                        <Check className="w-6 h-6 text-emerald-400 stroke-[2.6]" />
                      </motion.div>
                      <div>
                        <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                          安装完成，欢迎来到 Lucent
                        </h2>
                        <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                          已部署到目标目录并完成 Windows 系统集成，随时可以启程。
                        </p>
                      </div>
                    </div>

                    {/* Installation Summary Glass Well */}
                    <div className="rounded-2xl lucent-glass-recessed p-3.5 space-y-2 text-[11.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-muted)] shrink-0">安装目录</span>
                        <span className="font-mono text-[var(--text-primary)] truncate" title={installDir}>
                          {installDir}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-muted)] shrink-0">系统集成</span>
                        <span className="text-[var(--text-primary)]">
                          应用列表卸载入口
                          {createDesktopShortcut ? ' · 桌面图标' : ''}
                          {createStartMenuShortcut ? ' · 开始菜单' : ''}
                        </span>
                      </div>
                      {installedSkillPath && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)] shrink-0">AI Agent Skill</span>
                          <span className="text-emerald-400 font-medium">已自动安装 lucent-browser</span>
                        </div>
                      )}
                    </div>

                    {/* Launch Toggles */}
                    <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5 space-y-3 text-[12.5px]">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[var(--text-primary)]">
                          关闭安装向导并立即启动 Lucent Browser
                        </span>
                        <InstallerToggle checked={launchAfter} onChange={setLaunchAfter} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">
                          {isMac
                            ? '打开 macOS「系统设置」将其设为默认浏览器'
                            : '打开 Windows「默认应用」将其设为默认浏览器'}
                        </span>
                        <InstallerToggle checked={openDefaultApps} onChange={setOpenDefaultApps} />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[var(--glass-divider)] flex justify-end">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => void handleFinish()}
                      className="h-10 px-7 rounded-full lucent-cta text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <span>{launchAfter ? '完成并启动 Lucent' : '完成'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* ==================== UNINSTALL CONFIRM ==================== */}
              {step === 'uninstall-confirm' && (
                <motion.div
                  key="uninstall-confirm"
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className="flex-1 flex flex-col justify-between min-h-0"
                >
                  <div className="space-y-4">
                    <div>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-semibold mb-2">
                        <Trash2 className="w-3 h-3" />
                        <span>卸载向导</span>
                      </div>
                      <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                        卸载 Lucent Browser
                      </h2>
                      <p className="text-[12px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                        将移除程序主体、桌面与开始菜单图标以及 Windows 系统注册表项。默认保留你的个人书签与加密密码库数据以便日后重装恢复。
                      </p>
                    </div>

                    <div className="rounded-2xl lucent-glass-recessed p-3.5 space-y-1.5 text-[11.5px]">
                      <div className="text-[var(--text-muted)]">程序安装位置</div>
                      <div className="font-mono text-[var(--text-primary)] truncate">
                        {info?.existingInstallDir || installDir}
                      </div>
                    </div>

                    <div
                      className={`rounded-2xl border p-3.5 transition-colors ${
                        removeUserData
                          ? 'bg-rose-500/10 border-rose-500/35'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                            同时彻底删除本地书签、浏览历史、密码库与配置
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono truncate max-w-[360px]">
                            {info?.userDataDir}
                          </div>
                        </div>
                        <InstallerToggle checked={removeUserData} onChange={setRemoveUserData} />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[var(--glass-divider)] flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => window.lucentInstaller.close()}
                      className="h-9 px-4 rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] cursor-pointer transition hover:border-[var(--border-strong)]"
                    >
                      取消
                    </button>
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => void handleStartUninstall()}
                      className="h-9 px-5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer shadow-[0_6px_18px_rgba(244,63,94,0.35)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>确认卸载</span>
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* ==================== UNINSTALLING ==================== */}
              {step === 'uninstalling' && (
                <motion.div
                  key="uninstalling"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex-1 flex flex-col justify-center space-y-5"
                >
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-[11.5px] font-semibold text-rose-400">正在卸载</div>
                      <h2 className="text-[18px] font-semibold text-[var(--text-primary)] mt-1">
                        {progress.message}
                      </h2>
                    </div>
                    <div className="text-[28px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {progress.percent}%
                    </div>
                  </div>
                  <div className="h-3 rounded-full lucent-glass-recessed overflow-hidden p-[2px]">
                    <motion.div
                      animate={{ width: `${Math.max(8, progress.percent)}%` }}
                      transition={{ type: 'spring', stiffness: 180, damping: 28 }}
                      className="h-full rounded-full bg-gradient-to-r from-rose-400 to-amber-400"
                    />
                  </div>
                  <div className="text-[11.5px] font-mono text-[var(--text-muted)]">
                    {progress.detail}
                  </div>
                </motion.div>
              )}

              {/* ==================== UNINSTALL DONE ==================== */}
              {step === 'uninstall-done' && (
                <motion.div
                  key="uninstall-done"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex-1 flex flex-col justify-between"
                >
                  <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
                      <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                    </div>
                    <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                      Lucent Browser 已卸载完成
                    </h2>
                    <p className="text-[12.5px] text-[var(--text-secondary)] max-w-[360px]">
                      {removeUserData
                        ? '程序主体与本机所有用户数据已彻底清除。感谢你的体验，期待再次相见。'
                        : '程序主体与快捷方式已移除，你的书签与密码库数据已安全保留。'}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-[var(--glass-divider)] flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleFinish()}
                      className="h-9 px-6 rounded-full lucent-cta text-[13px] font-semibold cursor-pointer"
                    >
                      关闭
                    </button>
                  </div>
                </motion.div>
              )}

              {/* ==================== ERROR ==================== */}
              {step === 'error' && (
                <motion.div
                  key="error"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex-1 flex flex-col justify-between"
                >
                  <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center">
                      <XCircle className="w-7 h-7 text-rose-400" />
                    </div>
                    <h2 className="text-[18px] font-semibold text-[var(--text-primary)]">
                      操作未能完成
                    </h2>
                    <p className="text-[12px] text-[var(--text-secondary)] max-w-[380px] break-words">
                      {errorMessage}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-[var(--glass-divider)] flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(info?.mode === 'uninstall' ? 'uninstall-confirm' : 'welcome')}
                      className="h-9 px-4 rounded-full bg-[var(--bg-active)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] cursor-pointer"
                    >
                      返回重试
                    </button>
                    <button
                      type="button"
                      onClick={() => window.lucentInstaller.close()}
                      className="h-9 px-5 rounded-full lucent-cta text-[12.5px] font-semibold cursor-pointer"
                    >
                      关闭
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </main>
      </motion.div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <InstallerApp />
  </React.StrictMode>
)
