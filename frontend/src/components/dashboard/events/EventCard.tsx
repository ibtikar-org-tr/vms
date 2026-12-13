import { Link } from 'react-router-dom'
import { CalendarDays, MapPin } from 'lucide-react'
import type { VmsEvent } from '../../../types/vms'
import { formatDateEnCA } from '../../../utils/date-format'
import { eventRichTextToPlain } from '../../../utils/event-rich-text'

export function EventCard({ eventItem }: { eventItem: VmsEvent }) {
  const locationLabel = [eventItem.region, eventItem.country].filter(Boolean).join(' · ')
  const descriptionPreview = eventRichTextToPlain(eventItem.description ?? '')

  return (
    <Link
      to={`/event/${eventItem.id}`}
      className="catalog-event-card"
    >
      <div className="catalog-event-image">
        {eventItem.imageUrl ? (
          <img
            src={eventItem.imageUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <CalendarDays className="h-7 w-7 text-[#658478]" strokeWidth={1.25} />
          </div>
        )}


      </div>

      <div className="catalog-event-body">
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
          <bdi>{formatDateEnCA(eventItem.startTime)}</bdi>
        </p>
        <h3 className="line-clamp-2 text-base font-bold leading-snug text-slate-900">{eventItem.name}</h3>

        {locationLabel ? (
          <p className="inline-flex max-w-full items-center gap-1 text-xs text-slate-500 sm:text-sm">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{locationLabel}</span>
          </p>
        ) : null}

        {descriptionPreview ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 sm:text-sm">{descriptionPreview}</p>
        ) : null}
      </div>
    </Link>
  )
}
