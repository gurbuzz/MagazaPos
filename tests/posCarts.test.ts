import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

class MemoryStorage {
  values = new Map<string, string>()
  writes = 0
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value); this.writes++ }
  removeItem(key: string) { this.values.delete(key) }
  clear() { this.values.clear(); this.writes = 0 }
}

const storage = new MemoryStorage()
const displayRequests: string[] = []
Object.defineProperties(globalThis, {
  localStorage: { value: storage, configurable: true },
  window: { value: new EventTarget(), configurable: true },
  document: { value: new EventTarget(), configurable: true },
  BroadcastChannel: { value: undefined, configurable: true },
  fetch: { value: async (url: string) => { displayRequests.push(url); return new Response('{}') }, configurable: true },
})

const { usePosStore: store, flushPosCarts, syncActiveCartToDisplay } = require('../src/renderer/src/store/usePosStore') as typeof import('../src/renderer/src/store/usePosStore')
const { MAX_POS_CARTS, POS_CARTS_STORAGE_KEY, readSavedCarts } = require('../src/renderer/src/store/posCarts') as typeof import('../src/renderer/src/store/posCarts')
const { PENDING_VOUCHER_CHECKOUT } = require('../src/renderer/src/utils/giftVoucherPending') as typeof import('../src/renderer/src/utils/giftVoucherPending')
const initial = store.getInitialState()
const product = (id: string, price = 100) => ({ id, barcode: id, salePrice: price, product: { id: `p-${id}`, name: `Ürün ${id}` }, attributes: { color: 'Mavi', size: 'M' } })
const customer = { id: 'customer-1', firstName: 'Ayşe', lastName: 'Demir', phone: '555', city: 'İstanbul', district: 'Kadıköy' }
const state = () => store.getState()

beforeEach(() => {
  storage.clear()
  store.setState(initial, true)
  flushPosCarts()
  displayRequests.length = 0
})

test('each customer retains items, cashier, campaign, exchange and custom total when switched', () => {
  state().updateSystemSettings({ cashierId: 'cashier-a', cashierName: 'Ahmet Kaya' })
  state().addToCart(product('a', 200))
  state().updateQuantity('a', 2)
  state().setSelectedCustomer(customer)
  state().setExchange({ saleId: 'original', credit: 100, items: [{ itemId: 'line', quantity: 1 }] })
  state().applyCampaign({ id: 'ten', name: '%10', type: 'PERCENTAGE', value: 10 })
  const first = state().activeCartId
  assert.equal(state().getTotal(), 260)
  assert.equal(state().createCart(), true)
  const second = state().activeCartId
  assert.equal(state().selectedCustomer, null)
  assert.equal(state().exchange, null)
  assert.equal(state().activeCampaign, null)
  assert.equal(state().getTotal(), 0)
  state().updateSystemSettings({ cashierId: 'cashier-b', cashierName: 'Ayşe Yıldız' })
  state().addToCart(product('b', 750))
  state().setCustomTotal(690)
  state().switchCart(first)
  assert.equal(state().cashierId, 'cashier-a')
  assert.equal(state().cashierName, 'Ahmet Kaya')
  assert.deepEqual(state().selectedCustomer, customer)
  assert.equal(state().activeCampaign?.id, 'ten')
  assert.equal(state().cartItems[0].quantity, 2)
  assert.equal(state().getTotal(), 260)
  state().switchCart(second)
  assert.equal(state().cashierId, 'cashier-b')
  assert.equal(state().getTotal(), 690)
  assert.equal(state().customTotal, 690)
  assert.equal(state().discountAmount, 60)
})

test('completing a sale removes only the paid basket from memory and restart storage', () => {
  state().addToCart(product('a'))
  const first = state().activeCartId
  state().createCart()
  const second = state().activeCartId
  state().addToCart(product('b'))
  state().completeCart(second)
  assert.equal(state().activeCartId, first)
  assert.equal(state().cartItems[0].variantId, 'a')
  assert.equal(state().suspendedCarts.length, 0)
  assert.deepEqual(readSavedCarts()?.carts.map(cart => cart.id), [first])
  state().completeCart(first)
  assert.notEqual(state().activeCartId, first)
  assert.deepEqual(state().cartItems, [])
  assert.equal(readSavedCarts()?.carts.length, 1)
  assert.ok(!readSavedCarts()?.carts.some(cart => [first, second].includes(cart.id)))
})

