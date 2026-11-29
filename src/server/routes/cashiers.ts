import { Router } from 'express'
import { prisma } from '../db'
import { requireAdminPinAuth } from '../utils/security'
import { cashierConfig, CashierError } from '../services/cashierConfig'
import { cashierReport } from '../services/cashierReport'
import { cashierDateRange } from '../../shared/cashiers'

export const cashiersRouter = Router()

const failure = (res: import('express').Response, error: unknown) => {
  if (!(error instanceof CashierError)) console.error('[Cashiers]', error)
  return res.status(error instanceof CashierError ? error.status : 500).json({ error: error instanceof CashierError ? error.message : 'Personel işlemi tamamlanamadı. Lütfen tekrar deneyin.' })
}

cashiersRouter.get('/active', (_req, res) => {
  try {
    const config = cashierConfig.read()
    res.json({ configured: config.cashiers.length > 0, cashiers: config.cashiers.filter(c => c.active && !c.deleted).map(c => ({ id: c.id, name: c.name })) })
  } catch (error) { failure(res, error) }
})

cashiersRouter.use(requireAdminPinAuth)
cashiersRouter.get('/settings', (_req, res) => {
  try { res.json(cashierConfig.read()) } catch (error) { failure(res, error) }
})
cashiersRouter.post('/settings', (req, res) => {
  try { res.json(cashierConfig.change(req.body)) } catch (error) { failure(res, error) }
})
cashiersRouter.get('/backup', (_req, res) => {
  try { res.attachment('magazapos-personel-prim.json').json(cashierConfig.read()) } catch (error) { failure(res, error) }
})
cashiersRouter.post('/restore', (req, res) => {
  try { res.json(cashierConfig.restore(req.body.config, req.body.revision)) } catch (error) { failure(res, error) }
})
cashiersRouter.get('/report', async (req, res) => {
  try {
    const { startDate, endDate } = req.query
    if (typeof startDate !== 'string' || typeof endDate !== 'string') throw new CashierError('Başlangıç ve bitiş tarihi seçin.')
    // Invalid ranges must fail before executing a database query.
    try { cashierDateRange(startDate, endDate) } catch (error: any) { throw new CashierError(error.message) }
    res.json(await cashierReport(prisma, cashierConfig.read(), startDate, endDate))
  } catch (error) { failure(res, error) }
})
