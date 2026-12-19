import type { AiTask, BrowserStateSnapshot } from '@shared/types'

type WindowSource = Pick<Window['lucent'], 'getState' | 'onStateUpdated' | 'onAiTasksUpdated'>

export function subscribeWindow(
  source: WindowSource,
  replace: (state: BrowserStateSnapshot) => void,
  updateTasks: (tasks: AiTask[]) => void
): () => void {
  // Events can arrive before the initial IPC response. Never replay it over newer state.
  let initialPending = true
  let latestTasks: AiTask[] | undefined
  const stopState = source.onStateUpdated(state => {
    initialPending = false
    latestTasks = undefined
    replace(state)
  })
  const stopTasks = source.onAiTasksUpdated(tasks => {
    if (initialPending) latestTasks = tasks
    else updateTasks(tasks)
  })
  void source.getState().then(state => {
    if (!initialPending) return
    initialPending = false
    replace(latestTasks ? { ...state, aiTasks: latestTasks } : state)
    latestTasks = undefined
  }, error => {
    if (!initialPending) return
    initialPending = false
    console.error('读取窗口初始状态失败', error)
    if (latestTasks) updateTasks(latestTasks)
    latestTasks = undefined
  })
  return () => {
    initialPending = false
    stopState()
    stopTasks()
  }
}
