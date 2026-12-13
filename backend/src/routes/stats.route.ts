import { Hono } from 'hono'
import { getMemberStats } from '../repositories/stats.repository'
import type { AppBindings } from '../types/bindings'

export const statsRoute = new Hono<{ Bindings: AppBindings }>()

statsRoute.get('/stats', async (c) => {
  try {
    const stats = await getMemberStats(c.env.VMS_LOGS_DB, c.env.MEMBERS_DB, c.env.MEMBERSHIP_NUMBER_PREFIX)

    const volunteering = await c.env.VMS_DB.prepare(`WITH approved AS (
      SELECT membership_number,minutes FROM ops_hours WHERE status='approved'
      UNION ALL
      SELECT r.membership_number,r.minutes FROM task_completion_reports r JOIN tasks t ON t.id=r.task_id
      WHERE r.status='approved' AND t.approved_by IS NOT NULL AND t.status IN ('completed','archived')
      UNION ALL
      SELECT 'anonymous:'||contributor_key,minutes FROM anonymous_volunteer_hours
    ) SELECT COUNT(DISTINCT membership_number) volunteers,COALESCE(SUM(minutes),0)/60.0 hours,
      (SELECT COUNT(DISTINCT m.membership_number) FROM project_members m JOIN projects p ON p.id=m.project_id WHERE p.status='active') participants,
      (SELECT COUNT(*) FROM events WHERE status='public') events FROM approved`).bind().first()
    c.header('Cache-Control', 'public, max-age=60')
    return c.json({
      volunteering,
      overview: {
        totalMembers: stats.totalMembers,
        cycleGrowthPercentage: stats.cycleGrowthPercentage,
        telegramActive: stats.telegramActive,
        newMembers: stats.newMembers,
        countriesCount: stats.countriesCount,
        universitiesCount: stats.universitiesCount,
      },
      genderDistribution: {
        maleCount: stats.maleCount,
        femaleCount: stats.femaleCount,
        malePercentage: stats.malePercentage,
        femalePercentage: stats.femalePercentage,
      },
      ageDistribution: stats.ageDistribution,
    })
  } catch (error) {
    console.error('Failed to fetch membership stats', error)
    return c.json({ error: 'Could not fetch membership stats.' }, 500)
  }
})
