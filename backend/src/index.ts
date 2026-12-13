import { Hono } from 'hono'
import { mobilePushRoute } from './routes/mobile-push.route'
import { operationsRoute, operationsPublicRoute } from './routes/operations.route'
import { engagementRoute } from './routes/engagement.route'
import { attendanceRoute } from './routes/attendance.route'
import { feedbackRoute } from './routes/feedback.route'
import {publicFormsRoute} from './routes/public-forms.route'
import { securityRoute } from './routes/security.route'
import { operationsActivity } from './middleware/operations-activity.middleware'
import { runOperationsJobs } from './services/operations.service'
import { membershipAppCors } from './utils/cors'
import { authMiddleware } from './middleware/auth.middleware'
import { authRoute, securedAuthRoute } from './routes/auth.route'
import { accountDeletionRoute } from './routes/account-deletion.route'
import { meRoute } from './routes/me.route'
import { profileRoute } from './routes/profile.route'
import { partnerProfileRoute } from './routes/partner-profile.route'
import { registrationRoute } from './routes/registration.route'
import { signupRoute } from './routes/signup.route'
import { createTelegramSignupLink, TelegramAlreadyLinkedError } from './services/signup-link.service'
import { statsRoute } from './routes/stats.route'
import { telegramNotificationRoute } from './routes/telegram-notification.route'
import { vmsEventFormsRoute } from './routes/vms-event-forms.route'
import { vmsEventRegistrationsRoute } from './routes/vms-event-registrations.route'
import { vmsEventTicketsRoute } from './routes/vms-event-tickets.route'
import { vmsPublicEventsRoute } from './routes/vms-public-events.route'
import { vmsEventsRoute } from './routes/vms-events.route'
import { vmsEventAnnouncementsRoute } from './routes/vms-event-announcements.route'
import { vmsClubsRoute } from './routes/vms-clubs.route'
import { vmsLeaderboardRoute } from './routes/vms-leaderboard.route'
import { vmsPointTransactionsRoute } from './routes/vms-point-transactions.route'
import { vmsProjectMembersRoute } from './routes/vms-project-members.route'
import { vmsProjectsRoute } from './routes/vms-projects.route'
import { vmsPositionsRoute } from './routes/vms-positions.route'
import { vmsSkillsRoute } from './routes/vms-skills.route'
import { vmsAgendaRoute } from './routes/vms-agenda.route'
import { vmsTasksRoute } from './routes/vms-tasks.route'
import { handleProjectNoteWebSocket, vmsProjectNotesRoute } from './routes/vms-project-notes.route'
import { assemblyRoute } from './routes/assembly.route'
import { uploadClubBanner, uploadEventBanner, uploadImages, uploadProfilePicture, serveImage } from './routes/images.route'
import { handleCron } from './cron'
import { ProjectNoteRoom } from './durable-objects/project-note-room'
import { handleAssemblyAnnouncementQueue } from './services/assembly-announcement-queue.service'
import { reindexAllProjectNotes } from './services/note-vector-backfill.service'
import { reindexAllProjectTasks } from './services/task-vector-backfill.service'
import type { AppBindings, AssemblyAnnouncementQueueMessage, QueueMessageBatchLike } from './types/bindings'
import type { AppEnv } from './types/hono'

export { ProjectNoteRoom }

const app = new Hono<{ Bindings: AppBindings }>()

app.use('/ms/membership-app/api/*', membershipAppCors())

app.get('/ms/membership-app/api/event-images/*', serveImage)

app.get('/ms/membership-app', (c) => {
  return c.json({
    service: 'membership-app-backend',
    status: 'ok',
  })
})

app.get('/ms/membership-app/health', (c) => {
  return c.json({
    service: 'membership-app-backend',
    status: 'healthy',
  })
})

app.post('/ms/membership-app/api/internal/cron', async (c) => {
  const apiKey = c.req.header('X-API-Key')?.trim()
  const expected = c.env.INTERNAL_SECRET?.trim()

  if (!expected || apiKey !== expected) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  const stats = await handleCron(c.env)
  return c.json({ ok: true, stats })
})
app.post('/ms/membership-app/api/internal/operations-jobs',async c=>{
  if(!c.env.INTERNAL_SECRET||c.req.header('X-API-Key')!==c.env.INTERNAL_SECRET)return c.json({error:'Unauthorized'},401)
  return c.json(await runOperationsJobs(c.env))
})

app.post('/ms/membership-app/api/internal/reindex-project-notes', async (c) => {
  const apiKey = c.req.header('X-API-Key')?.trim()
  const expected = c.env.INTERNAL_SECRET?.trim()

  if (!expected || apiKey !== expected) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      projectId?: string
      limit?: number
    }

    const stats = await reindexAllProjectNotes(c.env, {
      projectId: body.projectId?.trim() || undefined,
      limit: typeof body.limit === 'number' ? body.limit : undefined,
    })

    return c.json({ ok: true, stats })
  } catch (error) {
    console.error('Failed to reindex project notes', error)
    return c.json({ error: 'Could not reindex project notes.' }, 500)
  }
})

