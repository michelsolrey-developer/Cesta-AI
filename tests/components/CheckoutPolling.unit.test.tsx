// TDD tests for src/hooks/use3DSCallback.ts
//
// Two test suites:
//  1. pollCheckoutEstado — pure async function, no React, no fake timers
//  2. use3DSCallback hook — React lifecycle (renderHook), tests state transitions

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// ── Mock getCheckoutEstado ────────────────────────────────────────────────────
const mockGetCheckoutEstado = vi.fn()
vi.mock('../../src/lib/api', () => ({
  getCheckoutEstado: (...args: any[]) => mockGetCheckoutEstado(...args),
}))

// ── Import after mocks ────────────────────────────────────────────────────────
import { pollCheckoutEstado, use3DSCallback } from '../../src/hooks/use3DSCallback'
import { useCartStore } from '../../src/store/cartStore'

// Minimal fake Session shape
const fakeSession = {
  access_token: 'test-token',
  user: { id: 'user-1', email: 'a@b.com' },
} as any

function makeCallbacks() {
  return {
    openCart: vi.fn(),
    setCheckoutStep: vi.fn(),
    showToast: vi.fn(),
    onCleanUrl: vi.fn(),
  }
}

// ── Schedule that resolves immediately (no real delay) ────────────────────────
const immediateSchedule = (fn: () => void, _ms: number) => fn()

// ─────────────────────────────────────────────────────────────────────────────
// Suite 1: pollCheckoutEstado — pure function, no React
// ─────────────────────────────────────────────────────────────────────────────

