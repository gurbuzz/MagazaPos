import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Plus, Search, X } from 'lucide-react'
import { usePosStore } from '../../store/usePosStore'

export default function ProductSearchModal({ onClose }: { onClose: () => void }) {
  const [term, setTerm] = useState(''), [results, setResults] = useState<any[]>([])
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const hidePrices = usePosStore(s => s.isStockOnlyMode)
  const add = usePosStore(s => s.addToCart)
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  useEffect(() => {
    setResults([]); setError(''); setBusy(false)
    if (term.trim().length < 2) return
    const controller = new AbortController()
    setBusy(true)
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products/search?q=${encodeURIComponent(term.trim())}`, { signal: controller.signal })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        if (!controller.signal.aborted) setResults(data)
      } catch (err: any) { if (!controller.signal.aborted) setError(err.message || 'Arama yapılamadı.') }
      finally { if (!controller.signal.aborted) setBusy(false) }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [term])
  return createPortal(<div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-label="Ürün ara" className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden">
      <div className="p-5 flex gap-3 items-center border-b border-slate-100"><Search size={20} className="text-blue-700" /><h2 className="font-bold flex-1">Ürün ara</h2><button type="button" aria-label="Ürün aramayı kapat" onClick={onClose} className="text-slate-400 p-2 rounded-lg hover:bg-slate-100"><X size={20} /></button></div>
      <div className="p-5"><input aria-label="Ürün adı, kodu veya barkod" autoFocus maxLength={100} value={term} onChange={e => setTerm(e.target.value)} placeholder="Ürün adı, kodu veya barkod" className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-100" /></div>
      <div className="max-h-[55vh] overflow-y-auto px-5 pb-5">
        {busy ? <div role="status" className="flex justify-center p-10"><Loader2 className="animate-spin text-blue-600" size={22} /></div> : error ? <p role="alert" className="text-sm text-rose-700 py-5">{error}</p> : term.trim().length < 2 ? <p className="text-sm text-slate-400 text-center py-10">Aramak için en az iki karakter yazın.</p> : !results.length ? <p className="text-sm text-slate-400 text-center py-10">Ürün bulunamadı.</p> : <div className="divide-y divide-slate-100">{results.map(v => <button type="button" key={v.id} onClick={() => { add(v); onClose() }} className="w-full flex items-center gap-3 text-left py-4 hover:bg-blue-50 rounded-xl px-3">
          <div className="flex-1 min-w-0"><p className="text-sm font-semibold truncate">{v.product.name}</p><p className="text-xs text-slate-500 mt-1">{[v.attributes?.color, v.attributes?.size].filter(Boolean).join(' / ')} <span className="text-slate-300 mx-1">·</span>{v.barcode}</p></div>
          {!hidePrices && <span className="text-sm font-semibold tabular-nums">{(v.discountPrice ?? v.salePrice).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span>}<Plus size={18} className="text-blue-600 shrink-0" />
        </button>)}</div>}
      </div>
    </section>
  </div>, document.body)
}