test('deleting or clearing one basket preserves the other customer and adjustment', () => {
  state().addToCart(product('a'))
  state().setSelectedCustomer(customer)
  const first = state().activeCartId
  state().createCart()
  state().addToCart(product('b'))
  state().applyDiscount(25)
  state().removeCart(first)
  assert.equal(state().getTotal(), 75)
  assert.equal(state().cartItems[0].variantId, 'b')
  state().createCart()
  state().addToCart(product('c'))
  state().clearCart()
  assert.equal(state().cartItems.length, 0)
  assert.equal(state().suspendedCarts[0].cartItems[0].variantId, 'b')
  assert.equal(state().suspendedCarts[0].discountAmount, 25)
})

test('a delayed barcode lookup stays in its originating basket and never revives a closed one', () => {
  state().addToCart(product('a'))
  const first = state().activeCartId
  state().createCart()
  const second = state().activeCartId
  const displayCount = displayRequests.length
  state().addToCart(product('late'), first)
  assert.equal(state().activeCartId, second)
  assert.equal(state().cartItems.length, 0)
  assert.equal(state().suspendedCarts[0].cartItems.length, 2)
  assert.equal(displayRequests.length, displayCount, 'Inactive basket changes must not replace the customer display')
  state().removeCart(first)
  state().addToCart(product('too-late'), first)
  assert.equal(state().cartItems.length, 0)
  assert.equal(state().suspendedCarts.length, 0)
})

test('basket transitions need no sales or product API requests and are bounded', () => {
  for (let i = 1; i < MAX_POS_CARTS; i++) {
    state().addToCart(product(String(i)))
    assert.equal(state().createCart(), true)
  }
  state().addToCart(product('last'))
  assert.equal(state().createCart(), false)
  assert.equal(state().suspendedCarts.length, MAX_POS_CARTS - 1)
  const ids = [state().activeCartId, ...state().suspendedCarts.map(cart => cart.id)]
  for (const id of ids) state().switchCart(id)
  assert.ok(displayRequests.every(url => url === '/api/customer-display/state'))
})

test('pending gift voucher recovery prevents switching, creating and deleting baskets', () => {
  state().addToCart(product('a'))
  const first = state().activeCartId
  state().createCart()
  const second = state().activeCartId
  state().addToCart(product('b'))
  storage.setItem(PENDING_VOUCHER_CHECKOUT, JSON.stringify({ posCartId: second }))
  assert.equal(state().createCart(), false)
  state().switchCart(first)
  state().removeCart(second)
  state().removeCart(first)
  assert.equal(state().activeCartId, second)
  assert.equal(state().suspendedCarts.length, 1)
  storage.removeItem(PENDING_VOUCHER_CHECKOUT)
  state().completeCart(second)
  assert.equal(state().activeCartId, first)
  // A recovered result for an already removed basket cannot erase this customer.
  state().completeCart(second)
  assert.equal(state().cartItems[0].variantId, 'a')
})

test('persisted baskets validate their identity and contents before restoring', () => {
  state().addToCart(product('a'))
  state().setSelectedCustomer(customer)
  state().setCustomTotal(80)
  state().createCart()
  state().addToCart(product('b', 20))
  flushPosCarts()
  const saved = readSavedCarts()!
  assert.equal(saved.carts.length, 2)
  assert.equal(saved.activeId, state().activeCartId)
  assert.equal(saved.carts.find(cart => cart.selectedCustomer)?.customTotal, 80)
  for (const bad of [
    { ...saved, version: 2 }, { ...saved, activeId: 'missing' }, { ...saved, carts: [] },
    { ...saved, carts: [saved.carts[0], saved.carts[0]] },
    { ...saved, carts: [{ ...saved.carts[0], discountAmount: -1 }] },
  ]) {
    storage.setItem(POS_CARTS_STORAGE_KEY, JSON.stringify(bad))
    assert.equal(readSavedCarts(), null)
  }
  storage.setItem(POS_CARTS_STORAGE_KEY, '{broken')
  assert.equal(readSavedCarts(), null)
})

test('unchanged windows do not overwrite saved baskets on unload', () => {
  state().addToCart(product('a'))
  flushPosCarts()
  const priorWrites = storage.writes
  flushPosCarts()
  window.dispatchEvent(new Event('beforeunload'))
  assert.equal(storage.writes, priorWrites)
})

