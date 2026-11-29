import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { getUserDataDir } from '../utils/paths'
import { cashierKey, cashierNames, type CashierConfig } from '../../shared/cashiers'

export class CashierError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

// Loaded once. Checkout only consults memory; disk writes happen in personnel settings.
export class CashierConfigStore {
  private cached?: CashierConfig
  constructor(private filePath: () => string, private now: () => Date = () => new Date()) {}

  private current(): CashierConfig {
    if (!this.cached) {
      const file = this.filePath()
      if (!fs.existsSync(file)) this.cached = { version: 1, revision: 0, cashiers: [] }
      else {
        try {
          const data = JSON.parse(fs.readFileSync(file, 'utf8'))
          this.validate(data)
          this.cached = data
        } catch { throw new CashierError('Personel ayarları okunamadı. Mevcut dosya korunuyor; personel yedeğini kontrol edin.', 503) }
      }
    }
    return this.cached!
  }

  read(): CashierConfig { return structuredClone(this.current()) }

  private validate(data: any): asserts data is CashierConfig {
    if (data?.version !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.cashiers) || data.cashiers.length > 250) throw new Error('Geçersiz personel dosyası.')
    const owners = new Map<string, string>(), ids = new Set<string>()
    for (const cashier of data.cashiers) {
      if (this.name(cashier?.name) !== cashier.name) throw new Error('Personel adı standart biçimde olmalıdır.')
      if (typeof cashier.id !== 'string' || !cashier.id || ids.has(cashier.id) || typeof cashier.active !== 'boolean' || (cashier.deleted !== undefined && typeof cashier.deleted !== 'boolean') || (cashier.deleted && cashier.active) || (cashier.aliases !== undefined && !Array.isArray(cashier.aliases)) || !Array.isArray(cashier.rates) || !cashier.rates.length || cashier.rates.length > 10000) throw new Error('Personel kaydı geçersiz.')
      const exactNames = new Set<string>()
      for (const name of cashierNames(cashier)) {
        if (this.name(name) !== name || exactNames.has(name)) throw new Error('Personel adı geçmişi geçersiz.')
        const key = cashierKey(name)
        if (owners.has(key) && owners.get(key) !== cashier.id) throw new Error('Personel adı başka bir kayda ait.')
        exactNames.add(name); owners.set(key, cashier.id)
      }
      ids.add(cashier.id)
      let previous = -Infinity
      for (const rate of cashier.rates) {
        const at = Date.parse(rate.effectiveFrom)
        if (typeof rate.effectiveFrom !== 'string' || !Number.isFinite(at) || new Date(at).toISOString() !== rate.effectiveFrom || at <= previous || !Number.isInteger(rate.basisPoints) || rate.basisPoints < 0 || rate.basisPoints > 10000) throw new Error('Prim geçmişi geçersiz.')
        previous = at
      }
    }
  }

  private name(value: unknown): string {
    if (typeof value !== 'string') throw new CashierError('Kasiyerin adını ve soyadını girin.')
    const name = value.normalize('NFKC').trim().replace(/\s+/g, ' ')
    if (name.length > 80 || name.split(' ').filter(word => /\p{L}/u.test(word)).length < 2 || !/^[\p{L}\p{M} .’'-]+$/u.test(name)) throw new CashierError('Ad ve soyad en az iki kelime olmalı; yalnızca harf ve ad ayırıcıları içermelidir (en fazla 80 karakter).')
    return name
  }

  private rate(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100 || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) throw new CashierError('Prim oranı 0–100 arasında, en fazla iki ondalık basamaklı olmalıdır.')
    return Math.round(value * 100)
  }

  private save(data: CashierConfig) {
    this.validate(data)
    const file = this.filePath(), temp = `${file}.${randomUUID()}.tmp`
    fs.mkdirSync(path.dirname(file), { recursive: true })
    try {
      const fd = fs.openSync(temp, 'wx', 0o600)
      try { fs.writeFileSync(fd, JSON.stringify(data, null, 2), 'utf8'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`)
      fs.renameSync(temp, file)
      this.cached = data
    } catch {
      throw new CashierError('Personel ayarları kaydedilemedi. Önceki ayarlar korunuyor.', 503)
    } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp) }
    return this.read()
  }

  change(input: any): CashierConfig {
    const data = this.read()
    if (input?.revision !== data.revision) throw new CashierError('Personel ayarları başka bir ekranda değişti. Yenileyip tekrar deneyin.', 409)
    const at = this.now().toISOString()
    if (input.action === 'add') {
      const name = this.name(input.name)
      if (data.cashiers.some(c => cashierNames(c).some(n => cashierKey(n) === cashierKey(name)))) throw new CashierError('Bu ad soyad zaten kayıtlı veya geçmişte kullanılmış. Farklı bir ad soyad girin.')
      if (data.cashiers.length >= 250) throw new CashierError('En fazla 250 personel tanımlanabilir.')
      data.cashiers.push({ id: randomUUID(), name, active: true, rates: [{ effectiveFrom: at, basisPoints: this.rate(input.ratePercent) }] })
    } else if (input.action === 'update') {
      const cashier = data.cashiers.find(c => c.id === input.id)
      if (!cashier || cashier.deleted) throw new CashierError('Personel bulunamadı.', 404)
      const name = input.name === undefined ? cashier.name : this.name(input.name)
      if (data.cashiers.some(c => c.id !== cashier.id && cashierNames(c).some(n => cashierKey(n) === cashierKey(name)))) throw new CashierError('Bu ad soyad başka bir personele ait veya geçmişte kullanılmış.')
      if (typeof input.active !== 'boolean') throw new CashierError('Personel durumu geçersiz.')
      const bps = this.rate(input.ratePercent)
      if (cashier.rates.at(-1)!.basisPoints !== bps) {
        if (at <= cashier.rates.at(-1)!.effectiveFrom) throw new CashierError('Saat geri alınmış olabilir. Prim geçmişini korumak için sistem saatini kontrol edin.')
        cashier.rates.push({ effectiveFrom: at, basisPoints: bps })
      }
      cashier.active = input.active
      if (name !== cashier.name) {
        cashier.aliases = [...new Set([...cashierNames(cashier)])].filter(n => n !== name)
        cashier.name = name
      }
    } else if (input.action === 'delete') {
      const cashier = data.cashiers.find(c => c.id === input.id && !c.deleted)
      if (!cashier) throw new CashierError('Personel bulunamadı.', 404)
      cashier.active = false
      cashier.deleted = true
    } else throw new CashierError('Personel işlemi geçersiz.')
    data.revision++
    return this.save(data)
  }

  // A separately exported personnel file accompanies the existing .db backup.
  restore(input: unknown, revision: unknown): CashierConfig {
    const existing = this.read()
    if (revision !== existing.revision) throw new CashierError('Ayarlar değişti. Yenileyip tekrar deneyin.', 409)
    try { this.validate(input) } catch { throw new CashierError('Geçerli bir personel ve prim yedeği seçin.') }
    const data = structuredClone(input)
    // A restore must not silently remove or rewrite already recorded rate history.
    for (const cashier of existing.cashiers) {
      const restored = data.cashiers.find(c => c.id === cashier.id)
      if (!restored || cashierNames(cashier).some(n => !cashierNames(restored).includes(n)) || (cashier.deleted && !restored.deleted) || cashier.rates.some((r, i) => JSON.stringify(r) !== JSON.stringify(restored.rates[i]))) throw new CashierError('Yedek mevcut personeli veya prim geçmişini değiştiriyor. Daha güncel personel yedeğini kullanın.')
    }
    data.revision = existing.revision + 1
    return this.save(data)
  }

  checkoutName(value: unknown): string {
    const config = this.current()
    if (!config.cashiers.length) return typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : 'Kasiyer 1'
    const cashier = config.cashiers.find(c => c.active && !c.deleted && c.name === value)
    if (!cashier) throw new CashierError('Satış için aktif bir kasiyer seçin. Personel listesi değişmiş olabilir.')
    return cashier.name
  }
}

export const cashierConfig = new CashierConfigStore(() => path.join(getUserDataDir(), 'data', 'cashiers.json'))
