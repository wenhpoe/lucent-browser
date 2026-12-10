import React from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Info } from 'lucide-react'
import { useBrowserStore } from '@renderer/store/use-browser-store'

export function ToastStack(): React.JSX.Element {
  const toasts = useBrowserStore((s) => s.toasts)

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className="lucent-float flex items-center gap-2 px-3.5 py-2 rounded-full text-[12.5px] font-medium text-[var(--text-primary)]"
          >
            {toast.tone === 'success' ? (
              <span className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            ) : (
              <Info className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
