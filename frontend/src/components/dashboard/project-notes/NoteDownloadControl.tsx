import { useEffect, useId, useRef, useState } from 'react'
import { FiDownload } from 'react-icons/fi'
import {
  downloadNoteFile,
  NOTE_DOWNLOAD_FORMATS,
  type NoteDownloadFormat,
  type NoteDownloadMeta,
} from './note-download'

export interface NoteDownloadControlProps {
  meta: NoteDownloadMeta
  getContent: () => string
  disabled?: boolean
}

export function NoteDownloadControl({ meta, getContent, disabled = false }: NoteDownloadControlProps) {
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }

    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const handleDownload = async (format: NoteDownloadFormat) => {
    if (isDownloading) {
      return
    }

    setError(null)
    setIsDownloading(true)
    try {
      await downloadNoteFile(meta, getContent(), format)
      setOpen(false)
    } catch {
      setError('تعذر تنزيل الملف. حاول مرة أخرى.')
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        disabled={disabled || isDownloading}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setError(null)
          setOpen((value) => !value)
        }}
        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
          open
            ? 'border-[#0075de]/40 bg-[#0075de]/10 text-[#0075de]'
            : 'border-[#e6e6e6] bg-white text-[#31302e] hover:bg-black/5'
        }`}
        title="تنزيل الملاحظة"
        aria-label="تنزيل الملاحظة"
      >
        <FiDownload className="h-3.5 w-3.5" aria-hidden />
        {isDownloading ? 'جار التنزيل...' : 'تنزيل'}
      </button>

      {open ? (
        <div
          id={panelId}
          role="menu"
          aria-label="صيغة تنزيل الملاحظة"
          className="absolute end-0 top-[calc(100%+0.4rem)] z-30 w-[min(14rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[#e6e6e6] bg-white py-1 shadow-[rgba(0,0,0,0.08)_0_8px_28px]"
        >
          <p className="border-b border-[#e6e6e6] px-3 py-2 text-[11px] text-[#615d59]">
            اختر صيغة الملف
          </p>
          {NOTE_DOWNLOAD_FORMATS.map((option) => (
            <button
              key={option.format}
              type="button"
              role="menuitem"
              disabled={isDownloading}
              onClick={() => void handleDownload(option.format)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-start text-[13px] text-[#31302e] transition hover:bg-[#f6f5f4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{option.label}</span>
              <span className="font-mono text-[11px] text-[#a39e98]">.{option.extension}</span>
            </button>
          ))}
          {error ? <p className="border-t border-[#e6e6e6] px-3 py-2 text-[12px] text-red-600">{error}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
