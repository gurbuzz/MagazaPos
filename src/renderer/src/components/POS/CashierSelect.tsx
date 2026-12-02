import React, { useEffect, useRef, useState } from 'react'
import { UserRound } from 'lucide-react'
import { usePosStore } from '../../store/usePosStore'

export const CashierSelect: React.FC<{ onValidityChange: (valid: boolean) => void }> = ({ onValidityChange }) => {
  const cashierName = usePosStore(s => s.cashierName)
  const cashierId = usePosStore(s => s.cashierId)
  const update = usePosStore(s => s.updateSystemSettings)
  const [list, setList] = useState<{ configured: boolean; cashiers: { id: string; name: string }[] } | null>(null)
  const [error, setError] = useState(false)
  const revision = useRef(0)
  const load = async (signal?: AbortSignal) => {
    const current = ++revision.current
    try {
      const res = await fetch('/api/cashiers/active', { signal })
      const data = await res.json()
      if (!res.ok) throw new Error()
      if (current === revision.current) { setList(data); setError(false) }
    } catch (err: any) { if (err.name !== 'AbortError' && current === revision.current) setError(true) }
  }
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    const refresh = () => { load(controller.signal) }
    window.addEventListener('pos-cashiers-changed', refresh)
    return () => { controller.abort(); window.removeEventListener('pos-cashiers-changed', refresh) }
  }, [])
  const selected = list?.cashiers.find(c => cashierId ? c.id === cashierId : c.name === cashierName)
  useEffect(() => {
    if (selected && (selected.id !== cashierId || selected.name !== cashierName)) update({ cashierName: selected.name, cashierId: selected.id })
  }, [selected, cashierId, cashierName, update])
  useEffect(() => { onValidityChange(Boolean(list && !error && (!list.configured || selected))) }, [list, selected, error, onValidityChange])
  return <div className="space-y-1.5">
    <label className="text-xs font-semibold text-slate-500 flex gap-2 items-center" htmlFor="active-cashier"><UserRound size={15} />Kasiyer</label>
    {list?.configured ? <select id="active-cashier" value={selected?.id || ''} onChange={e => { const c = list.cashiers.find(c => c.id === e.target.value); if (c) update({ cashierName: c.name, cashierId: c.id }) }} onFocus={() => { load() }} className="border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-sm font-semibold w-full focus:outline-none focus:ring-2 focus:ring-blue-100">
      <option value="" disabled>Kasiyer seçin</option>{list.cashiers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select> : <div className="text-sm font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl">{cashierName}</div>}
    {error && <button type="button" onClick={() => { load() }} className="text-xs text-rose-700 underline">Kasiyer listesi alınamadı · Tekrar Dene</button>}
  </div>
}
