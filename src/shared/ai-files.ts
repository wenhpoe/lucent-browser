export type FilePurpose = 'downloads' | 'screenshots' | 'exports' | 'software'

export interface FileLocation {
  directory: string
  bus: string
  available: number
}

export interface SoftwarePlan {
  name: string
  version: string
  publisher: string
  platform: string
  directory: string
  source: string
}

export type FileStage =
  | { stage: 'before'; location: FileLocation; fallback?: FileLocation; host: string }
  | { stage: 'saving'; location: FileLocation; downloadId: string; filename: string }
  | { stage: 'saved'; path: string; bytes: number; downloadId?: string }
  | { stage: 'blocked'; requested: string; alternate?: string; reason: string }
  | { stage: 'pictures'; directory: string; names: string[] }
  | { stage: 'checking'; description: string }
  | { stage: 'permit' | 'installing'; product: SoftwarePlan; bytes: number }
  | { stage: 'verified'; product: SoftwarePlan; bytes: number; existing: boolean }
  | { stage: 'takeover'; reason: string; directory?: string; controlled: boolean }
  | { stage: 'failed' | 'cancelled' | 'interrupted'; reason: string }

export type TaskFile = FileStage & {
  id: string
  title: string
  updatedAt: number
  downloadId?: string
}

export type FileDecision = 'start' | 'allow' | 'reject' | 'alternate' | 'manual' | 'folder' | 'launch'

export function needsFileDecision(file: TaskFile): boolean {
  return file.stage === 'before' || file.stage === 'permit' ||
    (file.stage === 'blocked' && !!file.alternate) || file.stage === 'takeover'
}

export function inFlight(file: TaskFile): boolean {
  return needsFileDecision(file) || ['checking', 'saving', 'installing'].includes(file.stage)
}
