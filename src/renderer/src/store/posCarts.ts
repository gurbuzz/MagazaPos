import type { Campaign, CartItem, Customer } from './usePosStore'
import type { ExchangeSelection } from '../../../shared/exchanges'

export const POS_CARTS_STORAGE_KEY = 'pos_carts_v1'
export const MAX_POS_CARTS = 10

export function availableCartNumber(numbers: Iterable<number>): number {
  const used = new Set(numbers)
  for (let number = 1; number <= MAX_POS_CARTS; number++) {
    if (!used.has(number)) return number
  }
  throw new Error('Tüm sepetler kullanımda.')
}

export interface PosCart {
  id: string
  number: number
  cartItems: CartItem[]
  selectedCustomer: Customer | null
  exchange: ExchangeSelection | null
  discountAmount: number
  surchargeAmount: number
  customTotal: number | null
  activeCampaign: Campaign | null
  cashierName: string
  cashierId: string
}

export type CartContents = Omit<PosCart, 'id' | 'number'>

export function emptyCart(number: number, cashier: Pick<PosCart, 'cashierName' | 'cashierId'>): PosCart {
  return {
    id: crypto.randomUUID(), number, cashierName: cashier.cashierName, cashierId: cashier.cashierId,
    cartItems: [], selectedCustomer: null, exchange: null,
    discountAmount: 0, surchargeAmount: 0, customTotal: null, activeCampaign: null,
  }
}

export function cartContents(cart: CartContents): CartContents {
  return {
    cartItems: cart.cartItems, selectedCustomer: cart.selectedCustomer, exchange: cart.exchange,
    discountAmount: cart.discountAmount, surchargeAmount: cart.surchargeAmount,
    customTotal: cart.customTotal, activeCampaign: cart.activeCampaign,
    cashierName: cart.cashierName, cashierId: cart.cashierId,
  }
}

export function hasCartContents(cart: CartContents): boolean {
  return Boolean(cart.cartItems.length || cart.selectedCustomer || cart.exchange || cart.activeCampaign
    || cart.discountAmount || cart.surchargeAmount || cart.customTotal !== null)
}

export interface SavedCarts {
  version: 1
  activeId: string
  carts: PosCart[]
}

const money = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

function isCart(cart: any): cart is PosCart {
  return Boolean(cart && typeof cart.id === 'string' && cart.id
    && Number.isSafeInteger(cart.number) && cart.number > 0
    && typeof cart.cashierName === 'string' && typeof cart.cashierId === 'string'
    && money(cart.discountAmount) && money(cart.surchargeAmount)
    && (cart.customTotal === null || money(cart.customTotal))
    && Array.isArray(cart.cartItems) && cart.cartItems.every((item: any) => item
      && typeof item.variantId === 'string' && typeof item.productName === 'string'
      && money(item.unitPrice) && money(item.totalPrice)
      && Number.isSafeInteger(item.quantity) && item.quantity > 0)
    && (cart.selectedCustomer === null || (typeof cart.selectedCustomer?.id === 'string'
      && typeof cart.selectedCustomer?.firstName === 'string' && typeof cart.selectedCustomer?.lastName === 'string'))
    && (cart.exchange === null || (typeof cart.exchange?.saleId === 'string' && money(cart.exchange.credit)))
    && (cart.activeCampaign === null || (typeof cart.activeCampaign?.id === 'string'
      && ['PERCENTAGE', 'FIXED'].includes(cart.activeCampaign.type) && money(cart.activeCampaign.value))))
}

export function readSavedCarts(): SavedCarts | null {
  try {
    const raw = localStorage.getItem(POS_CARTS_STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (saved.version !== 1 || !Array.isArray(saved.carts) || !saved.carts.length
      || saved.carts.length > MAX_POS_CARTS || !saved.carts.every(isCart)
      || new Set(saved.carts.map((cart: PosCart) => cart.id)).size !== saved.carts.length
      || new Set(saved.carts.map((cart: PosCart) => cart.number)).size !== saved.carts.length
      || !saved.carts.some((cart: PosCart) => cart.id === saved.activeId)) return null

    // Older versions used a growing counter. Keep every basket's ID and contents,
    // preserve labels already in 1–10 and fit larger labels into the free slots.
    const used = new Set<number>(saved.carts.filter((cart: PosCart) => cart.number <= MAX_POS_CARTS)
      .map((cart: PosCart) => cart.number))
    const carts: PosCart[] = [...saved.carts].sort((a: PosCart, b: PosCart) => a.number - b.number).map((cart: PosCart) => {
      if (cart.number <= MAX_POS_CARTS) return cart
      const number = availableCartNumber(used)
      used.add(number)
      return { ...cart, number }
    })
    return { version: 1, activeId: saved.activeId, carts }
  } catch { return null }
}