test('switching identical baskets still updates the displayed cashier', () => {
  state().updateSystemSettings({ cashierId: 'a', cashierName: 'Ahmet Kaya' })
  state().addToCart(product('same'))
  const first = state().activeCartId
  state().createCart()
  state().addToCart(product('same'))
  state().updateSystemSettings({ cashierId: 'b', cashierName: 'Ayşe Demir' })
  assert.equal(JSON.parse(storage.getItem('pos_customer_display_state')!).cashierName, 'Ayşe Demir')
  state().switchCart(first)
  assert.equal(JSON.parse(storage.getItem('pos_customer_display_state')!).cashierName, 'Ahmet Kaya')
})

test('hundreds of completed customers reuse Sepet 1 instead of advancing a daily counter', () => {
  for (let sale = 0; sale < 150; sale++) {
    assert.equal(state().activeCartNumber, 1)
    const paidId = state().activeCartId
    state().addToCart(product('a'))
    state().completeCart(paidId)
    assert.equal(state().activeCartNumber, 1)
    assert.notEqual(state().activeCartId, paidId)
    state().addToCart(product('delayed'), paidId)
    assert.equal(state().cartItems.length, 0, 'Reusing a label must not reuse the old basket identity')
  }
  assert.deepEqual(readSavedCarts()?.carts.map(cart => cart.number), [1])
})

test('a freed number is reused without renaming waiting customers or changing their cashiers', () => {
  for (let number = 1; number <= MAX_POS_CARTS; number++) {
    state().updateSystemSettings({ cashierId: `cashier-${number}`, cashierName: `Kasiyer Adı ${number}` })
    state().addToCart(product(`item-${number}`))
    if (number < MAX_POS_CARTS) assert.equal(state().createCart(), true)
  }
  const before = state().suspendedCarts.map(cart => ({ id: cart.id, number: cart.number, cashier: cart.cashierId }))
  const removed = before.find(cart => cart.number === 2)!
  state().removeCart(removed.id)
  state().createCart()
  assert.equal(state().activeCartNumber, 2)
  assert.notEqual(state().activeCartId, removed.id)
  for (const old of before.filter(cart => cart.id !== removed.id)) {
    const preserved = state().suspendedCarts.find(cart => cart.id === old.id)!
    assert.equal(preserved.number, old.number)
    assert.equal(preserved.cashierId, old.cashier)
  }
  const numbers = readSavedCarts()!.carts.map(cart => cart.number).sort((a, b) => a - b)
  assert.deepEqual(numbers, Array.from({ length: MAX_POS_CARTS }, (_, index) => index + 1))
})

test('older high basket labels are restored into free slots while IDs, customers and rates survive', () => {
  state().addToCart(product('a'))
  state().setSelectedCustomer(customer)
  state().applyDiscount(20)
  state().createCart()
  state().addToCart(product('b'))
  state().createCart()
  const saved = readSavedCarts()!
  const legacy = {
    ...saved, nextNumber: 102,
    carts: saved.carts.map((cart, index) => ({ ...cart, number: [100, 2, 101][index] })),
  }
  storage.setItem(POS_CARTS_STORAGE_KEY, JSON.stringify(legacy))
  const restored = readSavedCarts()!
  assert.equal(restored.activeId, saved.activeId)
  assert.deepEqual(restored.carts.map(cart => cart.number).sort(), [1, 2, 3])
  assert.equal(restored.carts.find(cart => cart.id === legacy.carts[1].id)?.number, 2)
  for (const old of legacy.carts) {
    const { number: _oldNumber, ...oldContents } = old
    const { number: _newNumber, ...restoredContents } = restored.carts.find(cart => cart.id === old.id)!
    assert.deepEqual(restoredContents, oldContents)
  }
})

test('customer display follows the active basket including an empty basket just after payment', () => {
  const { syncCustomerDisplay } = require('../src/renderer/src/utils/customerDisplaySync') as typeof import('../src/renderer/src/utils/customerDisplaySync')
  state().updateSystemSettings({ cashierId: 'a', cashierName: 'Ahmet Kaya' })
  state().addToCart(product('shirt', 200))
  state().setSelectedCustomer(customer)
  state().applyDiscount(20)
  const first = state().activeCartId
  syncCustomerDisplay({ status: 'completed', cartItems: state().cartItems, total: 180 })
  state().createCart()
  const second = state().activeCartId
  const display = () => JSON.parse(storage.getItem('pos_customer_display_state')!)
  assert.equal(display().status, 'idle')
  assert.deepEqual(display().cartItems, [])
  assert.equal(display().selectedCustomer, null)
  assert.equal(display().total, 0)
  state().updateSystemSettings({ cashierId: 'b', cashierName: 'Ayşe Demir' })
  state().addToCart(product('trousers', 750))
  assert.equal(display().cashierName, 'Ayşe Demir')
  assert.equal(display().total, 750)
  state().switchCart(first)
  assert.equal(display().cashierName, 'Ahmet Kaya')
  assert.equal(display().cartItems[0].variantId, 'shirt')
  assert.equal(display().total, 180)
  assert.equal(display().selectedCustomer.id, customer.id)
  state().switchCart(second)
  assert.equal(display().cashierName, 'Ayşe Demir')
  assert.equal(display().cartItems[0].variantId, 'trousers')
  assert.equal(display().total, 750)
  assert.equal(display().selectedCustomer, null)
  syncCustomerDisplay({ status: 'completed', cartItems: [], total: 0 })
  syncActiveCartToDisplay(true)
  assert.equal(display().status, 'cart', 'Returning to POS restores the active basket even when its contents did not change')
  assert.equal(display().cartItems[0].variantId, 'trousers')
})

