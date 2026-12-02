import React, { useEffect, useState } from 'react'
import { Pause, Plus, X } from 'lucide-react'
import { usePosStore } from '../../store/usePosStore'
import { cartContents, hasCartContents, MAX_POS_CARTS } from '../../store/posCarts'

export function CartTabs({ disabled }: { disabled: boolean }) {
  const state = usePosStore()
  const [removingId, setRemovingId] = useState<string | null>(null)
  const carts = [...state.suspendedCarts, {
    id: state.activeCartId, number: state.activeCartNumber, ...cartContents(state),
  }].sort((a, b) => a.number - b.number)
  const removing = carts.find(cart => cart.id === removingId)
  useEffect(() => {
    setRemovingId(null)
    document.getElementById(`cart-tab-${state.activeCartId}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [state.activeCartId])

  return <div className="min-w-0 flex-1 space-y-2">
    <div className="flex items-center gap-2 min-w-0">
      <div role="tablist" aria-label="Müşteri sepetleri" className="flex gap-2 overflow-x-auto min-w-0 flex-1" onKeyDown={event => {
        if (disabled || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const index = carts.findIndex(cart => cart.id === state.activeCartId)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? carts.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : -1) + carts.length) % carts.length
        state.switchCart(carts[next].id)
        document.getElementById(`cart-tab-${carts[next].id}`)?.focus()
      }}>
        {carts.map(cart => {
          const active = cart.id === state.activeCartId
          const count = cart.cartItems.reduce((sum, item) => sum + item.quantity, 0)
          const customer = cart.selectedCustomer
          return <div key={cart.id} className={`flex items-center rounded-xl border shrink-0 ${active ? 'bg-blue-50 border-blue-300 text-blue-900' : 'bg-white border-slate-200 text-slate-500'}`}>
            <button type="button" role="tab" id={`cart-tab-${cart.id}`} aria-selected={active} aria-controls="pos-sale-cart" tabIndex={active ? 0 : -1} disabled={disabled} onClick={() => state.switchCart(cart.id)} className="px-3 py-2 text-left min-w-[115px] max-w-[210px] disabled:opacity-50 rounded-l-xl focus-visible:outline-blue-600">
              <span className="flex items-center gap-1.5 text-xs font-bold">{!active && <Pause size={12} />}Sepet {cart.number}<span className="font-normal opacity-60">· {count} adet</span></span>
              <span className="block text-[11px] truncate mt-0.5 opacity-70" title={`${customer ? `${customer.firstName} ${customer.lastName} · ` : ''}${cart.cashierName}`}>{customer ? `${customer.firstName} ${customer.lastName}` : active ? 'İşlemde' : 'Bekliyor'} · {cart.cashierName}</span>
            </button>
            <button type="button" disabled={disabled} aria-label={`Sepet ${cart.number} kapat`} onClick={() => {
              if (hasCartContents(cart)) setRemovingId(cart.id)
              else state.removeCart(cart.id)
            }} className="p-2 mr-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 disabled:opacity-30"><X size={14} /></button>
          </div>
        })}
      </div>
    </div>
    {removing && <div role="alert" className="flex items-center justify-between gap-3 px-3 py-2 bg-rose-50 rounded-xl text-xs text-rose-800">
      <span>Sepet {removing.number} ve içindekiler silinsin mi?</span>
      <div className="flex gap-3"><button type="button" disabled={disabled} className="font-bold p-1" onClick={() => { state.removeCart(removing.id); setRemovingId(null) }}>Sepeti sil</button><button type="button" className="p-1" onClick={() => setRemovingId(null)}>Vazgeç</button></div>
    </div>}
  </div>
}

export function NewCartButton({ disabled }: { disabled: boolean }) {
  const state = usePosStore()
  const atLimit = state.suspendedCarts.length + 1 >= MAX_POS_CARTS
  return <button type="button" disabled={disabled || atLimit || !hasCartContents(state)} title={atLimit ? `En fazla ${MAX_POS_CARTS} sepet açılabilir.` : 'Bu sepeti sakla ve yeni müşteriye geç'} onClick={() => state.createCart()} className="shrink-0 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-35 disabled:cursor-not-allowed"><Plus size={17} /><span>Beklet ve yeni sepet</span></button>
}
