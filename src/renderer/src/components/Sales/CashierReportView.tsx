import React, { useEffect, useState } from 'react'
import { cashierAdminHeaders, cashierDateRange, cashierMoney, istanbulDate, type CashierReport, type CashierReportRow } from '../../../../shared/cashiers'

export default function CashierReportView() {
  const today = istanbulDate()
  const [startDate, setStart] = useState(`${today.slice(0, 7)}-01`), [endDate, setEnd] = useState(today)
  const [range, setRange] = useState({ startDate: `${today.slice(0, 7)}-01`, endDate: today, revision: 0 })
  const [report, setReport] = useState<CashierReport | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [cashier, setCashier] = useState(''), [daily, setDaily] = useState(false), [page, setPage] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setBusy(true); setError(''); setReport(null); setPage(0)
    fetch(`/api/cashiers/report?${new URLSearchParams({ startDate: range.startDate, endDate: range.endDate })}`, { headers: cashierAdminHeaders(), signal: controller.signal })
      .then(async res => { const data = await res.json(); if (!res.ok) throw new Error(data.error); return data as CashierReport })
      .then(data => { if (!controller.signal.aborted) { setReport(data); setCashier(previous => data.rows.some(row => row.name === previous) ? previous : '') } })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Personel raporu alınamadı.') })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [range])

  const apply = (start = startDate, end = endDate) => {
    try { cashierDateRange(start, end) } catch (err: any) { setError(err.message); return }
    setStart(start); setEnd(end); setRange(previous => ({ startDate: start, endDate: end, revision: previous.revision + 1 }))
  }
  const rows = (report?.rows || []).filter(row => !cashier || row.name === cashier)
  const entries: (CashierReportRow & { date?: string })[] = daily
    ? (report?.days || []).filter(row => !cashier || row.name === cashier).slice().reverse() : rows
  const totals = rows.reduce((sum, row) => ({ net: sum.net + row.netCents, commission: sum.commission + row.commissionCents, count: sum.count + row.saleCount, review: sum.review + row.reviewCount }), { net: 0, commission: 0, count: 0, review: 0 })
  const perPage = 50, pages = Math.max(1, Math.ceil(entries.length / perPage))
  return <div className="h-full overflow-y-auto p-4 sm:p-5 bg-slate-100 space-y-4">
    <section className="max-w-7xl mx-auto space-y-4">
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div><h2 className="font-bold text-slate-900">Personel Satışları ve Primler</h2></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => apply(today, today)} className="border rounded-lg px-3 py-2 text-xs bg-white disabled:opacity-50">Bugün</button>
          <button type="button" disabled={busy} onClick={() => apply(`${today.slice(0, 7)}-01`, today)} className="border rounded-lg px-3 py-2 text-xs bg-white disabled:opacity-50">Bu Ay</button>
          <label className="flex items-center gap-2 text-xs">Ay seç<input aria-label="Prim raporu ayı" type="month" disabled={busy} className="border rounded-lg px-2 py-1.5 bg-white" value={startDate.slice(0, 7)} onChange={e => {
            if (!/^\d{4}-\d{2}$/.test(e.target.value)) return
            const [year, month] = e.target.value.split('-').map(Number)
            const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
            apply(`${e.target.value}-01`, `${e.target.value}-${String(last).padStart(2, '0')}`)
          }} /></label>
        </div>
        <form onSubmit={e => { e.preventDefault(); apply() }} className="flex flex-wrap gap-3 items-end">
          <label className="text-xs font-semibold">Başlangıç<input required type="date" value={startDate} onChange={e => setStart(e.target.value)} className="block border rounded-lg p-2 mt-1 bg-white" /></label>
          <label className="text-xs font-semibold">Bitiş<input required type="date" value={endDate} onChange={e => setEnd(e.target.value)} className="block border rounded-lg p-2 mt-1 bg-white" /></label>
          <button disabled={busy} className="bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Hesaplanıyor…' : 'Raporu Getir'}</button>
        </form>
        {report && <p className="text-xs text-slate-500">Gösterilen dönem: {report.startDate.split('-').reverse().join('.')} – {report.endDate.split('-').reverse().join('.')} · Türkiye saati</p>}
      </div>
      {error && <button type="button" title={error} onClick={() => apply()} className="border rounded-xl px-4 py-3 text-sm text-slate-500 bg-white">Raporu yeniden yükle</button>}
      {busy && <p role="status" className="p-4 text-blue-800">Personel raporu hesaplanıyor…</p>}
      {report && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-xs font-semibold flex gap-2 items-center">Kasiyer<select aria-label="Rapor kasiyeri" value={cashier} onChange={e => { setCashier(e.target.value); setPage(0) }} className="border rounded-lg p-2 bg-white"><option value="">Tüm kasiyerler</option>{report.rows.map(row => <option key={row.name} value={row.name}>{row.name}</option>)}</select></label>
          <div className="flex gap-1 bg-white border p-1 rounded-xl">{[false, true].map(value => <button key={String(value)} type="button" onClick={() => { setDaily(value); setPage(0) }} className={`rounded-lg px-3 py-2 text-xs font-semibold ${daily === value ? 'bg-blue-700 text-white' : 'text-slate-600'}`}>{value ? 'Günlük Döküm' : 'Dönem Toplamı'}</button>)}</div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{[['Net ürün satışı', cashierMoney(totals.net)], ['Hesaplanan prim', cashierMoney(totals.commission)], ['Satış fişi', totals.count.toLocaleString('tr-TR')]].map(([label, value]) => <div key={label} className="bg-white rounded-xl border p-4"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-bold text-blue-900 mt-1">{value}</p></div>)}</div>
        <div className="bg-white rounded-2xl border overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap"><thead className="bg-slate-50 text-slate-600"><tr>{[...(daily ? ['Tarih'] : []), 'Kasiyer', 'Fiş', 'Ürün satışı', 'İade', 'Değişime giden', 'Net satış', 'Prim oranı', 'Prim'].map(title => <th key={title} className="p-3 font-semibold">{title}</th>)}</tr></thead>
            <tbody>{entries.slice(page * perPage, (page + 1) * perPage).map(row => <tr key={JSON.stringify([row.name, row.date])} className="border-t hover:bg-blue-50/40">
              {daily && <td className="p-3">{row.date?.split('-').reverse().join('.')}</td>}
              <td className="p-3 font-semibold">{row.name}</td>
              <td className="p-3">{row.saleCount}</td><td className="p-3">{cashierMoney(row.grossCents)}</td><td className="p-3 text-rose-700">{cashierMoney(row.refundCents)}</td><td className="p-3">{cashierMoney(row.exchangeCents)}</td><td className="p-3 font-bold">{cashierMoney(row.netCents)}</td>
              <td className="p-3">{row.rates.slice().sort((a, b) => a - b).map(rate => `%${(rate / 100).toLocaleString('tr-TR')}`).join(' / ')}</td><td className="p-3 font-bold text-blue-800">{cashierMoney(row.commissionCents)}</td>
            </tr>)}</tbody>
          </table>
          {!entries.length && <p className="text-sm text-slate-500 text-center p-8">Bu dönemde seçime uygun satış, iade veya değişim bulunamadı.</p>}
          {pages > 1 && <div className="flex gap-3 justify-end items-center border-t p-3 text-xs"><button type="button" disabled={page === 0} onClick={() => setPage(p => p - 1)} className="border rounded px-3 py-2 disabled:opacity-40">Önceki</button><span>{page + 1} / {pages}</span><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)} className="border rounded px-3 py-2 disabled:opacity-40">Sonraki</button></div>}
        </div>
      </>}
    </section>
  </div>
}
