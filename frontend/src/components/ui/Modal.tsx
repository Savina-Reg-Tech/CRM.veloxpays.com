import { useEffect, useId, type ReactNode } from 'react'
import FocusTrap from 'focus-trap-react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** Fill the whole screen on phones (below `sm`); a centred dialog on wider screens. */
  fullScreenOnMobile?: boolean
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
}

const smSizeClasses = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-2xl',
}

export default function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  fullScreenOnMobile = false,
}: ModalProps) {
  const titleId = useId()
  const descriptionId = useId()

  // Lock body scroll when modal is open
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <FocusTrap
      focusTrapOptions={{
        // When the modal opens the trap auto-focuses the first focusable
        // element (close button or first form field), and on close it returns
        // focus to whatever element opened the modal.
        initialFocus: false,
        escapeDeactivates: false, // we handle Escape ourselves above
        clickOutsideDeactivates: false,
        returnFocusOnDeactivate: true,
      }}
    >
      <div
        className={cn('fixed inset-0 z-50 flex items-center justify-center p-4', fullScreenOnMobile && 'p-0 sm:p-4')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-black/40 backdrop-blur-sm"
          onClick={onClose}
          aria-hidden="true"
        />

        {/* Panel */}
        <div
          className={cn(
            'relative w-full bg-white rounded-2xl shadow-xl z-10',
            'flex flex-col max-h-[calc(100vh-2rem)]',
            'animate-in fade-in zoom-in-95 duration-200',
            sizeClasses[size],
            fullScreenOnMobile &&
              'h-[100dvh] max-h-[100dvh] max-w-none rounded-none sm:h-auto sm:max-h-[calc(100vh-2rem)] sm:rounded-2xl',
            // `max-w-none` above is for phones; the chosen size applies again from `sm`.
            fullScreenOnMobile && smSizeClasses[size]
          )}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 p-4 sm:p-6 border-b border-gray-100 shrink-0">
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-semibold text-gray-900 break-words">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="text-sm text-gray-500 mt-0.5 break-words">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6 flex-1 min-h-0 overflow-y-auto">{children}</div>

          {/* Footer — buttons stack full-width on mobile (easier to tap, no cramped
              side-by-side text) and sit inline on larger screens. */}
          {footer && (
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 shrink-0 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3 [&>button]:w-full sm:[&>button]:w-auto">
              {footer}
            </div>
          )}
        </div>
      </div>
    </FocusTrap>
  )
}
