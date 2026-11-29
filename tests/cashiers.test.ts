import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { PrismaClient } from '@prisma/client'
import { CashierConfigStore } from '../src/server/services/cashierConfig'
import { cashierReport } from '../src/server/services/cashierReport'
import { cashierDateRange } from '../src/shared/cashiers'
import { generateReceiptHtml, normalizeSaleToReceiptData } from '../src/renderer/src/utils/printReceipt'
import { generateEscposReceipt } from '../src/renderer/src/utils/escposReceipt'

test('personnel, dated commission, refunds, exchanges and API against an isolated unchanged schema', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magazapos-cashiers-'))
  process.env.MAGAZAPOS_USER_DATA = dir
  const dbPath = path.join(dir, 'magazapos.db')
  const db = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } })
  let server: import('node:http').Server | undefined, runtimeDb: PrismaClient | undefined
  fs.mkdirSync(path.join(dir, 'data'))
  fs.writeFileSync(path.join(dir, 'data', 'security.json'), JSON.stringify({ pin: '4321', adminPin: '654321' }))
  const configPath = path.join(dir, 'data', 'cashiers.json')
  let now = new Date('2026-01-01T00:00:00+03:00')
  const store = new CashierConfigStore(() => configPath, () => now)
  try {
    const schemaPath = path.join(dir, 'schema.prisma')
    fs.copyFileSync('prisma/schema.prisma', schemaPath)
    const sql = execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', schemaPath, '--script'], { encoding: 'utf8' })
    for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await db.$executeRawUnsafe(statement)
    const schemaSnapshot = () => db.$queryRawUnsafe("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
    const originalSchema = await schemaSnapshot()

    await t.test('personnel settings are persistent, versioned and cannot overwrite history', () => {
      assert.equal(store.checkoutName('Kasiyer 1'), 'Kasiyer 1')
      assert.equal(fs.existsSync(configPath), false, 'Reading/checkout must never write configuration')
      store.change({ action: 'add', revision: 0, name: '  Ahmet   Yılmaz ', ratePercent: 2 })
      assert.throws(() => store.change({ action: 'add', revision: 1, name: 'AHMET YILMAZ', ratePercent: 2 }), /zaten kayıtlı/)
      assert.throws(() => store.change({ action: 'add', revision: 1, name: 'Tek', ratePercent: 2 }))
      assert.throws(() => store.change({ action: 'add', revision: 1, name: 'A B', ratePercent: 2.001 }))
      assert.throws(() => store.change({ action: 'add', revision: 0, name: 'Ayşe Demir', ratePercent: 3 }), /başka bir ekranda/)
      store.change({ action: 'add', revision: 1, name: 'Ayşe Demir', ratePercent: 3 })
      store.change({ action: 'add', revision: 2, name: 'Kuruş Test', ratePercent: 50 })
      const initial = store.read()
      now = new Date('2026-01-15T00:00:00+03:00')
      store.change({ action: 'update', revision: 3, id: initial.cashiers[0].id, active: true, ratePercent: 4 })
      const current = store.read()
      assert.deepEqual(current.cashiers[0].rates.map(r => r.basisPoints), [200, 400])
      assert.deepEqual(new CashierConfigStore(() => configPath).read(), current)
      assert.ok(fs.existsSync(`${configPath}.bak`))
      assert.throws(() => store.checkoutName('Kasiyer 1'), /aktif bir kasiyer/)
      assert.equal(store.checkoutName('Ahmet Yılmaz'), 'Ahmet Yılmaz')
      assert.throws(() => store.restore(initial, current.revision), /prim geçmişini/)
      const cloned = store.read(); cloned.cashiers[0].rates[0].basisPoints = 999
      assert.equal(store.read().cashiers[0].rates[0].basisPoints, 200)
      const corruptPath = path.join(dir, 'corrupt.json'); fs.writeFileSync(corruptPath, 'broken')
      assert.throws(() => new CashierConfigStore(() => corruptPath).read(), /okunamadı/)
      assert.equal(fs.readFileSync(corruptPath, 'utf8'), 'broken')
    })

    const sale = async (id: string, name: string, amount: number, at: string, pay: any = { cash: amount, card: 0 }, status = 'COMPLETED') => db.sale.create({ data: { id, receiptNo: id, cashierName: name, totalAmount: amount, paymentType: typeof pay === 'string' ? pay : JSON.stringify(pay), createdAt: new Date(at), status } })
    const refund = (id: string, saleId: string, amountCents: number, at: string, source = 'RECORDED', needsReview = false) => db.saleReturn.create({ data: { id, saleId, amountCents, cashCents: amountCents, cardCents: 0, voucherCents: 0, createdAt: new Date(at), items: '[]', source, needsReview } })
    await sale('original', 'Ahmet Yılmaz', 900, '2026-01-10T12:00:00+03:00')
    await sale('new-rate', 'Ahmet Yılmaz', 1000, '2026-01-20T12:00:00+03:00', { giftVoucher: { amount: 1000 } })
    await sale('legacy', 'Kasiyer 1', 50, '2026-01-20T12:00:00+03:00', 'CASH')
    await sale('cancelled', 'Ahmet Yılmaz', 90000, '2026-01-20T12:00:00+03:00', 'CASH', 'CANCELLED')
    await sale('before-enrolment', 'Ayşe Demir', 10, '2025-12-31T23:00:00+03:00')
    await sale('replacement', 'Ayşe Demir', 100, '2026-01-22T12:00:00+03:00', { cash: 100, exchange: { saleId: 'original', credit: 300 } })
    await refund('exchange-log', 'original', 0, '2026-01-22T12:00:00+03:00', 'EXCHANGE')
    await refund('feb-refund', 'original', 10000, '2026-02-02T12:00:00+03:00')
    await refund('feb-replacement-refund', 'replacement', 40000, '2026-02-03T12:00:00+03:00')
    await sale('rounding', 'Kuruş Test', 0.03, '2026-01-31T23:59:59.999+03:00')
    await refund('round-1', 'rounding', 1, '2026-02-01T00:00:00+03:00')
    await refund('round-2', 'rounding', 1, '2026-02-02T00:00:00+03:00')
    await refund('round-3', 'rounding', 1, '2026-02-03T00:00:00+03:00')

    await t.test('daily/monthly totals include all sales, historical rates, exchange credit and unregistered legacy names', async () => {
      const january = await cashierReport(db, store.read(), '2026-01-01', '2026-01-31')
      const ahmet = january.rows.find(r => r.name === 'Ahmet Yılmaz')!
      assert.deepEqual([ahmet.saleCount, ahmet.grossCents, ahmet.exchangeCents, ahmet.netCents, ahmet.commissionCents], [2, 190000, 30000, 160000, 5200])
      assert.deepEqual(ahmet.rates.sort(), [200, 400])
      const ayse = january.rows.find(r => r.name === 'Ayşe Demir')!
      assert.deepEqual([ayse.grossCents, ayse.netCents, ayse.commissionCents], [40000, 40000, 1200])
      assert.equal(january.rows.find(r => r.name === 'Kasiyer 1')!.registered, false)
      assert.equal(january.rows.find(r => r.name === 'Kasiyer 1')!.commissionCents, 0)
      assert.equal(january.rows.find(r => r.name === 'Kuruş Test')!.commissionCents, 2)
      for (const row of january.rows) {
        assert.equal(january.days.filter(d => d.name === row.name).reduce((sum, d) => sum + d.commissionCents, 0), row.commissionCents)
      }
      const before = await cashierReport(db, store.read(), '2025-12-31', '2025-12-31')
      assert.equal(before.rows[0].grossCents, 1000)
      assert.equal(before.rows[0].commissionCents, 0, 'Enrolment must not create retroactive commission')
    })
    await t.test('later-month refunds use the original cashier/rate and partial rounding reverses exactly', async () => {
      const february = await cashierReport(db, store.read(), '2026-02-01', '2026-02-28')
      const ahmet = february.rows.find(r => r.name === 'Ahmet Yılmaz')!
      assert.deepEqual([ahmet.saleCount, ahmet.netCents, ahmet.commissionCents], [0, -10000, -200])
      const ayse = february.rows.find(r => r.name === 'Ayşe Demir')!
      assert.deepEqual([ayse.netCents, ayse.commissionCents], [-40000, -1200])
      const small = february.rows.find(r => r.name === 'Kuruş Test')!
      assert.equal(small.commissionCents, -2)
      assert.deepEqual(february.days.filter(r => r.name === 'Kuruş Test').map(r => r.commissionCents), [-1, 0, -1])
      assert.deepEqual((await cashierReport(db, store.read(), '2026-03-01', '2026-03-01')).rows, [])
    })
    await t.test('Türkiye date boundaries and invalid/unbounded ranges', () => {
      const range = cashierDateRange('2026-01-31', '2026-01-31')
      assert.equal(range.start.toISOString(), '2026-01-30T21:00:00.000Z')
      assert.equal(range.end.toISOString(), '2026-01-31T21:00:00.000Z')
      for (const values of [['2026-02-30', '2026-03-01'], ['2026-01-02', '2026-01-01'], ['2020-01-01', '2026-01-01'], ['bad', '2026-01-01']]) assert.throws(() => cashierDateRange(...values as [string, string]))
    })
    await t.test('ambiguous old exchange records remain visible for review without inventing money', async () => {
      await refund('uncertain-old-exchange', 'original', 0, '2026-03-02T12:00:00+03:00', 'EXCHANGE', true)
      const report = await cashierReport(db, store.read(), '2026-03-02', '2026-03-02')
      assert.equal(report.rows[0].reviewCount, 1)
      assert.equal(report.rows[0].commissionCents, 0)
      assert.equal(report.rows[0].netCents, 0)
    })

    await db.product.create({ data: { id: 'product', code: 'TEST', name: 'Test' } })
    await db.productVariant.create({ data: { id: 'variant', productId: 'product', sku: 'TEST', barcode: '12345', attributes: '{}', salePrice: 100, stockQuantity: 100 } })
    assert.deepEqual(await schemaSnapshot(), originalSchema, 'Personnel settings and reporting must never alter the schema')
    const runtime = await import('../src/server/db'); runtimeDb = runtime.prisma; await runtime.databaseReady
    // The existing app startup independently creates its standard performance indexes.
    const initializedSchema = await schemaSnapshot()
    const { cashiersRouter } = await import('../src/server/routes/cashiers')
    const { salesRouter } = await import('../src/server/routes/sales')
    const { productRouter } = await import('../src/server/routes/products')
    const express = (await import('express')).default
    const app = express(); app.use(express.json()); app.use('/cashiers', cashiersRouter); app.use('/sales', salesRouter); app.use('/products', productRouter)
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening')
    const base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`
    const request = async (url: string, body?: unknown, admin = true) => {
      const response = await fetch(base + url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(admin ? { 'X-Admin-Pin': '654321' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
      return { status: response.status, data: await response.json() as any }
    }
    await t.test('actual routes protect personnel/rates/reports and reject inactive or unknown cashiers before stock changes', async () => {
      for (const url of ['/cashiers/settings', '/cashiers/backup', '/cashiers/report?startDate=2026-01-01&endDate=2026-01-31']) assert.equal((await request(url, undefined, false)).status, 401)
      const active = await request('/cashiers/active', undefined, false)
      assert.equal(active.status, 200); assert.equal(active.data.configured, true)
      assert.equal('rates' in active.data.cashiers[0], false)
      assert.equal((await request('/cashiers/report?startDate=bad&endDate=bad')).status, 400)
      assert.equal((await request('/cashiers/report?startDate=2026-01-01&endDate=2026-01-31')).status, 200)
      const payload = { items: [{ variantId: 'variant', quantity: 1, unitPrice: 100, totalPrice: 100 }], totalAmount: 100, discountAmount: 0, paymentType: { cash: 100, card: 0 } }
      assert.equal((await request('/sales', { ...payload, cashierName: 'Unknown Cashier' })).status, 400)
      assert.equal((await db.productVariant.findUnique({ where: { id: 'variant' } }))!.stockQuantity, 100)
      const completed = await request('/sales', { ...payload, cashierName: 'Ahmet Yılmaz' })
      assert.equal(completed.status, 201, JSON.stringify(completed.data))
      assert.equal(completed.data.cashierName, 'Ahmet Yılmaz')
      const receipt = normalizeSaleToReceiptData(completed.data, { cashierName: 'Different Cashier', storeName: 'Test', vatRate: 10 })
      assert.equal(receipt.cashierName, 'Ahmet Yılmaz', 'Reprints must use the saved cashier, regardless of the current selection')
      assert.ok(generateReceiptHtml(receipt).includes('Ahmet Yılmaz'))
      assert.ok(Buffer.from(generateEscposReceipt(receipt)).toString('latin1').includes('Ahmet Yilmaz'))
      let settings = (await request('/cashiers/settings')).data
      const person = settings.cashiers[0]
      const disabled = await request('/cashiers/settings', { revision: settings.revision, action: 'update', id: person.id, active: false, ratePercent: 4 })
      assert.equal(disabled.status, 200)
      assert.equal((await request('/sales', { ...payload, cashierName: person.name })).status, 400)
      assert.equal((await db.productVariant.findUnique({ where: { id: 'variant' } }))!.stockQuantity, 99)
      settings = disabled.data
      assert.equal((await request('/cashiers/settings', { revision: settings.revision, action: 'update', id: person.id, active: true, ratePercent: 4 })).status, 200)
      const backup = await request('/cashiers/backup')
      assert.equal(backup.status, 200)
      assert.equal((await request('/cashiers/restore', { config: backup.data, revision: backup.data.revision })).status, 200)
    })

    await t.test('50,000 sales are aggregated in SQLite with bounded output and no schema changes', async () => {
      await db.$executeRawUnsafe(`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x < 50000)
        INSERT INTO Sale (id, receiptNo, totalAmount, discountAmount, paymentType, cashierName, status, createdAt)
        SELECT 'perf-'||x, 'PERF-'||x, 100, 0, '{"cash":100}', 'Ahmet Yılmaz', 'COMPLETED', ${new Date('2026-01-05T12:00:00+03:00').getTime()} FROM n`)
      const before = await db.sale.count()
      const report = await cashierReport(db, store.read(), '2026-01-01', '2026-01-31')
      assert.equal(report.rows.find(r => r.name === 'Ahmet Yılmaz')!.saleCount, 50002)
      assert.ok(report.days.length < 20, 'Response contains daily totals, not 50,000 individual records')
      console.log(`Cashier report: ${before} receipts, ${report.elapsedMs} ms, ${report.days.length} daily rows`)
      assert.equal(await db.sale.count(), before)
      assert.deepEqual(await schemaSnapshot(), initializedSchema, 'No personnel tables, columns or indexes may be added')
    })

    await t.test('renaming and hiding personnel preserve old receipt names, commission rates and later refunds', async () => {
      let config = (await request('/cashiers/settings')).data
      const person = config.cashiers.find((c: any) => c.name === 'Ayşe Demir')
      const renamed = await request('/cashiers/settings', { revision: config.revision, action: 'update', id: person.id, name: 'Ayşe Kaya', active: true, ratePercent: 3 })
      assert.equal(renamed.status, 200)
      config = renamed.data
      const updated = config.cashiers.find((c: any) => c.id === person.id)
      assert.deepEqual(updated.aliases, ['Ayşe Demir'])
      assert.deepEqual(updated.rates, person.rates, 'Name edits must never create or rewrite commission rates')
      const row = (await cashierReport(db, config, '2026-01-01', '2026-01-31')).rows.find(r => r.name === 'Ayşe Kaya')!
      assert.deepEqual([row.netCents, row.commissionCents, row.saleCount], [40000, 1200, 1])
      const returned = (await cashierReport(db, config, '2026-02-01', '2026-02-28')).rows.find(r => r.name === 'Ayşe Kaya')!
      assert.deepEqual([returned.netCents, returned.commissionCents], [-40000, -1200])
      assert.equal((await db.sale.findUnique({ where: { id: 'replacement' } }))!.cashierName, 'Ayşe Demir', 'Old receipts must retain their original printed name')
      const again = await request('/cashiers/settings', { revision: config.revision, action: 'update', id: person.id, name: 'Ayşe Yıldız', active: true, ratePercent: 3 })
      assert.equal(again.status, 200); config = again.data
      assert.deepEqual(config.cashiers.find((c: any) => c.id === person.id).aliases, ['Ayşe Kaya', 'Ayşe Demir'])
      const payload = { items: [{ variantId: 'variant', quantity: 1, unitPrice: 100, totalPrice: 100 }], totalAmount: 100, discountAmount: 0, paymentType: { cash: 100, card: 0 } }
      assert.equal((await request('/sales', { ...payload, cashierName: 'Ayşe Demir' })).status, 400)
      const newSale = await request('/sales', { ...payload, cashierName: 'Ayşe Yıldız' })
      assert.equal(newSale.status, 201)
      assert.equal(newSale.data.cashierName, 'Ayşe Yıldız')
      const beforeDelete = config
      const removed = await request('/cashiers/settings', { revision: config.revision, action: 'delete', id: person.id })
      assert.equal(removed.status, 200); config = removed.data
      assert.equal(config.cashiers.find((c: any) => c.id === person.id).deleted, true)
      assert.equal((await request('/cashiers/active', undefined, false)).data.cashiers.some((c: any) => c.id === person.id), false)
      assert.equal((await request('/sales', { ...payload, cashierName: 'Ayşe Yıldız' })).status, 400)
      for (const name of ['Ayşe Demir', 'Ayşe Kaya', 'Ayşe Yıldız']) assert.equal((await request('/cashiers/settings', { action: 'add', revision: config.revision, name, ratePercent: 3 })).status, 400, 'Historical names must remain reserved')
      assert.equal((await request('/cashiers/restore', { revision: config.revision, config: beforeDelete })).status, 400, 'Restoring an older file must not accidentally show deleted personnel again')
      const historical = (await cashierReport(db, config, '2026-01-01', '2026-01-31')).rows.find(r => r.name === 'Ayşe Yıldız')!
      assert.deepEqual([historical.netCents, historical.commissionCents], [40000, 1200])
      assert.deepEqual(await schemaSnapshot(), initializedSchema)
    })

    await t.test('checkout search only returns matching variants and has a hard 30-result limit', async () => {
      assert.deepEqual((await request('/products/search?q=')).data, [])
      assert.deepEqual((await request('/products/search?q=T')).data, [])
      assert.equal((await request('/products/search?q=' + 'a'.repeat(101))).status, 400)
      const found = await request('/products/search?q=12345')
      assert.equal(found.status, 200)
      assert.equal(found.data[0].id, 'variant')
      assert.equal(typeof found.data[0].attributes, 'object')
      await db.$transaction(Array.from({ length: 35 }, (_, i) => db.productVariant.create({ data: { id: `lookup-${i}`, productId: 'product', sku: `SEARCH-${i}`, barcode: `SEARCH-${i}`, attributes: '{}', salePrice: 100, stockQuantity: 1 } })))
      const limited = await request('/products/search?q=SEARCH')
      assert.equal(limited.status, 200)
      assert.equal(limited.data.length, 30)
      assert.ok(limited.data.every((v: any) => v.sku.startsWith('SEARCH-')))
      assert.deepEqual((await request('/products/search?q=does-not-exist')).data, [])
    })
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    await runtimeDb?.$disconnect(); await db.$disconnect()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
