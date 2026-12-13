import { arabicApiError } from '../utils/api-error-message'
import type {
  VmsClub,
  VmsClubDashboard,
  VmsClubMember,
  VmsEvent,
  VmsEventAdmin,
  VmsEventFormField,
  VmsEventFormSubmission,
  VmsEventRating,
  VmsEventRatingAggregates,
  VmsEventRatingField,
  VmsEventRatingMeStatus,
  VmsEventRegistration,
  VmsEventTicket,
  VmsLeaderboardEntry,
  VmsLeaderboardViewer,
  VmsPointTransaction,
  VmsPosition,
  VmsPositionApplication,
  VmsProject,
  VmsProjectMember,
  VmsProjectMemberContact,
  VmsProjectNote,
  VmsSkill,
  VmsTask,
  VmsTaskSubtask,
  AssemblyMember,
  AssemblyAnnouncement,
  AssemblyAnnouncementFailure,
  EventAnnouncement,
  EventAnnouncementAudience,
  EventAnnouncementFailure,
} from '../types/vms'
import type {
  ForgotPasswordResponse,
  LoginResponse,
  ResetPasswordResponse,
  ResetPasswordStatusResponse,
  ChangePasswordResponse,
} from '../types/auth'
import type { MemberProfile } from '../types/profile'

import { localizedFetch, API_BASE, apiDelete, apiDownload, apiFetch, apiGetJson, apiPostJson, apiPutJson, fetchPublicJson, logoutRequest } from './client'
import { TelegramActivationRequiredError } from '../utils/login-errors'

const GET_CACHE_TTL_MS = 1500
const inFlightGetRequests = new Map<string, Promise<unknown>>()
const recentGetResponses = new Map<string, { expiresAt: number; data: unknown }>()

function invalidateGetCache(match?: (path: string) => boolean) {
  if (!match) {
    recentGetResponses.clear()
    return
  }

  for (const key of [...recentGetResponses.keys()]) {
    if (match(key)) {
      recentGetResponses.delete(key)
    }
  }
}

function invalidateEventTicketCaches() {
  invalidateGetCache(
    (path) =>
      path.startsWith('/events') ||
      path.startsWith('/event-tickets') ||
      path.includes('/event-registrations') ||
      path.includes('/registration-counts'),
  )
}

async function fetchJson<T>(path: string, options?: { cache?: boolean }): Promise<T> {
  const requestKey = path
  const useCache = options?.cache !== false
  const now = Date.now()
  if (useCache) {
    const cached = recentGetResponses.get(requestKey)
    if (cached && cached.expiresAt > now) return cached.data as T
    const inFlight = inFlightGetRequests.get(requestKey)
    if (inFlight) return inFlight as Promise<T>
  }
  const requestPromise = (async () => {
    const payload = await apiGetJson<T>(path)
    if (useCache) {
      recentGetResponses.set(requestKey, { data: payload, expiresAt: Date.now() + GET_CACHE_TTL_MS })
    }
    return payload
  })()
  if (useCache) {
    inFlightGetRequests.set(requestKey, requestPromise)
  }
  try { return await requestPromise } finally { inFlightGetRequests.delete(requestKey) }
}

async function postJson<TResponse, TPayload>(path: string, payload: TPayload, options?: { auth?: boolean }): Promise<TResponse> {
  return apiPostJson<TResponse, TPayload>(path, payload, options)
}

async function putJson<TResponse, TPayload>(path: string, payload: TPayload): Promise<TResponse> {
  return apiPutJson<TResponse, TPayload>(path, payload)
}

async function deleteJson(path: string): Promise<void> {
  return apiDelete(path)
}