test('checkout waits for every barcode response in that basket and freezes edits while posting', () => {
  state().addToCart(product('first'))
  const first = state().activeCartId
  assert.equal(state().beginCartScan(first), true)
  assert.equal(state().beginCartScan(first), true)
  assert.equal(state().beginCheckout(first), false)
  state().endCartScan(first)
  assert.equal(state().beginCheckout(first), false)
  state().endCartScan(first)
  assert.equal(state().beginCheckout(first), true)
  assert.equal(state().beginCheckout(first), false, 'Repeated submissions cannot start another payment')
  assert.equal(state().beginCartScan(first), false)
  assert.equal(state().createCart(), false)
  state().addToCart(product('extra'))
  state().updateQuantity('first', 3)
  state().removeFromCart('first')
  state().clearCart()
  state().setSelectedCustomer(customer)
  state().setExchange({ saleId: 'original', credit: 100 })
  state().setCustomTotal(1)
  state().applyDiscount(10)
  state().applyCampaign({ id: 'ten', name: '%10', type: 'PERCENTAGE', value: 10 })
  state().removeCart(first)
  assert.equal(state().activeCartId, first)
  assert.equal(state().cartItems.length, 1)
  assert.equal(state().cartItems[0].quantity, 1)
  assert.equal(state().getTotal(), 100)
  assert.equal(state().selectedCustomer, null)
  assert.equal(state().exchange, null)
  state().completeCart(first)
  assert.equal(state().hasUnfinishedPosWork(), true, 'Installing an update must wait for checkout finalization')
  state().endCheckout(first)
  assert.equal(state().hasUnfinishedPosWork(), false)
})

test('a slow scan in a waiting basket does not prevent a different customer from paying', () => {
  state().addToCart(product('first'))
  const first = state().activeCartId
  state().beginCartScan(first)
  state().createCart()
  state().addToCart(product('second'))
  const second = state().activeCartId
  assert.equal(state().beginCheckout(second), true)
  state().switchCart(first)
  assert.equal(state().activeCartId, second)
  state().completeCart(second)
  state().endCheckout(second)
  assert.equal(state().beginCheckout(first), false)
  state().addToCart(product('late'), first)
  state().endCartScan(first)
  assert.equal(state().beginCheckout(first), true)
  state().endCheckout(first)
})

test('update eligibility covers waiting customers, scans and uncertain voucher transactions', () => {
  assert.equal(state().hasUnfinishedPosWork(), false)
  state().addToCart(product('a'))
  state().createCart()
  assert.equal(state().cartItems.length, 0)
  assert.equal(state().hasUnfinishedPosWork(), true)
  state().removeCart(state().suspendedCarts[0].id)
  assert.equal(state().hasUnfinishedPosWork(), false)
  state().beginCartScan(state().activeCartId)
  assert.equal(state().hasUnfinishedPosWork(), true)
  state().endCartScan(state().activeCartId)
  for (const key of [PENDING_VOUCHER_CHECKOUT, 'pos_pending_voucher_issue']) {
    storage.setItem(key, '{}')
    assert.equal(state().hasUnfinishedPosWork(), true)
    storage.removeItem(key)
  }
  assert.equal(state().hasUnfinishedPosWork(), false)
  state().beginCartScan(state().activeCartId)
  state().addToCart(product('a'))
  flushPosCarts()
  const saved = JSON.parse(storage.getItem(POS_CARTS_STORAGE_KEY)!)
  assert.equal(saved.pendingCartScans, undefined, 'Network operations are not restored as permanent locks after restart')
  state().endCartScan(state().activeCartId)
})
