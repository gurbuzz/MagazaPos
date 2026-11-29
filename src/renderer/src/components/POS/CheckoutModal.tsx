import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { X, CreditCard, Banknote, CheckCircle, Printer, Loader2, Gift } from 'lucide-react'
import { flushPosCarts, usePosStore } from '../../store/usePosStore'
import { cartContents, type CartContents } from '../../store/posCarts'
import { notifyDataChanged } from '../../utils/events'
import { syncCustomerDisplay } from '../../utils/customerDisplaySync'
import { PENDING_VOUCHER_CHECKOUT, readPending } from '../../utils/giftVoucherPending'
import { printReceipt, normalizeSaleToReceiptData } from '../../utils/printReceipt'

interface CheckoutModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

const parseDecimal = (val: any): number => {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (!val) return 0
  const clean = String(val).replace(/\s/g, '').replace(',', '.')
  const num = parseFloat(clean)
  return isNaN(num) ? 0 : num
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const {
    cartItems,
    exchange,
    discountAmount,
    surchargeAmount,
    getTotal,
    getSubtotal,
    cashierName,
    completeCart,
    beginCheckout,
    endCheckout,
    selectedCustomer,
    storeName,
    storeAddress,
    receiptPrefix,
    receiptFooterNote,
    vatRate,
    autoPrintReceipt,
    receiptPrinter,
    receiptPrintMode,
  } = usePosStore()

  const [paymentMode, setPaymentMode] = useState<'CASH' | 'CARD' | 'SPLIT'>('CASH')
  const [cashAmount, setCashAmount] = useState<number>(0)
  const [cardAmount, setCardAmount] = useState<number>(0)
  const [givenCash, setGivenCash] = useState<string>('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [completedSale, setCompletedSale] = useState<any>(null)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [isPrintingReceipt, setIsPrintingReceipt] = useState(false)
  const [receiptPrinted, setReceiptPrinted] = useState(false)
  const [isPrintingGiftReceipt, setIsPrintingGiftReceipt] = useState(false)
  const [giftReceiptPrinted, setGiftReceiptPrinted] = useState(false)
  const [receiptPrintFeedback, setReceiptPrintFeedback] = useState<string | null>(null)

  const [voucherCode, setVoucherCode] = useState('')
  const [voucher, setVoucher] = useState<{ code: string; balanceCents: number } | null>(null)
  const [voucherAmount, setVoucherAmount] = useState('')
  const [lookingUpVoucher, setLookingUpVoucher] = useState(false)
  const checkoutRequestId = useRef('')
  const submitting = useRef(false)
  const pendingPayload = useRef<any>(null)
  const checkoutCartId = useRef('')
  const completedCart = useRef<(CartContents & { subtotal: number; total: number }) | null>(null)
  const [recoveryError, setRecoveryError] = useState(false)
  const total = completedSale ? completedSale.totalAmount : getTotal()
  const giftAmount = voucher ? parseDecimal(voucherAmount) : 0
  const payable = Math.max(0, Math.round((total - giftAmount) * 100) / 100)
  useEffect(() => {
    if (paymentMode === 'SPLIT') {
      setCashAmount(payable); setCardAmount(0)
    }
  }, [payable])
  const lookupVoucher = async () => {
    setLookingUpVoucher(true); setCheckoutError(null); setVoucher(null); setVoucherAmount('')
    try {
      const res = await fetch('/api/gift-vouchers/' + encodeURIComponent(voucherCode.trim()))
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      if (!data.balanceCents) throw new Error('Bu çekin bakiyesi tükenmiş.')
      setVoucher(data); setVoucherAmount((Math.min(data.balanceCents, Math.round(total * 100)) / 100).toFixed(2))
      setGivenCash('')
    } catch (err: any) { setCheckoutError(err.message) }
    finally { setLookingUpVoucher(false) }
  }

  // Reset checkout modal state cleanly when opened
  useLayoutEffect(() => {
    if (isOpen) {
      checkoutCartId.current = usePosStore.getState().activeCartId
      completedCart.current = null
      setPaymentMode('CASH')
      setVoucherCode(''); setVoucher(null); setVoucherAmount(''); setLookingUpVoucher(false)
      checkoutRequestId.current = crypto.randomUUID(); submitting.current = false
      setGivenCash('')
      setCashAmount(0)
      setCardAmount(0)
      setCompletedSale(null)
      setIsProcessing(false)
      setCheckoutError(null)
      setIsPrintingReceipt(false)
      setReceiptPrinted(false)
      setIsPrintingGiftReceipt(false)
      setGiftReceiptPrinted(false)
      setReceiptPrintFeedback(null)
      setRecoveryError(false)
      try {
        pendingPayload.current = readPending(PENDING_VOUCHER_CHECKOUT)
        if (pendingPayload.current) {
          const pay = pendingPayload.current.paymentType
          checkoutRequestId.current = pay.giftVoucher.requestId
          setVoucherCode(pay.giftVoucher.code)
          setVoucher({ code: pay.giftVoucher.code, balanceCents: Math.round(pay.giftVoucher.amount * 100) })
          setVoucherAmount(String(pay.giftVoucher.amount))
          setCheckoutError('Önceki çek ödemesinin sonucu doğrulanamadı. Aynı İşlemi Yeniden Dene ile sonucu alın; ikinci kez bakiye düşülmez.')
        }
      } catch (err: any) { setCheckoutError(err.message); setRecoveryError(true) }
    }
  }, [isOpen])

  // Sync Customer Display in real-time during checkout and payment
  useEffect(() => {
    if (!isOpen) return

    const parsedCash = parseDecimal(givenCash)
    if (completedSale) {
      const paid = completedCart.current
      syncCustomerDisplay({
        status: 'completed',
        cartItems: paid?.cartItems || cartItems,
        subtotal: paid?.subtotal ?? getSubtotal(),
        discountAmount: paid?.discountAmount ?? discountAmount,
        surchargeAmount: paid?.surchargeAmount ?? surchargeAmount,
        total: completedSale.totalAmount,
        selectedCustomer: paid ? paid.selectedCustomer : selectedCustomer,
        cashierName: completedSale.cashierName,
        paymentInfo: {
          mode: paymentMode,
          givenCash: parsedCash,
          changeDue: Math.max(0, parsedCash - payable),
          receiptNo: completedSale.receiptNo,
          isFinished: true,
        },
      })
    } else {
      syncCustomerDisplay({
        status: 'checkout',
        cartItems,
        subtotal: getSubtotal(),
        discountAmount,
        surchargeAmount,
        total,
        selectedCustomer,
        paymentInfo: {
          mode: paymentMode,
          givenCash: parsedCash,
          changeDue: Math.max(0, parsedCash - payable),
        },
      })
    }
  }, [isOpen, paymentMode, givenCash, completedSale, payable, total, cartItems, discountAmount, surchargeAmount, selectedCustomer, getSubtotal])

  if (!isOpen) return null

  const handleModeChange = (mode: 'CASH' | 'CARD' | 'SPLIT') => {
    setPaymentMode(mode)
    if (mode === 'CASH') {
      setCashAmount(payable)
      setCardAmount(0)
    } else if (mode === 'CARD') {
      setCashAmount(0)
      setCardAmount(payable)
    } else {
      const half = Math.round((payable / 2) * 100) / 100
      setCashAmount(half)
      setCardAmount(Number((payable - half).toFixed(2)))
    }
  }

  const handleCheckoutSubmit = async () => {
    if (submitting.current || recoveryError) return
    setCheckoutError(null)
    if (!pendingPayload.current && voucher && (!Number.isFinite(giftAmount) || giftAmount <= 0 || Math.round(giftAmount * 100) > voucher.balanceCents || giftAmount > total || !/^\d+(\.\d{1,2})?$/.test(voucherAmount.trim().replace(',', '.')))) {
      setCheckoutError('Çek tutarı, bakiye ve satış tutarını aşmamalı; sıfırdan büyük olmalıdır.'); return
    }
    if (!pendingPayload.current && paymentMode === 'SPLIT' && total > 0) {
      if (cashAmount < 0 || cardAmount < 0) {
        setCheckoutError('Nakit ve kart tutarları 0 veya daha büyük olmalıdır!')
        return
      }
      const splitSum = Math.round((cashAmount + cardAmount) * 100) / 100
      if (Math.round(splitSum * 100) !== Math.round(payable * 100)) {
        setCheckoutError(`Parçalı ödeme toplamı (${splitSum.toFixed(2)} ₺), kalan tutara (${payable.toFixed(2)} ₺) eşit olmalıdır!`)
        return
      }
    }

    if (!pendingPayload.current && exchange && Math.round((getSubtotal() - discountAmount + surchargeAmount) * 100) < Math.round(exchange.credit * 100)) {
      setCheckoutError('Yeni ürünlerin tutarı değişim bedelinden düşük olamaz.')
      return
    }
    const processingId = usePosStore.getState().activeCartId
    if (!beginCheckout(processingId)) {
      setCheckoutError('Barkod sorgusunun veya devam eden işlemin tamamlanmasını bekleyin.')
      return
    }
    submitting.current = true
    setIsProcessing(true)
    try {
      const payload = pendingPayload.current || {
        posCartId: checkoutCartId.current,
        items: cartItems,
        exchange,
        totalAmount: total,
        discountAmount: discountAmount + (exchange?.credit || 0),
        surchargeAmount,
        cashierName,
        customerId: selectedCustomer ? selectedCustomer.id : null,
        receiptPrefix: receiptPrefix || 'FIS',
        paymentType: { ...(
          total === 0
            ? { cash: 0, card: 0, note: 'Sıfır Fark Değişim' }
            : paymentMode === 'CASH'
            ? { cash: payable, card: 0 }
            : paymentMode === 'CARD'
            ? { cash: 0, card: payable }
            : { cash: cashAmount, card: cardAmount }), ...(voucher ? { giftVoucher: { code: voucher.code, amount: giftAmount, requestId: checkoutRequestId.current } } : {}) },
      }

      if (payload.paymentType?.giftVoucher) {
        flushPosCarts()
        localStorage.setItem(PENDING_VOUCHER_CHECKOUT, JSON.stringify(payload))
        pendingPayload.current = payload
      }
      const { posCartId: _localCartId, ...salePayload } = payload
      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(salePayload),
      })

      if (!res.ok) {
        const err = await res.json()
        if (res.status < 500) { localStorage.removeItem(PENDING_VOUCHER_CHECKOUT); pendingPayload.current = null }
        setCheckoutError(`Hata: ${err.error || 'İşlem başarısız oldu'}`)
        setIsProcessing(false)
        submitting.current = false
        return
      }

      const saleData = await res.json()
      completedCart.current = {
        ...cartContents(usePosStore.getState()),
        cartItems: payload.items,
        cashierName: payload.cashierName,
        selectedCustomer: saleData.customer || (payload.customerId === selectedCustomer?.id ? selectedCustomer : null),
        discountAmount: payload.discountAmount - (payload.exchange?.credit || 0),
        surchargeAmount: payload.surchargeAmount || 0,
        subtotal: payload.items.reduce((sum: number, item: any) => sum + item.unitPrice * item.quantity, 0),
        total: saleData.totalAmount,
      }
      localStorage.removeItem(PENDING_VOUCHER_CHECKOUT); pendingPayload.current = null
      setCompletedSale(saleData)
      // Remove only this paid basket, immediately, so reopening the app cannot
      // restore it as an unpaid sale. Other waiting customers stay intact.
      completeCart(payload.posCartId || checkoutCartId.current)
      setIsProcessing(false)
      notifyDataChanged()

      // If auto-print is enabled, automatically trigger receipt printing
      if (autoPrintReceipt) {
        handlePrintReceipt(saleData)
      }
    } catch (err: any) {
      setCheckoutError(`Tahsilat sırasında hata oluştu: ${err.message || 'Bağlantı hatası'}`)
      setIsProcessing(false)
    } finally { submitting.current = false; endCheckout(processingId) }
  }

  const handleFinish = () => {
    const current = usePosStore.getState()
    syncCustomerDisplay({
      status: current.cartItems.length ? 'cart' : 'idle', force: true,
      cartItems: current.cartItems, subtotal: current.getSubtotal(), total: current.getTotal(),
      discountAmount: current.discountAmount, surchargeAmount: current.surchargeAmount,
      selectedCustomer: current.selectedCustomer, cashierName: current.cashierName,
      activeCampaign: current.activeCampaign,
    })
    setCompletedSale(null)
    onSuccess()
    onClose()
    notifyDataChanged()
  }

  const handleModalClose = () => {
    if (submitting.current) return
    if (pendingPayload.current) {
      setCheckoutError('Önce bekleyen çek ödemesinin sonucunu alın. Aynı İşlemi Yeniden Dene düğmesini kullanın.')
      return
    }
    if (completedSale) {
      handleFinish()
    } else {
      syncCustomerDisplay({
        status: cartItems.length > 0 ? 'cart' : 'idle',
        cartItems,
        subtotal: getSubtotal(),
        discountAmount,
        surchargeAmount,
        total,
        selectedCustomer,
        paymentInfo: null,
      })
      onClose()
    }
  }

  const handlePrintReceipt = async (targetSale?: any, isGift: boolean = false) => {
    const saleToPrint = targetSale || completedSale
    if (!saleToPrint) return

    if (isGift) {
      setIsPrintingGiftReceipt(true)
    } else {
      setIsPrintingReceipt(true)
    }
    setReceiptPrintFeedback(null)

    try {
      const paid = completedCart.current
      const receiptData = normalizeSaleToReceiptData(
        saleToPrint,
        {
          storeName,
          storeAddress,
          cashierName: paid?.cashierName || cashierName,
          receiptFooterNote,
          vatRate,
          receiptPrinter,
          receiptPrintMode,
          selectedCustomer: paid ? paid.selectedCustomer : selectedCustomer,
          cartItems: paid?.cartItems || cartItems,
          discountAmount: paid?.discountAmount ?? discountAmount,
          surchargeAmount: paid?.surchargeAmount ?? surchargeAmount,
          getTotal: () => paid?.total ?? getTotal(),
          getSubtotal: () => paid?.subtotal ?? getSubtotal(),
        },
        {
          cartItems: paid?.cartItems || cartItems,
          givenCash: parseDecimal(givenCash),
          paymentMode,
          cashAmount,
          cardAmount,
          isGiftReceipt: isGift,
        }
      )

      const result = await printReceipt(receiptData)
      if (result.success) {
        if (isGift) {
          setGiftReceiptPrinted(true)
          setReceiptPrintFeedback('Hediye değişim fişi (fiyatsız) başarıyla yazıcıya gönderildi.')
        } else {
          setReceiptPrinted(true)
          setReceiptPrintFeedback('Satış fişi başarıyla yazıcıya gönderildi.')
        }
        setTimeout(() => setReceiptPrintFeedback(null), 4000)
      } else {
        setReceiptPrintFeedback(`Yazdırma uyarısı: ${result.error || 'Yazıcıya ulaşılamadı'}`)
      }
    } catch (err: any) {
      console.error('Print receipt error:', err)
      setReceiptPrintFeedback(`Yazdırma hatası: ${err.message || 'Bilinmeyen hata'}`)
    } finally {
      if (isGift) {
        setIsPrintingGiftReceipt(false)
      } else {
        setIsPrintingReceipt(false)
      }
    }
  }

  const changeDue = parseDecimal(givenCash) - payable

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-md p-4 font-sans">
      <div role="dialog" aria-modal="true" aria-label="Ödeme ve Tahsilat" className="glass-modal rounded-2xl w-full max-w-md max-h-[90vh] shadow-2xl overflow-y-auto">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/50 flex items-center justify-between bg-white/40 backdrop-blur-xs">
          <h2 className="font-bold text-slate-900 text-sm">
            {completedSale ? 'İşlem Tamamlandı' : total === 0 ? 'Sıfır Fark Değişim Onayı' : 'Ödeme ve Tahsilat'}
          </h2>
          <button
            aria-label="Ödeme penceresini kapat"
            onClick={handleModalClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        {!completedSale ? (
          <div className="p-5 space-y-4">
            {checkoutError && (
              <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs font-semibold text-rose-800 flex items-center justify-between shadow-2xs">
                <span>⚠️ {checkoutError}</span>
                <button
                  type="button"
                  onClick={() => setCheckoutError(null)}
                  className="text-rose-500 hover:text-rose-800 font-bold ml-2 text-sm"
                >
                  ✕
                </button>
              </div>
            )}

            <fieldset disabled={isProcessing || Boolean(pendingPayload.current)} className="space-y-4">
            {/* Total Display */}
            <div className="glass-card rounded-2xl p-4 text-center shadow-xs">
              <span className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">
                Ödenecek Toplam Tutar
              </span>
              <div className="text-2xl font-bold text-emerald-700 mt-0.5">
                {total.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
              </div>
            </div>

            {/* Payment Mode Selector */}
            {total > 0 && <div className="border border-purple-200 rounded-xl p-3 space-y-2 bg-purple-50">
              <label className="text-xs font-bold text-purple-800 flex items-center gap-1"><Gift size={15} />Hediye Çeki Kullan</label>
              <div className="flex gap-2"><input aria-label="Hediye çeki kodu" disabled={isProcessing || lookingUpVoucher} value={voucherCode} onChange={e => { setVoucherCode(e.target.value); setVoucher(null); setVoucherAmount('') }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); lookupVoucher() } }} placeholder="Barkodu okutun / kod girin" className="border rounded p-2 min-w-0 flex-1 text-xs" /><button type="button" disabled={isProcessing || lookingUpVoucher || !voucherCode.trim()} onClick={lookupVoucher} className="px-2 rounded bg-purple-700 text-white text-xs disabled:opacity-50">Sorgula</button></div>
              {voucher && <><p className="text-xs">Bakiye: {(voucher.balanceCents / 100).toFixed(2)} TL</p><label className="text-xs block">Çekten kullanılacak (TL)<input disabled={isProcessing} inputMode="decimal" value={voucherAmount} onChange={e => setVoucherAmount(e.target.value)} className="border rounded p-2 w-full" /></label><p className="text-sm font-bold">Nakit / kart ile kalan: {payable.toFixed(2)} TL</p><button type="button" disabled={isProcessing} className="underline text-xs" onClick={() => { setVoucher(null); setVoucherAmount(''); setVoucherCode('') }}>Çeki kaldır</button></>}
            </div>}
            {total === 0 ? (
              <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-3.5 text-center space-y-1">
                <span className="text-xs font-bold text-emerald-800 flex items-center justify-center space-x-1">
                  <span>✨ Sıfır Fark Değişim / İade Mahsubu</span>
                </span>
                <p className="text-[11px] text-emerald-700 font-medium">
                  Bu işlem birebir değişim veya tam mahsup kapsamındadır. Nakit ya da kart tahsilatı gerekmez (0.00 ₺).
                </p>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-tight">
                    Ödeme Yöntemi
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleModeChange('CASH')}
                      className={`p-3 rounded border flex flex-col items-center space-y-1.5 transition ${
                        paymentMode === 'CASH'
                          ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Banknote className="w-5 h-5" />
                      <span className="text-xs">Nakit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleModeChange('CARD')}
                      className={`p-3 rounded border flex flex-col items-center space-y-1.5 transition ${
                        paymentMode === 'CARD'
                          ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <CreditCard className="w-5 h-5" />
                      <span className="text-xs">Kredi Kartı</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleModeChange('SPLIT')}
                      className={`p-3 rounded border flex flex-col items-center space-y-1.5 transition ${
                        paymentMode === 'SPLIT'
                          ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex space-x-1">
                        <Banknote className="w-4 h-4" />
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <span className="text-xs">Parçalı Ödeme</span>
                    </button>
                  </div>
                </div>

                {/* Inputs based on Mode */}
                {paymentMode === 'CASH' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Müşteriden Alınan Nakit (TL)
                    </label>
                    <input
                      type="number"
                      placeholder="Alınan tutarı girin..."
                      value={givenCash}
                      onChange={(e) => setGivenCash(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded text-slate-900 font-bold text-sm focus:outline-none focus:ring-1 focus:ring-blue-600"
                      autoFocus
                    />
                    {givenCash && changeDue >= 0 && (
                      <div className="mt-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded flex justify-between items-center text-xs">
                        <span className="font-semibold text-emerald-800">Para Üstü:</span>
                        <span className="text-sm font-bold text-emerald-700 font-mono">
                          {changeDue.toFixed(2)} ₺
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {paymentMode === 'SPLIT' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Nakit Kısmı</label>
                        <input
                          type="number"
                          value={cashAmount}
                          onChange={(e) => {
                            const val = parseDecimal(e.target.value)
                            setCashAmount(val)
                            setCardAmount(Math.max(0, Number((payable - val).toFixed(2))))
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Kart Kısmı</label>
                        <input
                          type="number"
                          value={cardAmount}
                          onChange={(e) => {
                            const val = parseDecimal(e.target.value)
                            setCardAmount(val)
                            setCashAmount(Math.max(0, Number((payable - val).toFixed(2))))
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-bold text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            </fieldset>
            {/* Final Action Button */}
            <button
              disabled={isProcessing || lookingUpVoucher || recoveryError}
              onClick={handleCheckoutSubmit}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded shadow-sm transition flex items-center justify-center space-x-2 text-xs disabled:opacity-50 mt-2"
            >
              {isProcessing ? (
                <span>İşleniyor...</span>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  <span>{pendingPayload.current ? 'Aynı İşlemi Yeniden Dene' : total === 0 ? 'Sıfır Fark Değişimi Tamamla' : 'Tahsilatı Tamamla ve Fiş Kes'}</span>
                </>
              )}
            </button>
          </div>
        ) : (
          /* Sale Success Screen */
          <div className="p-5 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">Satış İşlemi Başarılı!</h3>
              <p className="text-xs text-slate-500 font-mono mt-0.5">Fiş No: {completedSale.receiptNo}</p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded p-3 text-left text-xs space-y-1.5 text-slate-700">
              <div className="flex justify-between">
                <span>Ödeme Şekli:</span>
                <span className="font-semibold text-slate-900">{paymentMode}</span>
              </div>
              {completedSale.paymentType?.giftVoucher && <div className="text-purple-800 font-semibold">Hediye çeki: {completedSale.paymentType.giftVoucher.amount.toFixed(2)} TL · Çek kalan: {completedSale.paymentType.giftVoucher.balance.toFixed(2)} TL</div>}
              <div className="flex justify-between">
                <span>Tahsil Edilen Toplam:</span>
                <span className="font-bold text-emerald-700 text-sm">
                  {completedSale.totalAmount.toFixed(2)} ₺
                </span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              {receiptPrintFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-2xs ${
                    receiptPrintFeedback.includes('başarıyla')
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                      : 'bg-amber-50 text-amber-800 border border-amber-300'
                  }`}
                >
                  <span className="flex items-center space-x-1.5 text-left">
                    <span>{receiptPrintFeedback.includes('başarıyla') ? '🧾' : '⚠️'}</span>
                    <span>{receiptPrintFeedback}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReceiptPrintFeedback(null)}
                    className="ml-2 font-bold text-slate-500 hover:text-slate-800 text-sm"
                  >
                    ✕
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isPrintingReceipt || isPrintingGiftReceipt}
                  onClick={() => handlePrintReceipt(completedSale, false)}
                  className={`py-2.5 px-3 rounded-lg font-semibold transition flex items-center justify-center space-x-1.5 text-xs border ${
                    receiptPrinted
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-2xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300 shadow-2xs'
                  } disabled:opacity-60 cursor-pointer`}
                  title="Satış fişini yazdır"
                >
                  {isPrintingReceipt ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                      <span>Fiş Basılıyor...</span>
                    </>
                  ) : receiptPrinted ? (
                    <>
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tekrar Fiş Kes</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-3.5 h-3.5 text-blue-600" />
                      <span>Fiş Kes / Yazdır</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isPrintingReceipt || isPrintingGiftReceipt}
                  onClick={() => handlePrintReceipt(completedSale, true)}
                  className={`py-2.5 px-3 rounded-lg font-semibold transition flex items-center justify-center space-x-1.5 text-xs border ${
                    giftReceiptPrinted
                      ? 'bg-purple-50 border-purple-300 text-purple-800 hover:bg-purple-100 shadow-2xs'
                      : 'bg-purple-50/70 hover:bg-purple-100/90 text-purple-900 border-purple-200 hover:border-purple-300 shadow-2xs'
                  } disabled:opacity-60 cursor-pointer`}
                  title="Fiyatsız hediye değişim fişi yazdır"
                >
                  {isPrintingGiftReceipt ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-purple-600 animate-spin" />
                      <span>Basılıyor...</span>
                    </>
                  ) : giftReceiptPrinted ? (
                    <>
                      <CheckCircle className="w-3.5 h-3.5 text-purple-600" />
                      <span>Hediye Fişi Kesildi</span>
                    </>
                  ) : (
                    <>
                      <Gift className="w-3.5 h-3.5 text-purple-600" />
                      <span>Hediye Fişi (Fiyatsız)</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleFinish}
                className="w-full py-2.5 px-3 bg-[#00268A] hover:bg-[#001f70] text-white font-bold rounded-lg transition shadow-sm text-xs flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <span>Yeni Satışa Geç</span>
                <span>→</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