describe('pollCheckoutEstado', () => {
  beforeEach(() => {
    useCartStore.setState({ checkoutData: {} })
    mockGetCheckoutEstado.mockReset()
  })

  it('sets "confirmado" immediately when estado returns orderId', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: 'ORD-1', estado: 'completed' })
    const setCheckoutStep = vi.fn()
    await pollCheckoutEstado({ token: 'tok', setCheckoutStep, showToast: vi.fn(), schedule: immediateSchedule })
    expect(setCheckoutStep).toHaveBeenCalledWith('confirmado')
    expect(useCartStore.getState().checkoutData.checkoutId).toBe('ORD-1')
  })

  it('sets "confirmado" when estado field is "completed"', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: null, estado: 'completed' })
    const setCheckoutStep = vi.fn()
    await pollCheckoutEstado({ token: 'tok', setCheckoutStep, showToast: vi.fn(), schedule: immediateSchedule })
    expect(setCheckoutStep).toHaveBeenCalledWith('confirmado')
  })

  it('resets step and shows toast when estado is "failed"', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: null, estado: 'failed' })
    const setCheckoutStep = vi.fn()
    const showToast = vi.fn()
    await pollCheckoutEstado({ token: 'tok', setCheckoutStep, showToast, schedule: immediateSchedule })
    expect(showToast).toHaveBeenCalledWith('Error al confirmar el pedido')
    expect(setCheckoutStep).toHaveBeenLastCalledWith(null)
  })

  it('retries and sets "confirmado" on second attempt', async () => {
    let calls = 0
    mockGetCheckoutEstado.mockImplementation(async () => {
      calls++
      if (calls === 1) return { orderId: null, estado: 'pending' }
      return { orderId: 'ORD-late', estado: 'completed' }
    })
    const setCheckoutStep = vi.fn()
    await pollCheckoutEstado({ token: 'tok', setCheckoutStep, showToast: vi.fn(), maxAttempts: 5, schedule: immediateSchedule })
    expect(calls).toBeGreaterThanOrEqual(2)
    const steps = setCheckoutStep.mock.calls.map((c: any[]) => c[0])
    expect(steps).toContain('confirmado')
  })

  it('falls back to "confirmado" after exhausting maxAttempts', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: null, estado: 'pending' })
    const setCheckoutStep = vi.fn()
    await pollCheckoutEstado({ token: 'tok', setCheckoutStep, showToast: vi.fn(), maxAttempts: 3, schedule: immediateSchedule })
    const steps = setCheckoutStep.mock.calls.map((c: any[]) => c[0])
    expect(steps[steps.length - 1]).toBe('confirmado')
  })

  it('keeps polling through network errors and eventually confirms', async () => {
    let calls = 0
    mockGetCheckoutEstado.mockImplementation(async () => {
      calls++
      if (calls < 3) throw new Error('network error')
      return { orderId: 'ORD-recovered', estado: 'completed' }
    })
    const setCheckoutStep = vi.fn()
    await pollCheckoutEstado({ token: 'tok', setCheckoutStep, showToast: vi.fn(), maxAttempts: 5, schedule: immediateSchedule })
    expect(calls).toBeGreaterThanOrEqual(3)
    expect(setCheckoutStep).toHaveBeenCalledWith('confirmado')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Suite 2: use3DSCallback hook — React lifecycle
// ─────────────────────────────────────────────────────────────────────────────

describe('use3DSCallback (hook)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useCartStore.setState({ cartItems: [], cartOpen: false, checkoutStep: null, checkoutData: {} })
    mockGetCheckoutEstado.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('does nothing when session is null', async () => {
    const cbs = makeCallbacks()
    renderHook(() =>
      use3DSCallback({ session: null, checkoutOk: '1', checkoutKo: null, ...cbs })
    )
    await act(() => vi.runAllTimersAsync())
    expect(cbs.openCart).not.toHaveBeenCalled()
    expect(mockGetCheckoutEstado).not.toHaveBeenCalled()
  })

  it('does nothing when no checkout params present', async () => {
    const cbs = makeCallbacks()
    renderHook(() =>
      use3DSCallback({ session: fakeSession, checkoutOk: null, checkoutKo: null, ...cbs })
    )
    await act(() => vi.runAllTimersAsync())
    expect(cbs.openCart).not.toHaveBeenCalled()
  })

  it('cleans URL and opens cart on checkout_ok', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: 'ORD-2', estado: 'completed' })
    const cbs = makeCallbacks()
    await act(async () => {
      renderHook(() =>
        use3DSCallback({ session: fakeSession, checkoutOk: '1', checkoutKo: null, ...cbs, maxAttempts: 2, intervalMs: 100 })
      )
      await vi.runAllTimersAsync()
    })
    expect(cbs.onCleanUrl).toHaveBeenCalledOnce()
    expect(cbs.openCart).toHaveBeenCalledOnce()
  })

  it('sets "polling" step first on checkout_ok', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: 'ORD-3', estado: 'completed' })
    const cbs = makeCallbacks()
    await act(async () => {
      renderHook(() =>
        use3DSCallback({ session: fakeSession, checkoutOk: '1', checkoutKo: null, ...cbs, maxAttempts: 2, intervalMs: 100 })
      )
      await vi.runAllTimersAsync()
    })
    const steps = cbs.setCheckoutStep.mock.calls.map((c: any[]) => c[0])
    expect(steps[0]).toBe('polling')
  })

  it('shows toast and does NOT poll on checkout_ko', async () => {
    const cbs = makeCallbacks()
    await act(async () => {
      renderHook(() =>
        use3DSCallback({ session: fakeSession, checkoutOk: null, checkoutKo: '1', ...cbs })
      )
      await vi.runAllTimersAsync()
    })
    expect(cbs.showToast).toHaveBeenCalledWith('Pago cancelado')
    expect(cbs.openCart).not.toHaveBeenCalled()
    expect(mockGetCheckoutEstado).not.toHaveBeenCalled()
  })

  it('does not re-run if session changes after first run', async () => {
    mockGetCheckoutEstado.mockResolvedValue({ orderId: 'ORD-5', estado: 'completed' })
    const cbs = makeCallbacks()
    const { rerender } = renderHook(
      ({ sess }) =>
        use3DSCallback({ session: sess, checkoutOk: '1', checkoutKo: null, ...cbs, maxAttempts: 2, intervalMs: 100 }),
      { initialProps: { sess: fakeSession } }
    )
    await act(() => vi.runAllTimersAsync())
    const callsAfterFirst = cbs.openCart.mock.calls.length

    rerender({ sess: { ...fakeSession, access_token: 'new-token' } as any })
    await act(() => vi.runAllTimersAsync())

    expect(cbs.openCart).toHaveBeenCalledTimes(callsAfterFirst)
  })
})