export async function login(payload: { identifier: string; password: string; otp?: string }): Promise<LoginResponse> {
  const response = await localizedFetch(`${API_BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    try {
      const body = (await response.json()) as { error?: unknown; code?: unknown }
      if (body.code === 'TELEGRAM_BOT_REQUIRED') {
        const message =
          typeof body.error === 'string' && body.error.trim()
            ? arabicApiError(body.error)
            : 'يجب تفعيل بوت تيليغرام قبل تسجيل الدخول.'
        throw new TelegramActivationRequiredError(message)
      }
      if (typeof body.error === 'string' && body.error.trim()) {
        throw new Error(arabicApiError(body.error))
      }
    } catch (parseError) {
      if (parseError instanceof TelegramActivationRequiredError || parseError instanceof Error) {
        throw parseError
      }
    }

    throw new Error('تعذّر إتمام الطلب. حاول مرة أخرى.')
  }

  return (await response.json()) as LoginResponse
}

export function logout() {
  return logoutRequest()
}

export function createExternalHandoff(payload: { redirectUri: string; client?: string }) {
  return apiPostJson<
    { code: string; redirectUri: string; expiresAt: string },
    { redirectUri: string; client?: string }
  >('/external-handoff', payload)
}

export function forgotPassword(payload: { type: 'email' | 'phone' | 'membership_number'; value: string }) {
  return postJson<ForgotPasswordResponse, { type: 'email' | 'phone' | 'membership_number'; value: string }>(
    '/forgot-password',
    payload,
  )
}

export function resetPassword(payload: { token: string; newPassword: string }) {
  return postJson<ResetPasswordResponse, { token: string; newPassword: string }>('/reset-password', payload, { auth: false })
}

export function fetchResetPasswordStatus(token: string) {
  const params = new URLSearchParams({ token })
  return fetchPublicJson<ResetPasswordStatusResponse>(`/reset-password/status?${params.toString()}`)
}

export function changePassword(payload: { currentPassword: string; newPassword: string }) {
  return postJson<ChangePasswordResponse, { currentPassword: string; newPassword: string }>(
    '/change-password',
    payload,
  )
}

export function fetchMemberDisplayTitle() {
  return fetchJson<{
    title: string
    source: 'position' | 'project_role' | 'platform_role'
    isAssemblyLeadership?: boolean
  }>('/me/display-title', { cache: false })
}

export function fetchAssemblyAccess() {
  return fetchJson<{ isAssemblyLeadership: boolean }>('/assembly/access', { cache: false })
}

export function fetchAssemblyMembers(params?: {
  q?: string
  volunteersOnly?: boolean
  page?: number
  pageSize?: number
}) {
  const search = new URLSearchParams()
  if (params?.q?.trim()) search.set('q', params.q.trim())
  if (params?.volunteersOnly) search.set('volunteersOnly', 'true')
  if (params?.page) search.set('page', String(params.page))
  if (params?.pageSize) search.set('pageSize', String(params.pageSize))
  const query = search.toString()
  return fetchJson<{
    members: AssemblyMember[]
    total: number
    page: number
    pageSize: number
    counts: { totalMembers: number; telegramLinked: number; volunteers: number }
  }>(`/assembly/members${query ? `?${query}` : ''}`, { cache: false })
}

export async function downloadAssemblyMembersCsv(params?: { q?: string; volunteersOnly?: boolean }) {
  const search = new URLSearchParams()
  if (params?.q?.trim()) search.set('q', params.q.trim())
  if (params?.volunteersOnly) search.set('volunteersOnly', 'true')
  const query = search.toString()
  const { blob, filename } = await apiDownload(`/assembly/members/export${query ? `?${query}` : ''}`)
  const csvBlob = new Blob([await blob.arrayBuffer()], { type: 'text/csv;charset=utf-8' })
  const downloadName = filename || 'assembly-members.csv'
  const objectUrl = URL.createObjectURL(csvBlob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = downloadName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

export function fetchAssemblyAnnouncements() {
  return fetchJson<{ announcements: AssemblyAnnouncement[] }>('/assembly/announcements', { cache: false })
}

export function createAssemblyAnnouncement(payload: {
  subject: string
  body: string
  sendEmail: boolean
  sendTelegram: boolean
  sendInApp?: boolean
  imageUrl?: string | null
}) {
  return postJson<
    {
      announcement: AssemblyAnnouncement
      queued: boolean
      needsContinue: boolean
      audience: { email: number; telegram: number }
    },
    typeof payload
  >('/assembly/announcements', payload)
}

export function fetchAssemblyAnnouncement(id: string) {
  return fetchJson<{
    announcement: AssemblyAnnouncement
    failures: AssemblyAnnouncementFailure[]
    needsContinue: boolean
  }>(`/assembly/announcements/${encodeURIComponent(id)}`, { cache: false })
}

export function continueAssemblyAnnouncement(id: string) {
  return postJson<
    { announcement: AssemblyAnnouncement; queued: boolean; needsContinue: boolean },
    Record<string, never>
  >(`/assembly/announcements/${encodeURIComponent(id)}/continue`, {})
}

export function retryAssemblyAnnouncement(id: string, channel: 'email' | 'telegram') {
  return postJson<
    { announcement: AssemblyAnnouncement; queued: boolean; needsContinue: boolean },
    { channel: 'email' | 'telegram' }
  >(`/assembly/announcements/${encodeURIComponent(id)}/retry`, { channel })
}

export function fetchEventAnnouncements(eventId: string) {
  return fetchJson<{ announcements: EventAnnouncement[]; audience: EventAnnouncementAudience }>(
    `/events/${encodeURIComponent(eventId)}/announcements`,
    { cache: false },
  )
}

export function createEventAnnouncement(
  eventId: string,
  payload: {
    subject: string
    body: string
    sendEmail: boolean
    sendTelegram: boolean
    imageUrl?: string | null
  },
) {
  return postJson<
    {
      announcement: EventAnnouncement
      queued: boolean
      needsContinue: boolean
      audience: EventAnnouncementAudience
    },
    typeof payload
  >(`/events/${encodeURIComponent(eventId)}/announcements`, payload)
}

export function fetchEventAnnouncement(eventId: string, announcementId: string) {
  return fetchJson<{
    announcement: EventAnnouncement
    failures: EventAnnouncementFailure[]
    needsContinue: boolean
  }>(`/events/${encodeURIComponent(eventId)}/announcements/${encodeURIComponent(announcementId)}`, { cache: false })
}

export function continueEventAnnouncement(eventId: string, announcementId: string) {
  return postJson<
    { announcement: EventAnnouncement; queued: boolean; needsContinue: boolean },
    Record<string, never>
  >(`/events/${encodeURIComponent(eventId)}/announcements/${encodeURIComponent(announcementId)}/continue`, {})
}

export function retryEventAnnouncement(eventId: string, announcementId: string, channel: 'email' | 'telegram') {
  return postJson<
    { announcement: EventAnnouncement; queued: boolean; needsContinue: boolean },
    { channel: 'email' | 'telegram' }
  >(`/events/${encodeURIComponent(eventId)}/announcements/${encodeURIComponent(announcementId)}/retry`, { channel })
}

export function fetchProfile(membershipNumber: string) {
  return fetchJson<{ profile: MemberProfile }>(`/profile/${encodeURIComponent(membershipNumber)}`, { cache: false })
}

export function updateProfile(
  membershipNumber: string,
  payload: Partial<{
    enName: string
    arName: string
    phoneNumber: string
    sex: string
    dateOfBirth: string
    country: string
    region: string
    city: string
    address: string
    educationLevel: string
    school: string
    graduationYear: number | null
    fieldOfStudy: string
    bloodType: string
    socialMediaLinks: string
    biography: string
    interests: string
    skills: string
    languages: string
  }>,
) {
  return putJson<{ profile: MemberProfile }, typeof payload>(
    `/profile/${encodeURIComponent(membershipNumber)}`,
    payload,
  )
}

export function resendEmailVerification(membershipNumber: string) {
  return apiPostJson<{ message: string }, Record<string, never>>(
    `/profile/${encodeURIComponent(membershipNumber)}/resend-email-verification`,
    {},
  )
}

export function fetchProjects(membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  // Includes completed/archived; used by sub-projects pages that need inactive children.
  return fetchJson<{ projects: VmsProject[] }>(`/projects${query}`)
}

export function fetchDirectProjects(membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  // Main membership list; backend returns active projects only.
  return fetchJson<{ projects: VmsProject[] }>(`/projects/direct${query}`)
}

export function fetchPlatformProjects(membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  // Platform hierarchy for the main projects page; backend returns active projects only.
  return fetchJson<{ projects: VmsProject[] }>(`/projects/platform${query}`)
}

export function createProject(
  payload: {
    name: string
    description?: string
    parentProjectId?: string
    owner: string
    telegramGroupId?: string
    status: 'active' | 'completed' | 'archived'
    skills?: Record<string, string>
  },
  _membershipNumber: string,
) {
  const query = ``
  return postJson<{ project: VmsProject }, typeof payload>(`/projects${query}`, payload)
}

export function fetchProjectById(projectId: string, membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  return fetchJson<{ project: VmsProject }>(`/projects/${encodeURIComponent(projectId)}${query}`)
}

export function deleteProject(projectId:string){
  return deleteJson(`/projects/${encodeURIComponent(projectId)}`)
}

export function updateProject(
  projectId: string,
  payload: Partial<{
    name: string
    description: string
    parentProjectId: string
    owner: string
    telegramGroupId: string
    status: 'active' | 'completed' | 'archived'
    skills: Record<string, string>
  }>,
  _membershipNumber: string,
) {
  return putJson<{ project: VmsProject }, typeof payload>(
    `/projects/${encodeURIComponent(projectId)}`,
    payload,
  )
}

export function fetchTasks(
  membershipNumber: string,
  options?: {
    statuses?: Array<'open' | 'in_progress' | 'completed' | 'archived' | string>
  },
) {
  const params = new URLSearchParams()
  if (options?.statuses && options.statuses.length > 0) {
    params.set('status', options.statuses.join(','))
  }
  const query = params.toString() ? `?${params.toString()}` : ''
  return fetchJson<{ tasks: VmsTask[] }>(`/tasks${query}`)
}

export function fetchAgenda(options: {
  from: string
  to: string
  includeUnscheduled?: boolean
}) {
  const params = new URLSearchParams({
    from: options.from,
    to: options.to,
  })
  if (options.includeUnscheduled) {
    params.set('includeUnscheduled', '1')
  }

  return fetchJson<{
    from: string
    to: string
    participations: Array<{ id: string; name: string; startTime: string; endTime: string; projectId: string; projectName: string }>
    tasks: Array<{
      id: string
      name: string
      status: string
      priority: string
      dueDate: string | null
      projectId: string
      projectName: string | null
    }>
    events: Array<{
      id: string
      name: string
      startTime: string | null
      endTime: string | null
      projectId: string | null
      projectName: string | null
    }>
    unscheduledTasks: Array<{
      id: string
      name: string
      status: string
      priority: string
      dueDate: string | null
      projectId: string
      projectName: string | null
    }>
  }>(`/agenda?${params.toString()}`)
}

export function createTask(payload: {
  projectId: string
  name: string
  description?: string
  createdBy: string
  status?: 'open' | 'in_progress' | 'completed' | 'archived'
  priority?: 'low' | 'medium' | 'high'
  dueDate?: string
  points?: number
  assignedTo?: string
  skills?: Record<string, string>
}, _membershipNumber: string) {
  return postJson<{ task: VmsTask }, typeof payload>(
    `/tasks`,
    payload,
  )
}

export function generateTaskWithAi(payload: { projectId: string; prompt: string; model: string }) {
  return postJson<
    {
      generated: {
        name: string
        description?: string
        priority: 'low' | 'medium' | 'high'
        subtasks: string[]
        model?: string
      }
    },
    typeof payload
  >(`/tasks/ai-generate`, payload)
}

export function remindTask(taskId: string, _membershipNumber: string) {
  return postJson<{ task: VmsTask; remindedAt: string }, Record<string, never>>(
    `/tasks/${encodeURIComponent(taskId)}/remind`,
    {},
  )
}

export function updateTask(
  taskId: string,
  payload: Partial<{
    completionMinutes: number
    completionNote: string
    projectId: string
    name: string
    description: string
    createdBy: string
    status: 'open' | 'in_progress' | 'completed' | 'archived'
    priority: 'low' | 'medium' | 'high'
    dueDate: string
    points: number
    assignedTo: string
    completedBy: string
    completedAt: string
    approvedBy: string
    skills: Record<string, string>
  }>,
  _membershipNumber: string,
) {
  return putJson<{ task: VmsTask }, typeof payload>(
    `/tasks/${encodeURIComponent(taskId)}`,
    payload,
  )
}

export function fetchTaskSubtasks(taskId: string) {
  return fetchJson<{ subtasks: VmsTaskSubtask[] }>(`/tasks/${encodeURIComponent(taskId)}/subtasks`)
}

export function createTaskSubtask(taskId: string, payload: { name: string }) {
  return postJson<{ subtask: VmsTaskSubtask }, typeof payload>(
    `/tasks/${encodeURIComponent(taskId)}/subtasks`,
    payload,
  )
}

export function updateTaskSubtask(
  taskId: string,
  subtaskId: string,
  payload: Partial<{ name: string; status: 'open' | 'completed' }>,
) {
  return putJson<{ subtask: VmsTaskSubtask }, typeof payload>(
    `/tasks/${encodeURIComponent(taskId)}/subtasks/${encodeURIComponent(subtaskId)}`,
    payload,
  )
}

export function deleteTaskSubtask(taskId: string, subtaskId: string) {
  return deleteJson(`/tasks/${encodeURIComponent(taskId)}/subtasks/${encodeURIComponent(subtaskId)}`)
}

export function fetchEvents() {
  return fetchJson<{ events: VmsEvent[] }>('/events')
}

export function createEvent(payload: {
  name: string
  description?: string
  startTime?: string
  endTime?: string
  status: 'draft' | 'public' | 'archived'
  createdBy: string
  projectId?: string
  skills?: Record<string, string>
  telegramGroupId?: string
  imageUrl?: string
  associatedUrls?: Record<string, unknown>
  displayAttendeeNumbers?: boolean
  cancellationDeadlineHours?: number
  allowGuestRegistration?: boolean
  allowMultipleTickets?: boolean
  requireApplicantContact?: boolean
}) {
  return postJson<{ event: VmsEvent }, typeof payload>('/events', payload)
}

export function fetchEventById(eventId: string) {
  return fetchJson<{ event: VmsEvent }>(`/events/${encodeURIComponent(eventId)}`, { cache: false })
}

export function fetchEventAdmins(eventId: string) {
  return fetchJson<{ admins: VmsEventAdmin[] }>(`/events/${encodeURIComponent(eventId)}/admins`, { cache: false })
}

export function searchEventAdminCandidates(eventId: string, query: string) {
  const params = new URLSearchParams()
  if (query.trim()) {
    params.set('q', query.trim())
  }
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return fetchJson<{ candidates: Array<{ membershipNumber: string; displayName: string }> }>(
    `/events/${encodeURIComponent(eventId)}/admin-candidates${suffix}`,
    { cache: false },
  )
}

export async function addEventAdmin(eventId: string, membershipNumber: string) {
  const result = await postJson<{ admin: VmsEventAdmin }, { membershipNumber: string }>(
    `/events/${encodeURIComponent(eventId)}/admins`,
    { membershipNumber },
  )
  invalidateEventTicketCaches()
  return result
}

export async function removeEventAdmin(eventId: string, membershipNumber: string) {
  await deleteJson(
    `/events/${encodeURIComponent(eventId)}/admins/${encodeURIComponent(membershipNumber)}`,
  )
  invalidateEventTicketCaches()
}

export function fetchPublicEventById(eventId: string) {
  return fetchPublicJson<{ event: VmsEvent }>(`/public/events/${encodeURIComponent(eventId)}`)
}

export function fetchPublicEventTickets(eventId: string) {
  return fetchPublicJson<{ eventTickets: VmsEventTicket[] }>(
    `/public/events/${encodeURIComponent(eventId)}/tickets`,
  )
}

export function fetchPublicEventFormFields(eventId: string) {
  return fetchPublicJson<{ fields: VmsEventFormField[] }>(
    `/public/events/${encodeURIComponent(eventId)}/form-fields`,
  )
}

export function fetchEventFormFields(eventId: string) {
  return fetchJson<{ fields: VmsEventFormField[] }>(`/events/${encodeURIComponent(eventId)}/form-fields`, {
    cache: false,
  })
}

export function saveEventFormFields(
  eventId: string,
  fields: Array<{
    label: string
    description?: string
    type: VmsEventFormField['type']
    required: boolean
  }>,
) {
  return putJson<{ fields: VmsEventFormField[] }, { fields: typeof fields }>(
    `/events/${encodeURIComponent(eventId)}/form-fields`,
    { fields },
  )
}

export function fetchMyEventFormSubmission(eventId: string) {
  return fetchJson<{ submission: VmsEventFormSubmission | null }>(
    `/events/${encodeURIComponent(eventId)}/form-submissions/me`,
    { cache: false },
  )
}

export function fetchEventFormSubmissions(eventId: string) {
  return fetchJson<{ submissions: VmsEventFormSubmission[]; total: number }>(
    `/events/${encodeURIComponent(eventId)}/form-submissions`,
    { cache: false },
  )
}

export function createEventFormSubmission(
  eventId: string,
  payload: {
    applicantName: string
    applicantEmail: string
    applicantPhone: string
    answers: Record<string, string>
  },
  options?: { auth?: boolean },
) {
  const path = options?.auth === false
    ? `/public/events/${encodeURIComponent(eventId)}/form-submissions`
    : `/events/${encodeURIComponent(eventId)}/form-submissions`
  return postJson<{ submission: VmsEventFormSubmission }, typeof payload>(path, payload, options)
}

export async function downloadEventFormSubmissionsCsv(eventId: string) {
  const { blob, filename } = await apiDownload(
    `/events/${encodeURIComponent(eventId)}/form-submissions/export`,
  )
  const csvBlob = new Blob([await blob.arrayBuffer()], { type: 'text/csv;charset=utf-8' })
  const downloadName = `${(filename || 'applications.csv').replace(/\.(csv|xlsx|xls)$/i, '') || 'applications'}.csv`
  const objectUrl = URL.createObjectURL(csvBlob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = downloadName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export function fetchEventRatingFields(eventId: string) {
  return fetchJson<{ fields: VmsEventRatingField[] }>(`/events/${encodeURIComponent(eventId)}/rating-fields`, {
    cache: false,
  })
}

export function saveEventRatingFields(
  eventId: string,
  fields: Array<{
    label: string
    description?: string
    type: VmsEventRatingField['type']
    required: boolean
  }>,
) {
  return putJson<{ fields: VmsEventRatingField[] }, { fields: typeof fields }>(
    `/events/${encodeURIComponent(eventId)}/rating-fields`,
    { fields },
  )
}

export function fetchMyEventRating(eventId: string) {
  return fetchJson<VmsEventRatingMeStatus>(`/events/${encodeURIComponent(eventId)}/ratings/me`, {
    cache: false,
  })
}

export function createEventRating(
  eventId: string,
  payload: {
    score: number
    feedback?: string
    answers?: Record<string, string>
    hideInfo?: boolean
  },
) {
  return postJson<
    { hasRated: boolean; hideInfo: boolean; canEdit: boolean; rating: VmsEventRating | null },
    typeof payload
  >(`/events/${encodeURIComponent(eventId)}/ratings`, payload)
}

export function updateMyEventRating(
  eventId: string,
  payload: {
    score: number
    feedback?: string
    answers?: Record<string, string>
  },
) {
  return putJson<
    { hasRated: boolean; hideInfo: boolean; canEdit: boolean; rating: VmsEventRating | null },
    typeof payload
  >(`/events/${encodeURIComponent(eventId)}/ratings/me`, payload)
}

export function fetchEventRatings(eventId: string) {
  return fetchJson<{
    aggregates: VmsEventRatingAggregates
    ratings: VmsEventRating[]
    total: number
  }>(`/events/${encodeURIComponent(eventId)}/ratings`, { cache: false })
}

export async function downloadEventRatingsCsv(eventId: string) {
  const { blob, filename } = await apiDownload(`/events/${encodeURIComponent(eventId)}/ratings/export`)
  const csvBlob = new Blob([await blob.arrayBuffer()], { type: 'text/csv;charset=utf-8' })
  const downloadName = `${(filename || 'ratings.csv').replace(/\.(csv|xlsx|xls)$/i, '') || 'ratings'}.csv`
  const objectUrl = URL.createObjectURL(csvBlob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = downloadName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export function updateEvent(
  eventId: string,
  payload: Partial<{
    name: string
    description: string | null
    startTime: string
    endTime: string
    status: 'draft' | 'public' | 'archived'
    createdBy: string
    projectId: string
    skills: Record<string, string>
    telegramGroupId: string
    imageUrl: string
    associatedUrls: Record<string, unknown> | null
    displayAttendeeNumbers: boolean
    cancellationDeadlineHours: number
    allowGuestRegistration: boolean
    allowMultipleTickets: boolean
    requireApplicantContact: boolean
    registrationSuccessMessage: string | null
    ratingsEnabled: boolean
    ratingsRequireAttendanceApproved: boolean
    ratingsDeadlineAt: string | null
  }>,
) {
  return putJson<{ event: VmsEvent }, typeof payload>(`/events/${encodeURIComponent(eventId)}`, payload)
}

export function fetchEventTickets(eventId?: string) {
  const query = eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''
  return fetchJson<{ eventTickets: VmsEventTicket[] }>(`/event-tickets${query}`)
}

export async function createEventTicket(payload: {
  eventId: string
  name: string
  description?: string
  pointPrice: number
  currencyPrice?: string
  quantity: number
}) {
  const result = await postJson<{ eventTicket: VmsEventTicket }, typeof payload>('/event-tickets', payload)
  invalidateEventTicketCaches()
  return result
}

export async function updateEventTicket(
  ticketId: string,
  payload: Partial<{
    eventId: string
    name: string
    description: string | null
    pointPrice: number
    currencyPrice: string | null
    quantity: number
  }>,
) {
  const result = await putJson<{ eventTicket: VmsEventTicket }, typeof payload>(
    `/event-tickets/${encodeURIComponent(ticketId)}`,
    payload,
  )
  invalidateEventTicketCaches()
  return result
}

export async function deleteEventTicket(ticketId: string) {
  await deleteJson(`/event-tickets/${encodeURIComponent(ticketId)}`)
  invalidateEventTicketCaches()
}

export function fetchEventRegistrationCounts(eventId: string) {
  return fetchJson<{ ticketCounts: Record<string, number>; total: number }>(
    `/events/${encodeURIComponent(eventId)}/registration-counts`,
  )
}

export function fetchEventRegistrations(
  eventId?: string,
  options?: {
    limit?: number
    offset?: number
    membershipNumber?: string
    ticketId?: string
    status?: string
    q?: string
  },
) {
  const params = new URLSearchParams()
  if (eventId) {
    params.set('eventId', eventId)
  }
  if (options?.limit !== undefined) {
    params.set('limit', String(options.limit))
  }
  if (options?.offset !== undefined) {
    params.set('offset', String(options.offset))
  }
  if (options?.membershipNumber) {
    params.set('membershipNumber', options.membershipNumber)
  }
  if (options?.ticketId) {
    params.set('ticketId', options.ticketId)
  }
  if (options?.status) {
    params.set('status', options.status)
  }
  if (options?.q) {
    params.set('q', options.q)
  }
  const query = params.toString() ? `?${params.toString()}` : ''
  return fetchJson<{
    eventRegistrations: VmsEventRegistration[]
    total?: number
    hasMore?: boolean
    ticketCounts?: Record<string, number>
  }>(`/event-registrations${query}`, { cache: false })
}

export async function downloadEventRegistrationsCsv(
  eventId: string,
  options?: {
    ticketId?: string
    status?: string
    q?: string
    filename?: string
  },
) {
  const params = new URLSearchParams()
  if (options?.ticketId) {
    params.set('ticketId', options.ticketId)
  }
  if (options?.status) {
    params.set('status', options.status)
  }
  if (options?.q) {
    params.set('q', options.q)
  }

  const query = params.toString() ? `?${params.toString()}` : ''
  const { blob, filename } = await apiDownload(
    `/events/${encodeURIComponent(eventId)}/registrations/export${query}`,
  )

  const csvBlob = new Blob([await blob.arrayBuffer()], { type: 'text/csv;charset=utf-8' })
  const requestedName = options?.filename || filename || 'event-registrations.csv'
  const downloadName = `${requestedName.replace(/\.(csv|xlsx|xls)$/i, '') || 'event-registrations'}.csv`
  const objectUrl = URL.createObjectURL(csvBlob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = downloadName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export function createPublicEventRegistration(
  eventId: string,
  payload: {
    ticketId?: string
    ticketIds?: string[]
    guestName: string
    guestEmail: string
    guestPhone: string
  },
) {
  return postJson<
    { eventRegistration: VmsEventRegistration; eventRegistrations?: VmsEventRegistration[] },
    typeof payload
  >(`/public/events/${encodeURIComponent(eventId)}/registrations`, payload, { auth: false })
}

export function createEventRegistration(payload: {
  eventId: string
  membershipNumber: string
  ticketId?: string
  ticketIds?: string[]
  status: 'registered' | 'attended' | 'cancelled' | 'no_show'
  paymentApprovedBy?: string
  attendanceApprovedBy?: string
}) {
  return postJson<
    { eventRegistration: VmsEventRegistration; eventRegistrations?: VmsEventRegistration[] },
    typeof payload
  >('/event-registrations', payload)
}

export function updateEventRegistration(
  registrationId: string,
  payload: Partial<{
    eventId: string
    membershipNumber: string
    ticketId: string
    status: 'registered' | 'attended' | 'cancelled' | 'no_show'
    paymentApprovedBy: string
    attendanceApprovedBy: string
  }>,
) {
  return putJson<{ eventRegistration: VmsEventRegistration }, typeof payload>(
    `/event-registrations/${encodeURIComponent(registrationId)}`,
    payload,
  )
}

export function deleteEventRegistration(registrationId: string) {
  return deleteJson(`/event-registrations/${encodeURIComponent(registrationId)}`)
}

export function selfCancelEventRegistration(registrationId: string) {
  return postJson<{ message: string }, Record<string, never>>(
    `/event-registrations/${encodeURIComponent(registrationId)}/self-cancel`,
    {},
  )
}

export function changeEventRegistrationTicket(registrationId: string, ticketId: string) {
  return postJson<{ eventRegistration: VmsEventRegistration }, { ticketId: string }>(
    `/event-registrations/${encodeURIComponent(registrationId)}/change-ticket`,
    { ticketId },
  )
}

export function approveRegistration(registrationId: string, approverMembershipNumber: string, type: 'payment' | 'attendance') {
  return postJson<{ eventRegistration: VmsEventRegistration }, unknown>(
    `/event-registrations/${encodeURIComponent(registrationId)}/approve?type=${type}`,
    {},
  )
}

export function fetchSkills(search?: string) {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return fetchJson<{ skills: VmsSkill[] }>(`/skills${query}`)
}

export function searchOrCreateSkill(skillName: string) {
  return postJson<{ skill: VmsSkill }, { name: string }>('/skills/search-or-create', {
    name: skillName,
  })
}

export function fetchProjectMemberContact(projectId: string, targetMembershipNumber: string) {
  return fetchJson<{ contact: VmsProjectMemberContact }>(
    `/project-members/${encodeURIComponent(projectId)}/${encodeURIComponent(targetMembershipNumber)}/contact`,
  )
}

export function fetchEventRegistrantContact(eventId: string, targetMembershipNumber: string) {
  return fetchJson<{ contact: VmsProjectMemberContact }>(
    `/events/${encodeURIComponent(eventId)}/registrants/${encodeURIComponent(targetMembershipNumber)}/contact`,
  )
}

export function fetchProjectMembers(projectId?: string) {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''
  return fetchJson<{ projectMembers: VmsProjectMember[] }>(`/project-members${query}`)
}

export function fetchProjectPositions(projectId: string, _membershipNumber: string) {
  const query = `?projectId=${encodeURIComponent(projectId)}`
  return fetchJson<{ positions: VmsPosition[] }>(`/positions${query}`)
}

export function fetchOpenPositions(_membershipNumber: string) {
  return fetchJson<{ positions: VmsPosition[] }>(`/positions`)
}

export function fetchPositionById(positionId: string, membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  return fetchJson<{ position: VmsPosition }>(`/positions/${encodeURIComponent(positionId)}${query}`)
}

export function createProjectPosition(
  payload: {
    dates?:string[]
    projectId: string
    name: string
    description?: string
    createdBy: string
    seats?: number
    status?: 'open' | 'filled' | 'closed'
  },
  _membershipNumber: string,
) {
  return postJson<{ position: VmsPosition }, typeof payload>(
    `/positions`,
    payload,
  )
}

export function updateProjectPosition(
  positionId: string,
  payload: Partial<{
    projectId: string
    name: string
    description: string
    createdBy: string
    seats: number
    status: 'open' | 'filled' | 'closed'
  }>,
  _membershipNumber: string,
) {
  return putJson<{ position: VmsPosition }, typeof payload>(
    `/positions/${encodeURIComponent(positionId)}`,
    payload,
  )
}

export function deleteProjectPosition(positionId: string, _membershipNumber: string) {
  return deleteJson(`/positions/${encodeURIComponent(positionId)}`)
}

export function createPositionApplication(
  positionId: string,
  payload: {
    motivationLetter?: string
  },
  _membershipNumber: string,
) {
  return postJson<{ positionApplication: VmsPositionApplication }, typeof payload>(
    `/positions/${encodeURIComponent(positionId)}/applications`,
    payload,
  )
}

export function selfCancelPositionApplication(applicationId: string) {
  return postJson<{ message: string }, Record<string, never>>(
    `/position-applications/${encodeURIComponent(applicationId)}/self-cancel`,
    {},
  )
}

export function reviewPositionApplication(
  applicationId: string,
  payload: {
    status: 'accepted' | 'rejected'
    note?: string
    adminNote?: string
  },
  _membershipNumber: string,
) {
  return putJson<{ position: VmsPosition; positionApplication: VmsPositionApplication }, typeof payload>(
    `/position-applications/${encodeURIComponent(applicationId)}`,
    payload,
  )
}

export function createProjectMember(payload: {
  projectId: string
  membershipNumber: string
  role: 'member' | 'manager' | 'observer'
}, _actorMembershipNumber: string) {
  return postJson<{ projectMember: VmsProjectMember }, typeof payload>(
    `/project-members`,
    payload,
  )
}

export function leaveProject(projectId: string, membershipNumber: string) {
  return removeProjectMember(projectId, membershipNumber, membershipNumber)
}

export function removeProjectMember(
  projectId: string,
  targetMembershipNumber: string,
  _actorMembershipNumber: string,
) {
  return deleteJson(
    `/project-members/${encodeURIComponent(projectId)}/${encodeURIComponent(targetMembershipNumber)}`,
  )
}

export function updateProjectMemberRole(
  projectId: string,
  targetMembershipNumber: string,
  role: 'member' | 'manager',
) {
  return putJson<{ projectMember: VmsProjectMember }, { role: typeof role }>(
    `/project-members/${encodeURIComponent(projectId)}/${encodeURIComponent(targetMembershipNumber)}`,
    { role },
  )
}

export function fetchClubs(projectId?: string) {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''
  return fetchJson<{ clubs: VmsClub[] }>(`/clubs${query}`)
}

export function fetchClubsDashboard(membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  return fetchJson<{ clubs: VmsClubDashboard[] }>(`/clubs-dashboard${query}`)
}

export function fetchClubById(clubId: string) {
  return fetchJson<{ club: VmsClub }>(`/clubs/${encodeURIComponent(clubId)}`)
}

export function createClub(payload: {
  projectId: string
  name: string
  description?: string
  imageUrl?: string
  telegramGroupId?: string
  country?: string
  region?: string
  city?: string
  address?: string
  visibility: 'public' | 'private' | 'draft'
  joinPolicy: 'auto_approve' | 'request_to_join' | 'invite_only'
  skills?: Record<string, string>
}, _actorMembershipNumber: string) {
  return postJson<{ club: VmsClub }, typeof payload>(
    `/clubs`,
    payload,
  )
}

export function updateClub(
  clubId: string,
  payload: Partial<{
    name: string
    description: string
    imageUrl: string
    telegramGroupId: string
    country: string
    region: string
    city: string
    address: string
    visibility: 'public' | 'private' | 'draft'
    joinPolicy: 'auto_approve' | 'request_to_join' | 'invite_only'
    skills: Record<string, string>
  }>,
  _actorMembershipNumber: string,
) {
  return putJson<{ club: VmsClub }, typeof payload>(
    `/clubs/${encodeURIComponent(clubId)}`,
    payload,
  )
}

export function deleteClub(clubId: string, _actorMembershipNumber: string) {
  return deleteJson(`/clubs/${encodeURIComponent(clubId)}`)
}

export function fetchClubMembers(clubId?: string, status?: 'active' | 'pending' | 'rejected' | string) {
  const params = new URLSearchParams()

  if (clubId) {
    params.set('clubId', clubId)
  }

  if (status) {
    params.set('status', status)
  }

  const query = params.toString()
  return fetchJson<{ clubMembers: VmsClubMember[] }>(`/club-members${query ? `?${query}` : ''}`)
}

export function createClubMember(payload: {
  clubId: string
  membershipNumber: string
}, _actorMembershipNumber: string) {
  return postJson<{ clubMember: VmsClubMember }, typeof payload>(
    `/club-members`,
    payload,
  )
}

export function requestTelegramGroupInvite(
  membershipNumber: string,
  payload: {
    resourceType: 'project' | 'club' | 'event'
    resourceId: string
  },
) {
  return postJson<{ success: boolean; detail?: string; data?: unknown }, typeof payload>(
    `/telegram/group-invite`,
    payload,
  )
}

export function updateClubMember(
  clubId: string,
  membershipNumber: string,
  payload: { status: 'active' | 'pending' | 'rejected' },
  _actorMembershipNumber: string,
) {
  return putJson<{ clubMember: VmsClubMember }, typeof payload>(
    `/club-members/${encodeURIComponent(clubId)}/${encodeURIComponent(membershipNumber)}`,
    payload,
  )
}

export function deleteClubMember(clubId: string, membershipNumber: string, _actorMembershipNumber: string) {
  return deleteJson(
    `/club-members/${encodeURIComponent(clubId)}/${encodeURIComponent(membershipNumber)}`,
  )
}

export function fetchPointTransactions(membershipNumber?: string) {
  const query = membershipNumber ? `` : ''
  return fetchJson<{ pointTransactions: VmsPointTransaction[] }>(`/point-transactions${query}`)
}

export function fetchLeaderboard() {
  return fetchJson<{ entries: VmsLeaderboardEntry[]; viewer: VmsLeaderboardViewer | null }>('/leaderboard')
}

export function fetchProjectNotes(projectId: string) {
  return fetchJson<{ notes: VmsProjectNote[] }>(`/project-notes?projectId=${encodeURIComponent(projectId)}`)
}

export function fetchProjectNoteById(noteId: string) {
  return fetchJson<{ note: VmsProjectNote }>(`/project-notes/${encodeURIComponent(noteId)}`)
}

export function createProjectNote(payload: {
  projectId: string
  title: string
  contentType?: 'html' | 'markdown'
}) {
  return postJson<{ note: VmsProjectNote }, typeof payload>(`/project-notes`, payload)
}

export function updateProjectNote(noteId: string, payload: { title?: string }) {
  return putJson<{ note: VmsProjectNote }, typeof payload>(`/project-notes/${encodeURIComponent(noteId)}`, payload)
}

export function deleteProjectNote(noteId: string) {
  return deleteJson(`/project-notes/${encodeURIComponent(noteId)}`)
}

export function editProjectNoteWithAi(
  noteId: string,
  payload: {
    command: string
    content: string
    contentType: 'html' | 'markdown'
    model: string
  },
) {
  return postJson<
    {
      edited: {
        content: string
        summary?: string
        model?: string
      }
    },
    typeof payload
  >(`/project-notes/${encodeURIComponent(noteId)}/ai-edit`, payload)
}

export function getProjectNotesRoomWebSocketUrl(projectId: string, token: string) {
  const configured = (import.meta.env.VITE_MEMBER_MS as string | undefined)?.trim()
  const base = new URL(configured || '/ms/membership-app', window.location.origin)
  base.protocol = base.protocol === 'https:' || base.protocol === 'wss:' ? 'wss:' : 'ws:'
  base.pathname = `${base.pathname.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(projectId)}/notes/ws`
  base.search = new URLSearchParams({ token }).toString()
  return base.toString()
}

export async function uploadImages(files: File[]): Promise<{ images: string[] }> {
  const formData = new FormData()

  for (const file of files) {
    formData.append('images', file)
  }

  const response = await apiFetch('/images/upload', { method: 'POST', body: formData })

  if (!response.ok) {
    const fallbackMessage = 'تعذّر رفع الملف. حاول مرة أخرى.'
    let message = fallbackMessage

    try {
      const body = (await response.json()) as { error?: unknown }
      if (typeof body.error === 'string' && body.error.trim()) {
        message = arabicApiError(body.error, fallbackMessage)
      }
    } catch {
      // Ignore JSON parsing errors and keep fallback message.
    }

    throw new Error(message)
  }

  const data = (await response.json()) as { success: boolean; imageUrls: Record<string, string> }
  return { images: Object.values(data.imageUrls) }
}

export async function uploadProfilePicture(file: File) {
  const formData = new FormData()
  formData.append('image', file)

  const response = await apiFetch('/profile/picture', {
    method: 'PUT',
    body: formData,
  })

  if (!response.ok) {
    const fallbackMessage = 'تعذّر رفع الملف. حاول مرة أخرى.'
    let message = fallbackMessage

    try {
      const body = (await response.json()) as { error?: unknown }
      if (typeof body.error === 'string' && body.error.trim()) {
        message = arabicApiError(body.error, fallbackMessage)
      }
    } catch {
      // Ignore JSON parsing errors and keep fallback message.
    }

    throw new Error(message)
  }

  return (await response.json()) as { profilePictureUrl: string }
}

export async function uploadEventBanner(eventId: string, file: File) {
  const formData = new FormData()
  formData.append('image', file)

  const response = await apiFetch(`/events/${encodeURIComponent(eventId)}/banner`, {
    method: 'PUT',
    body: formData,
  })

  if (!response.ok) {
    const fallbackMessage = 'تعذّر رفع الملف. حاول مرة أخرى.'
    let message = fallbackMessage

    try {
      const body = (await response.json()) as { error?: unknown }
      if (typeof body.error === 'string' && body.error.trim()) {
        message = arabicApiError(body.error, fallbackMessage)
      }
    } catch {
      // Ignore JSON parsing errors and keep fallback message.
    }

    throw new Error(message)
  }

  return (await response.json()) as { event: VmsEvent }
}

export async function uploadClubBanner(clubId: string, file: File) {
  const formData = new FormData()
  formData.append('image', file)

  const response = await apiFetch(`/clubs/${encodeURIComponent(clubId)}/banner`, {
    method: 'PUT',
    body: formData,
  })

  if (!response.ok) {
    const fallbackMessage = 'تعذّر رفع الملف. حاول مرة أخرى.'
    let message = fallbackMessage

    try {
      const body = (await response.json()) as { error?: unknown }
      if (typeof body.error === 'string' && body.error.trim()) {
        message = arabicApiError(body.error, fallbackMessage)
      }
    } catch {
      // Ignore JSON parsing errors and keep fallback message.
    }

    throw new Error(message)
  }

  return (await response.json()) as { club: VmsClub }
}
