import { Prisma, type PrismaClient } from '@prisma/client'
import { cashierDateRange, cashierNames, type CashierConfig, type CashierReport, type CashierReportRow } from '../../shared/cashiers'

// One read-only SQL statement. Only daily totals leave SQLite, never products,
// cart lines or the paginated sales list. There is no work on the checkout path.
export async function cashierReport(db: PrismaClient, config: CashierConfig, startDate: string, endDate: string): Promise<CashierReport> {
  const { start, end } = cashierDateRange(startDate, endDate)
  const started = performance.now()
  const identities = JSON.stringify(config.cashiers.flatMap(c => cashierNames(c).map(name => ({ name, displayName: c.name }))))
  const rates = JSON.stringify(config.cashiers.flatMap(c => cashierNames(c).flatMap(name => c.rates.map(r => ({ name, at: Date.parse(r.effectiveFrom), bps: r.basisPoints })))))
  const results = await db.$queryRaw<{
    name: string; date: string; rate: number; saleCount: bigint; grossCents: bigint;
    refundCents: bigint; exchangeCents: bigint; commissionCents: bigint; reviewCount: bigint
  }[]>(Prisma.sql`
    WITH identities AS (
      SELECT json_extract(value, '$.name') AS name, json_extract(value, '$.displayName') AS displayName FROM json_each(${identities})
    ), rate_history AS (
      SELECT json_extract(value, '$.name') AS name, json_extract(value, '$.at') AS at,
             json_extract(value, '$.bps') AS bps FROM json_each(${rates})
    ), period_sales AS (
      SELECT id, createdAt, CASE WHEN json_valid(paymentType) THEN paymentType ELSE '{}' END AS paymentType FROM Sale
      WHERE status != 'CANCELLED' AND createdAt >= ${start} AND createdAt < ${end}
    ), period_refunds AS (
      SELECT r.saleId FROM SaleReturn r JOIN Sale s ON s.id = r.saleId
      WHERE s.status != 'CANCELLED' AND (r.source != 'EXCHANGE' OR r.needsReview)
        AND r.createdAt >= ${start} AND r.createdAt < ${end}
    ), affected AS (
      SELECT id FROM period_sales
      UNION SELECT saleId FROM period_refunds
      UNION SELECT json_extract(paymentType, '$.exchange.saleId') FROM period_sales
        WHERE json_extract(paymentType, '$.exchange.credit') > 0
    ), bases AS (
      SELECT s.id, COALESCE(i.displayName, s.cashierName) AS name, s.createdAt,
        CAST(ROUND(s.totalAmount * 100) AS INTEGER) +
          CASE WHEN json_valid(s.paymentType) THEN CAST(ROUND(COALESCE(json_extract(s.paymentType, '$.exchange.credit'), 0) * 100) AS INTEGER) ELSE 0 END AS base,
        COALESCE((SELECT bps FROM rate_history h WHERE h.name = s.cashierName AND h.at <= s.createdAt ORDER BY h.at DESC LIMIT 1), 0) AS rate
      FROM Sale s LEFT JOIN identities i ON i.name = s.cashierName
      WHERE s.status != 'CANCELLED' AND s.id IN (SELECT id FROM affected)
    ), deductions AS (
      SELECT r.id, r.saleId, r.createdAt, r.amountCents AS amount, 'REFUND' AS kind, r.needsReview
      FROM SaleReturn r JOIN bases b ON b.id = r.saleId
      WHERE r.source != 'EXCHANGE' AND r.createdAt < ${end}
      UNION ALL
      SELECT 'exchange-' || s.id, b.id, s.createdAt,
        CAST(ROUND(CASE WHEN json_valid(s.paymentType) THEN json_extract(s.paymentType, '$.exchange.credit') ELSE 0 END * 100) AS INTEGER), 'EXCHANGE', 0
      FROM Sale s JOIN bases b ON CASE WHEN json_valid(s.paymentType) THEN json_extract(s.paymentType, '$.exchange.saleId') END = b.id
      WHERE s.status != 'CANCELLED' AND s.createdAt < ${end}
        AND CASE WHEN json_valid(s.paymentType) THEN json_extract(s.paymentType, '$.exchange.credit') ELSE 0 END > 0
    ), running AS (
      SELECT *, SUM(amount) OVER (PARTITION BY saleId ORDER BY createdAt, id ROWS UNBOUNDED PRECEDING) AS cumulative
      FROM deductions
    ), events AS (
      SELECT b.name, b.createdAt AS at, b.rate, 1 AS saleCount, b.base AS grossCents,
        0 AS refundCents, 0 AS exchangeCents,
        CAST(ROUND(b.base * b.rate / 10000.0) AS INTEGER) AS commissionCents, 0 AS reviewCount
      FROM bases b JOIN period_sales p ON p.id = b.id
      UNION ALL
      SELECT b.name, r.createdAt, b.rate, 0, 0,
        CASE WHEN r.kind = 'REFUND' THEN r.amount ELSE 0 END,
        CASE WHEN r.kind = 'EXCHANGE' THEN r.amount ELSE 0 END,
        -(CAST(ROUND(MIN(b.base, r.cumulative) * b.rate / 10000.0) AS INTEGER)
          - CAST(ROUND(MIN(b.base, r.cumulative - r.amount) * b.rate / 10000.0) AS INTEGER)),
        CASE WHEN r.needsReview THEN 1 ELSE 0 END
      FROM running r JOIN bases b ON b.id = r.saleId
      WHERE r.createdAt >= ${start} AND r.createdAt < ${end}
      UNION ALL
      SELECT b.name, r.createdAt, b.rate, 0, 0, 0, 0, 0, 1
      FROM SaleReturn r JOIN bases b ON b.id = r.saleId
      WHERE r.source = 'EXCHANGE' AND r.needsReview AND r.createdAt >= ${start} AND r.createdAt < ${end}
    )
    SELECT name, date(at / 1000, 'unixepoch', '+3 hours') AS date, rate,
      SUM(saleCount) AS saleCount, SUM(grossCents) AS grossCents,
      SUM(refundCents) AS refundCents, SUM(exchangeCents) AS exchangeCents,
      SUM(commissionCents) AS commissionCents, SUM(reviewCount) AS reviewCount
    FROM events GROUP BY name, date, rate ORDER BY date, name
  `)
  const registered = new Set(config.cashiers.map(c => c.name))
  const row = (name: string): CashierReportRow => ({ name, registered: registered.has(name), saleCount: 0, grossCents: 0, refundCents: 0, exchangeCents: 0, netCents: 0, commissionCents: 0, rates: [], reviewCount: 0 })
  const totals = new Map<string, CashierReportRow>()
  const days = new Map<string, CashierReportRow & { date: string }>()
  for (const record of results) {
    const dailyKey = JSON.stringify([record.date, record.name])
    if (!totals.has(record.name)) totals.set(record.name, row(record.name))
    if (!days.has(dailyKey)) days.set(dailyKey, { ...row(record.name), date: record.date })
    for (const target of [totals.get(record.name)!, days.get(dailyKey)!]) {
      for (const key of ['saleCount', 'grossCents', 'refundCents', 'exchangeCents', 'commissionCents', 'reviewCount'] as const) target[key] += Number(record[key])
      const rate = Number(record.rate)
      if (!target.rates.includes(rate)) target.rates.push(rate)
      target.netCents = target.grossCents - target.refundCents - target.exchangeCents
    }
  }
  return { startDate, endDate, elapsedMs: Math.round(performance.now() - started), rows: [...totals.values()].sort((a, b) => b.netCents - a.netCents), days: [...days.values()] }
}
