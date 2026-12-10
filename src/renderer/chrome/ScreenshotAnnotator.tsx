import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Grid2x2,
  Pencil,
  RotateCcw,
  Sparkles,
  Square,
  Type,
  X
} from 'lucide-react'

type AnnotTool = 'arrow' | 'rect' | 'pen' | 'mosaic' | 'text'

interface CapturedPayload {
  mode: 'viewport' | 'fullpage'
  width: number
  height: number
  slices: Array<{ dataUrl: string; yOffset: number; sliceHeight: number; viewportHeight: number }>
  pageTitle: string
  pageUrl: string
}

interface ScreenshotAnnotatorProps {
  capture: CapturedPayload
  onClose: () => void
  onToast: (msg: string, tone?: 'info' | 'success' | 'warn') => void
}

const COLORS = ['#ef4444', '#38bdf8', '#22c55e', '#f59e0b', '#a855f7', '#ffffff']

export function ScreenshotAnnotator({
  capture,
  onClose,
  onToast
}: ScreenshotAnnotatorProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const historyRef = useRef<ImageData[]>([])
  const drawingRef = useRef<{
    active: boolean
    startX: number
    startY: number
    snapshot: ImageData | null
  }>({ active: false, startX: 0, startY: 0, snapshot: null })

  const [tool, setTool] = useState<AnnotTool>('arrow')
  const [color, setColor] = useState('#ef4444')
  const [beautifyFrame, setBeautifyFrame] = useState(false)
  const [copied, setCopied] = useState(false)
  const [ready, setReady] = useState(false)

  // Stitch captured slices onto the main canvas
  useEffect(() => {
    let cancelled = false
    const stitch = async (): Promise<void> => {
      const canvas = canvasRef.current
      if (!canvas) return
      const w = Math.max(1, capture.width)
      const h = Math.max(1, capture.height)
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(0, 0, w, h)

      for (const slice of capture.slices) {
        if (cancelled) return
        const img = new Image()
        await new Promise<void>((resolve) => {
          img.onload = () => resolve()
          img.onerror = () => resolve()
          img.src = slice.dataUrl
        })
        if (cancelled) return
        ctx.drawImage(img, 0, slice.yOffset)
      }

      historyRef.current = [ctx.getImageData(0, 0, w, h)]
      setReady(true)
    }
    void stitch()
    return () => {
      cancelled = true
    }
  }, [capture])

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / Math.max(1, rect.width)
    const scaleY = canvas.height / Math.max(1, rect.height)
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    }
  }

  const drawArrow = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): void => {
    const headLen = Math.max(14, Math.min(28, Math.hypot(x2 - x1, y2 - y1) * 0.22))
    const angle = Math.atan2(y2 - y1, x2 - x1)
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x2, y2)
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6))
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6))
    ctx.closePath()
    ctx.fill()
  }

  const applyMosaicRect = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): void => {
    const x = Math.max(0, Math.floor(Math.min(x1, x2)))
    const y = Math.max(0, Math.floor(Math.min(y1, y2)))
    const w = Math.floor(Math.abs(x2 - x1))
    const h = Math.floor(Math.abs(y2 - y1))
    if (w < 4 || h < 4) return
    const block = 12
    const data = ctx.getImageData(x, y, w, h)
    for (let by = 0; by < h; by += block) {
      for (let bx = 0; bx < w; bx += block) {
        const idx = (by * w + bx) * 4
        const r = data.data[idx]
        const g = data.data[idx + 1]
        const b = data.data[idx + 2]
        ctx.fillStyle = `rgb(${r},${g},${b})`
        ctx.fillRect(x + bx, y + by, Math.min(block, w - bx), Math.min(block, h - by))
      }
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas || !ready) return
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const pt = getCanvasPoint(e)

    if (tool === 'text') {
      const label = window.prompt('输入标注文字：')
      if (label && label.trim()) {
        ctx.font = 'bold 20px -apple-system, Segoe UI, PingFang SC, sans-serif'
        const metrics = ctx.measureText(label.trim())
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
        ctx.fillRect(pt.x - 6, pt.y - 22, metrics.width + 12, 30)
        ctx.fillStyle = color
        ctx.fillText(label.trim(), pt.x, pt.y)
        historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height))
      }
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = {
      active: true,
      startX: pt.x,
      startY: pt.y,
      snapshot: ctx.getImageData(0, 0, canvas.width, canvas.height)
    }
    if (tool === 'pen') {
      ctx.beginPath()
      ctx.moveTo(pt.x, pt.y)
      ctx.strokeStyle = color
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas || !drawingRef.current.active) return
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const pt = getCanvasPoint(e)

    if (tool === 'pen') {
      ctx.lineTo(pt.x, pt.y)
      ctx.stroke()
      return
    }

    if (drawingRef.current.snapshot) {
      ctx.putImageData(drawingRef.current.snapshot, 0, 0)
    }
    if (tool === 'arrow') {
      drawArrow(ctx, drawingRef.current.startX, drawingRef.current.startY, pt.x, pt.y)
    } else if (tool === 'rect') {
      ctx.strokeStyle = color
      ctx.lineWidth = 4
      ctx.strokeRect(
        drawingRef.current.startX,
        drawingRef.current.startY,
        pt.x - drawingRef.current.startX,
        pt.y - drawingRef.current.startY
      )
    } else if (tool === 'mosaic') {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.setLineDash([6, 4])
      ctx.lineWidth = 2
      ctx.strokeRect(
        drawingRef.current.startX,
        drawingRef.current.startY,
        pt.x - drawingRef.current.startX,
        pt.y - drawingRef.current.startY
      )
      ctx.setLineDash([])
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas || !drawingRef.current.active) return
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const pt = getCanvasPoint(e)

    if (tool === 'mosaic' && drawingRef.current.snapshot) {
      ctx.putImageData(drawingRef.current.snapshot, 0, 0)
      applyMosaicRect(ctx, drawingRef.current.startX, drawingRef.current.startY, pt.x, pt.y)
    }
    drawingRef.current.active = false
    drawingRef.current.snapshot = null
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height))
    if (historyRef.current.length > 25) historyRef.current.splice(1, 1)
  }

  const undo = (): void => {
    const canvas = canvasRef.current
    if (!canvas || historyRef.current.length <= 1) return
    historyRef.current.pop()
    const prev = historyRef.current[historyRef.current.length - 1]
    const ctx = canvas.getContext('2d')
    if (ctx && prev) ctx.putImageData(prev, 0, 0)
  }

  const buildOutputDataUrl = (): string => {
    const src = canvasRef.current
    if (!src) return ''
    if (!beautifyFrame) return src.toDataURL('image/png')
    const pad = 44
    const out = document.createElement('canvas')
    out.width = src.width + pad * 2
    out.height = src.height + pad * 2
    const ctx = out.getContext('2d')
    if (!ctx) return src.toDataURL('image/png')
    const grad = ctx.createLinearGradient(0, 0, out.width, out.height)
    grad.addColorStop(0, '#1d4ed8')
    grad.addColorStop(0.5, '#0f172a')
    grad.addColorStop(1, '#312e81')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.shadowColor = 'rgba(0,0,0,0.48)'
    ctx.shadowBlur = 32
    ctx.shadowOffsetY = 14
    ctx.drawImage(src, pad, pad)
    return out.toDataURL('image/png')
  }

  const handleCopy = async (): Promise<void> => {
    const url = buildOutputDataUrl()
    if (!url) return
    const ok = await window.lucent.screenshotCopyImage(url)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    }
  }

  const handleSave = async (): Promise<void> => {
    const url = buildOutputDataUrl()
    if (!url) return
    await window.lucent.screenshotSaveImage(url, capture.pageTitle)
  }

  const handleSendToShelf = async (): Promise<void> => {
    const url = buildOutputDataUrl()
    if (!url) return
    await window.lucent.shelfAdd({
      kind: 'image',
      content: url,
      title: `截图 · ${capture.pageTitle.slice(0, 24)}`,
      sourceUrl: capture.pageUrl
    })
    onToast('截图已存入边缘暂存箱', 'success')
  }

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/78 backdrop-blur-md flex flex-col">
      {/* Top Floating Annotator Toolbar */}
      <div className="h-14 px-5 border-b border-white/10 flex items-center justify-between gap-3 bg-slate-950/70">
        <div className="flex items-center gap-2 text-white">
          <span className="text-[13px] font-semibold">
            {capture.mode === 'fullpage' ? '整页长截图批注' : '网页截屏批注'}
          </span>
          <span className="text-[11px] text-slate-400">
            {capture.width} × {capture.height}
          </span>
        </div>

        {/* Drawing Tools */}
        <div className="flex items-center gap-1 p-1 rounded-full bg-white/10 border border-white/10">
          {(
            [
              { id: 'arrow', label: '箭头', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
              { id: 'rect', label: '红框', icon: <Square className="w-3.5 h-3.5" /> },
              { id: 'pen', label: '画笔', icon: <Pencil className="w-3.5 h-3.5" /> },
              { id: 'mosaic', label: '马赛克', icon: <Grid2x2 className="w-3.5 h-3.5" /> },
              { id: 'text', label: '文字', icon: <Type className="w-3.5 h-3.5" /> }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTool(t.id)}
              className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1 transition cursor-pointer ${
                tool === t.id ? 'bg-blue-500 text-white' : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}

          <div className="w-[1px] h-4 bg-white/15 mx-1" />
          <div className="flex items-center gap-1 px-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-full cursor-pointer transition ${
                  color === c ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                }`}
              />
            ))}
          </div>

          <div className="w-[1px] h-4 bg-white/15 mx-1" />
          <button
            type="button"
            onClick={() => setBeautifyFrame((v) => !v)}
            className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1 cursor-pointer ${
              beautifyFrame ? 'bg-indigo-500 text-white' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>美化阴影</span>
          </button>
          <button
            type="button"
            onClick={undo}
            title="撤销上一步"
            className="h-7 px-2 rounded-full text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Output Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSendToShelf()}
            className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-[12px] font-medium cursor-pointer"
          >
            存入暂存箱
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-8 px-3.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制' : '复制图片'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="h-8 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>保存 PNG</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Annotated Canvas Surface */}
      <div className="flex-1 overflow-auto p-6 flex items-start justify-center">
        <div
          className={`transition-all ${
            beautifyFrame
              ? 'p-7 rounded-3xl bg-gradient-to-br from-blue-700 via-slate-900 to-indigo-900 shadow-2xl'
              : ''
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="max-w-full rounded-xl shadow-2xl border border-white/15 cursor-crosshair bg-slate-900"
            style={{ maxHeight: capture.mode === 'viewport' ? 'calc(100vh - 130px)' : undefined }}
          />
        </div>
      </div>
    </div>
  )
}
