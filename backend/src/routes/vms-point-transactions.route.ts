import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import {
  getPointTransactionById,
  listPointTransactions,
} from '../repositories/vms-point-transactions.repository'
import {
  pointTransactionParamsSchema,
} from '../schemas/vms-point-transaction.schema'
import type { AppEnv } from '../types/hono'
import { getActorMembershipNumber } from '../utils/actor'

export const vmsPointTransactionsRoute = new Hono<AppEnv>()

vmsPointTransactionsRoute.get('/point-transactions', async (c) => {
  try {
    const membershipNumber = getActorMembershipNumber(c)
    const pointTransactions = await listPointTransactions(c.env.VMS_DB, membershipNumber)
    return c.json({ pointTransactions })
  } catch (error) {
    console.error('Failed to list point transactions', error)
    return c.json({ error: 'Could not fetch point transactions.' }, 500)
  }
})

vmsPointTransactionsRoute.get(
  '/point-transactions/:id',
  zValidator('param', pointTransactionParamsSchema),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const pointTransaction = await getPointTransactionById(c.env.VMS_DB, id)

      if (!pointTransaction) {
        return c.json({ error: 'Point transaction not found.' }, 404)
      }

      if (pointTransaction.membershipNumber !== getActorMembershipNumber(c))
        return c.json({ error: 'لا يمكنك عرض سجل نقاط عضو آخر.' }, 403)
      return c.json({ pointTransaction })
    } catch (error) {
      console.error('Failed to fetch point transaction', error)
      return c.json({ error: 'Could not fetch point transaction.' }, 500)
    }
  },
)

// Rewards are issued only by reviewed task/volunteering services. The legacy
// direct-write API must never be an alternative to that approval flow.
for (const method of ['post', 'put', 'delete'] as const) {
  vmsPointTransactionsRoute.on(method.toUpperCase(), ['/point-transactions', '/point-transactions/:id'], c =>
    c.json({ error: 'تُحتسب النقاط من العمليات المعتمدة فقط، ولا يمكن تعديل سجلها مباشرة.' }, 403))
}
