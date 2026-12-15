export interface TaskEvidence {
  taskId: string
  images: string[]
}

export class EvidenceRequests {
  private sequence = 0

  invalidate(): void {
    this.sequence++
  }

  async load(taskId: string, read: (id: string) => Promise<string[]>): Promise<TaskEvidence | undefined> {
    const current = ++this.sequence
    try {
      const images = await read(taskId)
      if (current === this.sequence) return { taskId, images }
    } catch (error) {
      if (current === this.sequence) throw error
    }
  }
}
