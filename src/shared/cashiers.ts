export interface CommissionRate {
  effectiveFrom: string
  basisPoints: number
}

export interface Cashier {
  id: string
  name: string
  active: boolean
  deleted?: boolean
  aliases?: string[]
  rates: CommissionRate[]
}

export interface CashierConfig {
  version: 1
  revision: number
  cashiers: Cashier[]
}

export interface CashierReportRow {
  name: string
  registered: boolean
  saleCount: number
  grossCents: number
  refundCents: number
  exchangeCents: number
  netCents: number
  commissionCents: number
  rates: number[]
  reviewCount: number
}

export interface CashierReport {
  startDate: string
  endDate: string
  elapsedMs: number
  rows: CashierReportRow[]
  days: (CashierReportRow & { date: string })[]
}

export const cashierKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR')
export const cashierNames = (cashier: Cashier) => [cashier.name, ...(cashier.aliases || [])]
export const cashierAdminHeaders = (): Record<string, string> => ({
  'X-Admin-Pin': sessionStorage.getItem('pos_admin_pin_session') || localStorage.getItem('pos_admin_pin_session') || '',
})

// Store-local reporting boundaries, independent of the operating system timezone.
export function cashierDateRange(startDate: string, endDate: string): { start: Date; end: Date } {
  const parse = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Geçerli bir başlangıç ve bitiş tarihi seçin.')
    const date = new Date(`${value}T00:00:00.000+03:00`)
    if (!Number.isFinite(date.getTime()) || new Date(date.getTime() + 10800000).toISOString().slice(0, 10) !== value) throw new Error('Tarih geçersiz.')
    return date
  }
  const start = parse(startDate), last = parse(endDate)
  const end = new Date(last.getTime() + 86400000)
  if (start >= end || end.getTime() - start.getTime() > 366 * 86400000) throw new Error('Tarih aralığı en fazla 366 gün olabilir; başlangıç bitişten sonra olamaz.')
  return { start, end }
}

export const istanbulDate = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(date)
export const cashierMoney = (cents: number) => (cents / 100).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })
