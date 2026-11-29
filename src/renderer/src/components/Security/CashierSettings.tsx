import React, { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Plus, Trash2, UserRound } from 'lucide-react'
import { cashierAdminHeaders, type Cashier, type CashierConfig } from '../../../../shared/cashiers'
import { usePosStore } from '../../store/usePosStore'

export const CASHIERS_CHANGED = 'pos-cashiers-changed'
const field = 'h-10 border border-slate-200 rounded-xl px-3 text-sm bg-white w-full focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 disabled:opacity-50'

function CashierRow({ cashier, busy, save }: { cashier: Cashier; busy: boolean; save: (data: object) => Promise<void> }) {
  const [name, setName] = useState(cashier.name)
  const [rate, setRate] = useState(String(cashier.rates.at(-1)!.basisPoints / 100))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const changed = name.trim() !== cashier.name || Number(rate) !== cashier.rates.at(-1)!.basisPoints / 100
  const update = () => save({ action: 'update', id: cashier.id, name, active: cashier.active, ratePercent: Number(rate) })
  return <div className="grid grid-cols-[minmax(0,1fr)_84px] sm:grid-cols-[minmax(0,1fr)_92px_220px] gap-3 items-center px-4 py-3 border-b border-slate-100 last:border-0">
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0"><UserRound size={17} /></div>
      <input aria-label={`${cashier.name} ad soyad`} disabled={busy} maxLength={80} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (changed && rate.trim()) update() } }} className={`${field} font-semibold`} />
    </div>
    <div className="relative"><span className="absolute left-3 top-3 text-xs text-slate-400">%</span><input aria-label={`${cashier.name} prim oranı`} type="number" min="0" max="100" step="0.01" disabled={busy} value={rate} onChange={e => setRate(e.target.value)} className={`${field} pl-7 tabular-nums`} /></div>
    <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-2">
      {confirmDelete ? <><span className="text-xs text-slate-500 mr-auto">Listeden kaldırılsın mı?</span><button type="button" disabled={busy} onClick={() => save({ action: 'delete', id: cashier.id })} className="text-xs font-semibold bg-rose-600 text-white px-3 py-2 rounded-lg">Sil</button><button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className="text-xs px-2 py-2 text-slate-500">Vazgeç</button></> : <>
        <button type="button" disabled={busy} onClick={() => save({ action: 'update', id: cashier.id, active: !cashier.active, ratePercent: cashier.rates.at(-1)!.basisPoints / 100 })} className={`text-xs px-3 py-2 rounded-lg font-medium ${cashier.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{cashier.active ? 'Aktif' : 'Pasif'}</button>
        <button type="button" disabled={busy || !changed || !rate.trim() || !name.trim()} onClick={update} className="text-xs font-semibold bg-blue-700 text-white px-3 py-2 rounded-lg disabled:opacity-30">Kaydet</button>
        <button type="button" disabled={busy} aria-label={`${cashier.name} sil`} title="Personeli listeden kaldır" onClick={() => setConfirmDelete(true)} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 size={17} /></button>
      </>}
    </div>
  </div>
}

export const CashierSettings: React.FC = () => {
  const [config, setConfig] = useState<CashierConfig | null>(null)
  const [name, setName] = useState(''), [rate, setRate] = useState('0')
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), [error, setError] = useState('')
  const inFlight = useRef(false)
  const load = async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/cashiers/settings', { headers: cashierAdminHeaders(), signal })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setConfig(data)
    } catch (err: any) { if (err.name !== 'AbortError') setError(err.message || 'Personel listesi alınamadı.') }
  }
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort() }, [])

  const save = async (changes: any) => {
    if (!config || inFlight.current) return
    inFlight.current = true; setBusy(true); setError(''); setSaved(false)
    try {
      const res = await fetch('/api/cashiers/settings', { method: 'POST', headers: { ...cashierAdminHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ...changes, revision: config.revision }) })
      const data: CashierConfig & { error?: string } = await res.json()
      if (!res.ok) { if (res.status === 409) await load(); throw new Error(data.error) }
      const store = usePosStore.getState()
      const selected = config.cashiers.find(c => store.cashierId ? c.id === store.cashierId : c.name === store.cashierName)
      const current = data.cashiers.find(c => c.id === selected?.id)
      if (current && current.active && !current.deleted) store.updateSystemSettings({ cashierName: current.name, cashierId: current.id })
      if (changes.action === 'add') {
        setName(''); setRate('0')
        if (!config.cashiers.length) store.updateSystemSettings({ cashierName: data.cashiers[0].name, cashierId: data.cashiers[0].id })
      }
      setConfig(data); setSaved(true)
      window.dispatchEvent(new Event(CASHIERS_CHANGED))
    } catch (err: any) { setError(err.message || 'Ayarlar kaydedilemedi.') }
    finally { inFlight.current = false; setBusy(false) }
  }
  const visible = config?.cashiers.filter(c => !c.deleted) || []
  const add = () => { if (name.trim() && rate.trim()) save({ action: 'add', name, ratePercent: Number(rate) }) }
  return <section className="space-y-5" aria-label="Personel ve Prim Ayarları">
    <div className="flex items-center justify-between"><div className="flex items-center gap-3"><h3 className="text-lg font-bold text-slate-900">Personel ve Prim</h3><span className="text-xs rounded-full bg-slate-100 px-2.5 py-1 text-slate-500">{visible.length} personel</span></div>{busy ? <Loader2 size={18} className="animate-spin text-blue-700" /> : saved && <span role="status" className="text-xs text-emerald-700 flex gap-1 items-center"><Check size={15} />Kaydedildi</span>}</div>
    <div className="grid grid-cols-[minmax(0,1fr)_84px] sm:grid-cols-[minmax(0,1fr)_92px_220px] gap-3 items-end bg-blue-50/70 border border-blue-100 rounded-2xl p-4">
      <label className="text-xs font-medium text-slate-500">Ad soyad<input disabled={busy || !config} maxLength={80} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} placeholder="Yeni personel" className={`${field} mt-1.5`} /></label>
      <label className="text-xs font-medium text-slate-500">Prim (%)<input disabled={busy || !config} type="number" min="0" max="100" step="0.01" value={rate} onChange={e => setRate(e.target.value)} className={`${field} mt-1.5`} /></label>
      <button type="button" disabled={busy || !config || !name.trim() || !rate.trim()} onClick={add} className="col-span-2 sm:col-span-1 flex gap-2 justify-center items-center h-10 bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-40"><Plus size={17} />Personel Ekle</button>
    </div>
    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
      <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_92px_220px] gap-3 px-4 py-2.5 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><span>Personel</span><span>Prim (%)</span><span className="text-right">İşlemler</span></div>
      {visible.map(c => <CashierRow key={`${c.id}-${config!.revision}`} cashier={c} busy={busy} save={save} />)}
      {config && !visible.length && <p className="text-sm text-slate-400 text-center py-12">Henüz personel eklenmedi.</p>}
    </div>
    {error && <div role="alert" className="text-sm text-rose-700 bg-rose-50 rounded-xl p-3">{error}{!config && <button type="button" onClick={() => { setError(''); load() }} className="ml-3 underline">Tekrar Dene</button>}</div>}
  </section>
}
