import React, { useState, useEffect, useRef } from 'react'
import {
  Search,
  Barcode,
  Trash2,
  Plus,
  Minus,
  Tag,
  CreditCard,
  ShoppingCart,
  X,
  Settings2,
  UserCheck,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  PackageMinus,
  Edit2,
} from 'lucide-react'
import { syncActiveCartToDisplay, usePosStore } from '../../store/usePosStore'
import { PENDING_VOUCHER_CHECKOUT } from '../../utils/giftVoucherPending'
import { CheckoutModal } from './CheckoutModal'
import { CashierSelect } from './CashierSelect'
import { CartTabs, NewCartButton } from './CartTabs'
import { CampaignModal } from './CampaignModal'
import { CustomerSelectModal } from '../Customer/CustomerSelectModal'
import { ExchangeModal } from './ExchangeModal'
import { notifyDataChanged } from '../../utils/events'
import { syncCustomerDisplay } from '../../utils/customerDisplaySync'

const ProductSearchModal = React.lazy(() => import('./ProductSearchModal'))

export const PosView: React.FC = () => {
  const {
    cartItems,
    activeCartId,
    activeCartNumber,
    addToCart,
    removeFromCart,
    updateQuantity,
    discountAmount,
    exchange,
    setExchange,
    surchargeAmount,
    customTotal,
    setCustomTotal,
    applyDiscount,
    campaigns,
    activeCampaign,
    applyCampaign,
    getSubtotal,
    getTotal,
    isLocked,
    selectedCustomer,
    clearSelectedCustomer,
    isStockOnlyMode,
    cashierName,
    receiptPrefix,
    clearCart,
    completeCart,
    pendingCartScans,
    processingCartId,
    beginCartScan,
    endCartScan,
    beginCheckout,
    endCheckout,
  } = usePosStore()

  const [cashierReady, setCashierReady] = useState(false)
  const [isProductSearchOpen, setIsProductSearchOpen] = useState(false)
  const [barcodeInput, setBarcodeInput] = useState<string>('')
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(() => Boolean(localStorage.getItem(PENDING_VOUCHER_CHECKOUT)))
  const [isCampaignModalOpen, setIsCampaignModalOpen] = useState<boolean>(false)
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState<boolean>(false)
  const [isExchangeModalOpen, setIsExchangeModalOpen] = useState<boolean>(false)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isEditingTotal, setIsEditingTotal] = useState<boolean>(false)
  const [tempTotalInput, setTempTotalInput] = useState<string>('')
  const [scanToast, setScanToast] = useState<{
    type: 'success' | 'error' | 'info'
    message: string
    barcode?: string
  } | null>(null)

  const barcodeInputRef = useRef<HTMLInputElement>(null)
  const totalInputRef = useRef<HTMLInputElement>(null)
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const [isConfirmingClearCart, setIsConfirmingClearCart] = useState(false)
  const clearTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Web Audio API feedback for scan events (Amfi ve mağaza hoparlörlerini rahatsız etmemek için doğrudan kapatıldı)
  const playAudioNotification = (_type: 'success' | 'error') => {
    // Kasa yazılım sesleri mağaza ses sistemine/amfiye gitmemesi için kapatıldı.
    // Fiziksel barkod okuyucu donanım düzeyinde kendi dahili sesini vermeye devam eder.
    return
  }

  const showToast = (type: 'success' | 'error' | 'info', message: string, barcode?: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current)
    }
    setScanToast({ type, message, barcode })
    toastTimeoutRef.current = setTimeout(() => {
      setScanToast(null)
    }, 4500)
  }

  // Direct Stock Deduction in Stock-Only Mode (Processed as Cash in Background)
  const handleDirectStockDeduction = async () => {
    if (cartItems.length === 0 || isLoading || !cashierReady || !beginCheckout(activeCartId)) return
    const checkoutCartId = activeCartId
    setIsLoading(true)
    try {
      const totalAmount = getTotal()
      const payload = {
        items: cartItems,
        exchange,
        totalAmount,
        discountAmount: discountAmount + (exchange?.credit || 0),
        surchargeAmount,
        cashierName: cashierName || 'Kasiyer 1',
        customerId: selectedCustomer ? selectedCustomer.id : null,
        receiptPrefix: receiptPrefix || 'FIS',
        paymentType: { cash: totalAmount, card: 0 },
      }

      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json()
        showToast('error', `Hata: ${err.error}`)
        setIsLoading(false)
        return
      }

      const saleData = await res.json()

      // Broadcast completion to customer display without showing prices
      syncCustomerDisplay({
        status: 'completed',
        cartItems,
        subtotal: getSubtotal(),
        discountAmount,
        surchargeAmount,
        total: totalAmount,
        hidePrices: true,
        paymentInfo: {
          mode: 'CASH',
          receiptNo: saleData.receiptNo,
          isFinished: true,
        },
      })

      completeCart(checkoutCartId)
      notifyDataChanged()
      playAudioNotification('success')
      showToast('success', 'Ürünler stoktan başarıyla düşüldü.')

    } catch (err: any) {
      showToast('error', `İşlem hatası: ${err.message}`)
    } finally {
      endCheckout(checkoutCartId)
      setIsLoading(false)
    }
  }

  useEffect(() => { syncActiveCartToDisplay(true) }, [])

  useEffect(() => () => {
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current)
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current)
  }, [])

  useEffect(() => {
    setBarcodeInput('')
    setIsEditingTotal(false)
    setIsConfirmingClearCart(false)
    setScanToast(null)
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current)
  }, [activeCartId])

  // Safely restore focus to barcode input when app unlocks
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null
    if (isLocked) {
      setBarcodeInput('')
      barcodeInputRef.current?.blur()
    } else {
      timer = setTimeout(() => {
        barcodeInputRef.current?.focus()
      }, 100)
    }
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [isLocked])

  const processBarcodeScan = async (rawCode: string) => {
    const code = rawCode.trim().replace(/\*/g, '')
    if (!code) return
    const targetCartId = usePosStore.getState().activeCartId
    if (!beginCartScan(targetCartId)) return
    setIsEditingTotal(false)
    setBarcodeInput('')

    try {
      const res = await fetch(`/api/products/variants/barcode/${encodeURIComponent(code)}`)
      if (res.ok) {
        const variant = await res.json()
        addToCart(variant, targetCartId)
        playAudioNotification('success')
        if (targetCartId !== usePosStore.getState().activeCartId) return
        showToast(
          'success',
          `✅ "${variant.product?.name || 'Ürün'}" (${variant.attributes?.color || '-'} / ${
            variant.attributes?.size || '-'
          }) sepete eklendi.`
        )
      } else {
        if (targetCartId !== usePosStore.getState().activeCartId) return
        playAudioNotification('error')
        showToast('error', `⚠️ Barkod sistemde bulunamadı: "${code}"`, code)
      }
    } catch (err: any) {
      console.error('Barkod okuma hatası:', err)
      if (targetCartId !== usePosStore.getState().activeCartId) return
      playAudioNotification('error')
      showToast('error', `⚠️ Barkod okuma bağlantı hatası: ${err.message || ''}`, code)
    } finally {
      endCartScan(targetCartId)
      if (targetCartId === usePosStore.getState().activeCartId) {
        setBarcodeInput('')
        // Always safely restore focus to barcode input without blocking
        setTimeout(() => {
          if (
            targetCartId === usePosStore.getState().activeCartId &&
            !isLocked &&
            !isCheckoutOpen &&
            !isCampaignModalOpen &&
            !isCustomerModalOpen &&
            !isExchangeModalOpen &&
            !isProductSearchOpen &&
            !isEditingTotal
          ) {
            const active = document.activeElement
            if (!active || active === document.body || active === barcodeInputRef.current) {
              barcodeInputRef.current?.focus()
            }
          }
        }, 60)
      }
    }
  }

  // Global Barcode Scanner Capture (USB HID Scanner)
  useEffect(() => {
    let barcodeBuffer = ''
    let lastKeyTime = Date.now()
    let charTimings: number[] = []

    const handleGlobalKeyDown = async (e: KeyboardEvent) => {
      // Keep scanner input out of every modal, including administrator PIN dialogs.
      if (document.querySelector('[aria-modal="true"], .glass-modal')) return
      if (
        isLocked ||
        isCheckoutOpen ||
        isCampaignModalOpen ||
        isCustomerModalOpen ||
        isExchangeModalOpen ||
        isProductSearchOpen ||
        isEditingTotal
      ) {
        return
      }

      const activeElement = document.activeElement
      const isBarcodeFieldFocused = activeElement === barcodeInputRef.current
      const isOtherInputFocused =
        activeElement?.tagName === 'INPUT' ||
        activeElement?.tagName === 'TEXTAREA' ||
        activeElement?.tagName === 'SELECT'

      const currentTime = Date.now()
      const timeDiff = currentTime - lastKeyTime
      lastKeyTime = currentTime

      // Reset buffer if inter-character delay > 120ms
      if (timeDiff > 120) {
        barcodeBuffer = ''
        charTimings = []
      }

      // Handle Enter (Barcode Scanner Suffix)
      if (e.key === 'Enter') {
        const code = barcodeBuffer.trim()
        // If focus was NOT on main barcode input (which handles its own form submission)
        if (!isBarcodeFieldFocused && code.length >= 3) {
          const avgTiming =
            charTimings.length > 0
              ? charTimings.reduce((a, b) => a + b, 0) / charTimings.length
              : 999
          const isRapidScanner = avgTiming < 45

          // Only process as scanner if not in another text input, OR if rapid HW scanner detected
          if (!isOtherInputFocused || isRapidScanner) {
            e.preventDefault()
            e.stopPropagation()
            barcodeBuffer = ''
            charTimings = []
            await processBarcodeScan(code)
            return
          }
        }
        barcodeBuffer = ''
        charTimings = []
        return
      }

      // Capture single printable character
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (!isOtherInputFocused || isBarcodeFieldFocused || timeDiff < 40) {
          barcodeBuffer += e.key
          charTimings.push(timeDiff)
          if (charTimings.length > 30) charTimings.shift()
        }
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [
    isLocked,
    isCheckoutOpen,
    isCampaignModalOpen,
    isCustomerModalOpen,
    isExchangeModalOpen,
    isProductSearchOpen,
    isEditingTotal,
    addToCart,
    activeCartId,
  ])

  // Periodic Idle Focus Keeper - only focuses barcode input when idle & no modal is open
  useEffect(() => {
    const focusInterval = setInterval(() => {
      if (document.querySelector('[aria-modal="true"], .glass-modal')) return
      if (
        !isLocked &&
        !isCheckoutOpen &&
        !isCampaignModalOpen &&
        !isCustomerModalOpen &&
        !isExchangeModalOpen &&
        !isProductSearchOpen &&
        !isEditingTotal
      ) {
        const active = document.activeElement
        const isAnyInputFocused =
          active?.tagName === 'INPUT' ||
          active?.tagName === 'TEXTAREA' ||
          active?.tagName === 'SELECT'

        if (!isAnyInputFocused) {
          barcodeInputRef.current?.focus()
        }
      }
    }, 1500)

    return () => clearInterval(focusInterval)
  }, [
    isLocked,
    isCheckoutOpen,
    isCampaignModalOpen,
    isCustomerModalOpen,
    isExchangeModalOpen,
    isProductSearchOpen,
    isEditingTotal,
  ])

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const code = barcodeInput.trim().replace(/\*/g, '')
    if (!code) return
    setBarcodeInput('')
    setIsEditingTotal(false)
    await processBarcodeScan(code)
  }

  const handleStartEditTotal = () => {
    const currentTotal = getTotal()
    setTempTotalInput(currentTotal.toFixed(2))
    setIsEditingTotal(true)
    setTimeout(() => {
      totalInputRef.current?.select()
    }, 50)
  }

  const handleCustomTotalSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const clean = tempTotalInput.replace(/\s/g, '').replace(',', '.')
    // If input looks like a scanned barcode (8+ digits without dot), treat it as a barcode scan
    if (clean.length >= 8 && !clean.includes('.')) {
      setIsEditingTotal(false)
      processBarcodeScan(clean)
      return
    }
    const parsed = parseFloat(clean)
    if (!isNaN(parsed) && parsed >= 0) {
      setCustomTotal(parsed)
    }
    setIsEditingTotal(false)
  }

  const subtotal = getSubtotal()
  const total = getTotal()
  const awaitingScan = Boolean(pendingCartScans[activeCartId])
  const cartActionsDisabled = Boolean(processingCartId) || isLoading || isCheckoutOpen || Boolean(localStorage.getItem(PENDING_VOUCHER_CHECKOUT))

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#f4f6fa] p-3 lg:p-4 gap-3 relative">
      {scanToast && <div role="status" className={`absolute top-3 left-1/2 -translate-x-1/2 z-40 max-w-xl flex items-center gap-3 px-4 py-3 rounded-2xl shadow-lg text-sm border ${scanToast.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-white border-slate-200 text-slate-700'}`}>
        {scanToast.type === 'error' ? <AlertCircle size={18} className="shrink-0" /> : <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />}<span>{scanToast.message}</span><button type="button" aria-label="Bildirimi kapat" onClick={() => setScanToast(null)} className="p-1"><X size={15} /></button>
      </div>}

      <fieldset disabled={Boolean(processingCartId)} className="contents">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 shrink-0 min-w-0">
        <CartTabs disabled={cartActionsDisabled} />
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={() => setIsProductSearchOpen(true)} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700"><Search size={17} />Ürün ara</button>
          <NewCartButton disabled={cartActionsDisabled} />
          <button type="button" onClick={() => setIsExchangeModalOpen(true)} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700"><RotateCcw size={17} />Değişim</button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_300px] gap-3 lg:gap-4 overflow-y-auto md:overflow-hidden">
        <section id="pos-sale-cart" role="tabpanel" aria-labelledby={`cart-tab-${activeCartId}`} className="min-h-[300px] md:min-h-0 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-100 shrink-0">
            <form onSubmit={handleBarcodeSubmit} className="flex items-center gap-3">
              <div className="relative flex-1 min-w-0"><Barcode className="absolute left-4 top-3.5 text-blue-600" size={22} /><input ref={barcodeInputRef} aria-label="Barkod" type="text" value={barcodeInput} onChange={e => setBarcodeInput(e.target.value.replace(/\*/g, ''))} placeholder="Barkod okutun veya yazın" className="h-12 w-full pl-12 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-base placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-50 font-mono" /></div>
              <button type="submit" disabled={!barcodeInput.trim()} className="h-12 px-5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-sm font-semibold disabled:opacity-40">Ekle</button>
            </form>
          </div>
          <div className="px-4 lg:px-5 py-3 flex justify-between items-center border-b border-slate-100 shrink-0">
            <div className="flex gap-2 items-center"><ShoppingCart size={17} className="text-slate-400" /><h2 className="font-semibold text-sm text-slate-700">Sepet {activeCartNumber}</h2><span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{cartItems.length} kalem</span></div>
            {!!cartItems.length && (isConfirmingClearCart ? <div className="flex gap-2 text-xs"><button type="button" onClick={() => { clearCart(); setIsConfirmingClearCart(false) }} className="font-semibold text-rose-600">Sepeti temizle</button><button type="button" onClick={() => setIsConfirmingClearCart(false)} className="text-slate-400">Vazgeç</button></div> : <button type="button" onClick={() => { setIsConfirmingClearCart(true); if (clearTimerRef.current) clearTimeout(clearTimerRef.current); clearTimerRef.current = setTimeout(() => setIsConfirmingClearCart(false), 4000) }} className="text-xs font-medium text-slate-400 hover:text-rose-600 flex gap-1.5 items-center"><Trash2 size={14} />Temizle</button>)}
          </div>
          {exchange && <div className="mx-4 mt-3 px-3 py-2.5 bg-indigo-50 rounded-xl text-xs flex items-center gap-2 text-indigo-800 shrink-0"><RotateCcw size={15} /><span className="flex-1">Değişim · {exchange.items?.reduce((sum, item) => sum + item.quantity, 0) || 1} ürün{!isStockOnlyMode && ` · ${exchange.credit.toFixed(2)} ₺`}</span><button type="button" aria-label="Değişimi iptal et" onClick={() => setExchange(null)} className="p-1"><X size={15} /></button></div>}
          <div className="flex-1 min-h-0 overflow-y-auto" aria-label="Sepetteki ürünler">
            {!cartItems.length ? <div className="h-full min-h-[210px] flex flex-col items-center justify-center gap-3 p-6 text-center"><div className="bg-slate-50 rounded-3xl p-5 text-slate-300"><ShoppingCart size={40} strokeWidth={1.3} /></div><h3 className="text-lg font-semibold text-slate-600">{exchange ? 'Yeni ürünleri okutun' : 'Sepet hazır'}</h3><p className="text-sm text-slate-400">Satışa başlamak için barkod okutun.</p></div> : <div className="divide-y divide-slate-100">
              {cartItems.map(item => <div key={item.variantId} className="px-4 lg:px-5 py-4 flex flex-wrap lg:flex-nowrap items-center gap-3 lg:gap-5 hover:bg-slate-50/60">
                <div className="flex-1 min-w-[140px]"><h3 className="text-sm font-semibold text-slate-800">{item.productName}</h3><div className="text-xs text-slate-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1"><span className="text-slate-500">{[item.attributes?.color, item.attributes?.size].filter(Boolean).join(' / ')}</span><span className="font-mono">{item.barcode}</span></div></div>
                <div className="flex gap-1 items-center rounded-xl border border-slate-200 p-1 bg-white shrink-0"><button type="button" title="Azalt" aria-label={`${item.productName} adet azalt`} onClick={() => { setIsEditingTotal(false); updateQuantity(item.variantId, item.quantity - 1) }} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><Minus size={15} /></button><span className="w-8 text-center text-sm font-semibold tabular-nums">{item.quantity}</span><button type="button" title="Artır" aria-label={`${item.productName} adet artır`} onClick={() => { setIsEditingTotal(false); updateQuantity(item.variantId, item.quantity + 1) }} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><Plus size={15} /></button></div>
                {!isStockOnlyMode && <div className="text-right min-w-[92px]"><p className="text-sm font-bold text-slate-800 tabular-nums">{item.totalPrice.toFixed(2)} ₺</p>{item.quantity > 1 && <p className="text-[11px] text-slate-400 mt-1">{item.unitPrice.toFixed(2)} ₺ / adet</p>}{!!item.originalPrice && item.originalPrice > item.unitPrice && <p className="text-[11px] text-slate-400 line-through">{item.originalPrice.toFixed(2)} ₺</p>}</div>}
                <button type="button" title="Sepetten Çıkar" aria-label={`${item.productName} sepetten çıkar`} onClick={() => { setIsEditingTotal(false); removeFromCart(item.variantId) }} className="p-2 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50"><Trash2 size={17} /></button>
              </div>)}
            </div>}
          </div>
          <div className="border-t border-slate-100 px-5 py-3 flex justify-between text-xs text-slate-400 shrink-0"><span>{cartItems.length} kalem ürün</span><span>{cartItems.reduce((sum, item) => sum + item.quantity, 0)} adet</span></div>
        </section>

        <aside aria-label="Satış özeti" className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 xl:p-4 flex flex-col gap-3 overflow-y-auto min-h-0">
          <CashierSelect onValidityChange={setCashierReady} />
          <div className="space-y-1.5"><div className="flex justify-between items-center"><span className="text-xs font-semibold text-slate-500 flex gap-2 items-center"><UserCheck size={15} />Müşteri</span>{selectedCustomer && <button type="button" onClick={clearSelectedCustomer} aria-label="Müşteriyi kaldır" className="text-slate-400 p-1"><X size={13} /></button>}</div><button type="button" onClick={() => setIsCustomerModalOpen(true)} className="w-full text-left flex justify-between gap-2 items-center px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"><span className="font-semibold text-slate-700 truncate">{selectedCustomer ? `${selectedCustomer.firstName} ${selectedCustomer.lastName}` : 'Müşteri seç'}</span><Plus size={15} className="text-slate-400 shrink-0" /></button></div>
          {!isStockOnlyMode && <div className="space-y-1.5"><div className="flex justify-between items-center"><label htmlFor="sale-campaign" className="text-xs font-semibold text-slate-500 flex gap-2 items-center"><Tag size={15} />Kampanya</label><button type="button" onClick={() => setIsCampaignModalOpen(true)} aria-label="Kampanya ayarları" className="text-slate-400 p-1"><Settings2 size={15} /></button></div><select id="sale-campaign" value={activeCampaign?.id || ''} onChange={e => applyCampaign(campaigns.find(c => c.id === e.target.value) || null)} className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-100"><option value="">Kampanya seç</option>{campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}

          <div className="mt-auto pt-4 border-t border-slate-100 space-y-3">
            {isStockOnlyMode ? <div className="flex items-center justify-between"><span className="text-sm text-slate-500">Stok çıkışı</span><span className="font-bold text-2xl text-slate-800">{cartItems.reduce((sum, item) => sum + item.quantity, 0)} <span className="text-sm font-normal text-slate-400">adet</span></span></div> : <>
              <div className="flex justify-between text-sm"><span className="text-slate-400">Ara toplam</span><span className="font-medium tabular-nums text-slate-600">{subtotal.toFixed(2)} ₺</span></div>
              {exchange && <div className="flex justify-between text-xs text-indigo-700"><span>Değişim mahsubu</span><span>-{exchange.credit.toFixed(2)} ₺</span></div>}
              {discountAmount > 0 && <div className="flex justify-between text-xs text-emerald-700"><span>İndirim</span><span>-{discountAmount.toFixed(2)} ₺</span></div>}
              {surchargeAmount > 0 && <div className="flex justify-between text-xs text-amber-700"><span>Vade farkı</span><span>+{surchargeAmount.toFixed(2)} ₺</span></div>}
              <div className="pt-3 pb-1"><span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Toplam tutar</span>{isEditingTotal ? <form onSubmit={handleCustomTotalSubmit} className="mt-2"><input aria-label="Toplam tutar" ref={totalInputRef} type="number" step="0.01" min="0" value={tempTotalInput} onChange={e => setTempTotalInput(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setIsEditingTotal(false) }} onBlur={handleCustomTotalSubmit} className="w-full px-3 py-2 border border-blue-400 rounded-xl text-2xl font-bold text-blue-900 focus:outline-none" autoFocus /></form> : <button type="button" onClick={handleStartEditTotal} title="Tutarı düzenle" className="w-full flex items-center justify-between gap-2 mt-1 text-blue-950 hover:text-blue-700 text-left"><span className="text-3xl xl:text-4xl font-bold tracking-tight tabular-nums">{total.toFixed(2)} <span className="text-xl font-normal text-slate-400">₺</span></span><Edit2 size={16} className="text-slate-300 shrink-0" /></button>}</div>
            </>}
            {localStorage.getItem(PENDING_VOUCHER_CHECKOUT) && <button type="button" onClick={() => setIsCheckoutOpen(true)} className="w-full text-xs text-amber-900 bg-amber-50 rounded-xl p-3">Bekleyen çek ödemesini tamamla</button>}
            <button type="button" disabled={!cartItems.length || !cashierReady || isLoading || awaitingScan} onClick={() => isStockOnlyMode ? handleDirectStockDeduction() : setIsCheckoutOpen(true)} className={`w-full min-h-14 flex gap-3 items-center justify-center text-white rounded-xl text-base font-semibold transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${isStockOnlyMode ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-700 hover:bg-blue-800'}`}>
              {isStockOnlyMode ? <PackageMinus size={20} /> : <CreditCard size={20} />}{isLoading ? 'İşleniyor…' : awaitingScan ? 'Ürün bekleniyor…' : isStockOnlyMode ? 'Stoktan düş' : 'Ödeme al'}
            </button>
          </div>
        </aside>
      </div>

      </fieldset>
      <CheckoutModal isOpen={isCheckoutOpen} onClose={() => setIsCheckoutOpen(false)} onSuccess={() => {}} />
      <CampaignModal isOpen={isCampaignModalOpen} onClose={() => setIsCampaignModalOpen(false)} />
      <CustomerSelectModal isOpen={isCustomerModalOpen} onClose={() => setIsCustomerModalOpen(false)} />
      <ExchangeModal isOpen={isExchangeModalOpen} onClose={() => setIsExchangeModalOpen(false)} />
      {isProductSearchOpen && <React.Suspense fallback={null}><ProductSearchModal onClose={() => setIsProductSearchOpen(false)} /></React.Suspense>}
    </div>
  )
}