app.post('/ms/membership-app/api/internal/signup-intents', async (c) => {
  const apiKey = c.req.header('X-API-Key')?.trim()
  const expected = c.env.INTERNAL_SECRET?.trim()

  if (!expected || apiKey !== expected) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      telegramId?: string
      telegramUsername?: string | null
    }
    const telegramId = body.telegramId?.trim()
    if (!telegramId) {
      return c.json({ error: 'telegramId is required' }, 400)
    }

    const { url } = await createTelegramSignupLink(c.env, telegramId, body.telegramUsername ?? null)
    return c.json({ url })
  } catch (error) {
    if (error instanceof TelegramAlreadyLinkedError) {
      return c.json({ error: error.message, code: 'TELEGRAM_ALREADY_LINKED' }, 409)
    }

    console.error('Failed to create telegram signup intent', error)
    return c.json({ error: 'Could not create signup link.' }, 500)
  }
})

app.post('/ms/membership-app/api/internal/reindex-project-tasks', async (c) => {
  const apiKey = c.req.header('X-API-Key')?.trim()
  const expected = c.env.INTERNAL_SECRET?.trim()

  if (!expected || apiKey !== expected) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      projectId?: string
      limit?: number
    }

    const stats = await reindexAllProjectTasks(c.env, {
      projectId: body.projectId?.trim() || undefined,
      limit: typeof body.limit === 'number' ? body.limit : undefined,
    })

    return c.json({ ok: true, stats })
  } catch (error) {
    console.error('Failed to reindex project tasks', error)
    return c.json({ error: 'Could not reindex project tasks.' }, 500)
  }
})

app.get('/ms/membership-app/api/projects/:projectId/notes/ws', async (c) => {
  return handleProjectNoteWebSocket(c.req.raw, c.env, c.req.param('projectId'))
})

const publicApi = new Hono<{ Bindings: AppBindings }>()
publicApi.get('/health', c => c.json({ service: 'membership-app-backend', status: 'healthy' }))
publicApi.get('/projects/:projectId/notes/ws', async (c) => {
  return handleProjectNoteWebSocket(c.req.raw, c.env, c.req.param('projectId'))
})
publicApi.route('/', registrationRoute)
publicApi.route('/', signupRoute)
publicApi.route('/', statsRoute)
publicApi.route('/', operationsPublicRoute)
publicApi.route('/', publicFormsRoute)
publicApi.route('/', authRoute)
publicApi.route('/', partnerProfileRoute)
publicApi.route('/', vmsPublicEventsRoute)

const securedApi = new Hono<AppEnv>()
securedApi.use('*', authMiddleware)
securedApi.route('/', mobilePushRoute)
securedApi.use('*', async (c,next) => { c.header('Cache-Control','no-store'); await next() })
securedApi.route('/', securedAuthRoute)
securedApi.route('/', accountDeletionRoute)
securedApi.route('/', meRoute)
securedApi.use('*', operationsActivity)
securedApi.route('/', operationsRoute)
securedApi.route('/', engagementRoute)
securedApi.route('/', attendanceRoute)
securedApi.route('/', feedbackRoute)
securedApi.route('/', securityRoute)
// Register before /profile/:membershipNumber so "picture" is not treated as an id.
securedApi.put('/profile/picture', uploadProfilePicture)
securedApi.route('/', profileRoute)
securedApi.route('/', telegramNotificationRoute)
securedApi.route('/', vmsProjectsRoute)
securedApi.route('/', vmsPositionsRoute)
securedApi.route('/', vmsTasksRoute)
securedApi.route('/', vmsAgendaRoute)
securedApi.route('/', vmsProjectMembersRoute)
securedApi.route('/', vmsEventsRoute)
securedApi.route('/', vmsEventAnnouncementsRoute)
securedApi.route('/', vmsEventFormsRoute)
securedApi.route('/', vmsClubsRoute)
securedApi.route('/', vmsEventTicketsRoute)
securedApi.route('/', vmsEventRegistrationsRoute)
securedApi.route('/', vmsSkillsRoute)
securedApi.route('/', vmsLeaderboardRoute)
securedApi.route('/', vmsPointTransactionsRoute)
securedApi.route('/', vmsProjectNotesRoute)
securedApi.route('/', assemblyRoute)
securedApi.post('/images/upload', uploadImages)
securedApi.put('/events/:id/banner', uploadEventBanner)
securedApi.put('/clubs/:id/banner', uploadClubBanner)

app.route('/ms/membership-app/api', publicApi)
app.route('/ms/membership-app/api', securedApi)

export default {
  fetch: app.fetch,
  async scheduled(
    _event: ScheduledEvent,
    env: AppBindings,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(handleCron(env))
  },
  async queue(batch: QueueMessageBatchLike<AssemblyAnnouncementQueueMessage>, env: AppBindings) {
    await handleAssemblyAnnouncementQueue(batch, env)
  },
}
