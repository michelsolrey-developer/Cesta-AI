// Hook that handles the post-3DS bank callback URL params.
// Extracted so it can be unit-tested independently of AppPage.

import { useEffect, useRef } from 'react'
import type { Session } from '@supabase/supabase-js'
import { getCheckoutEstado } from '../lib/api'
import { useCartStore } from '../store/cartStore'

// ── Exported for unit-testing without React ───────────────────────────────────
export interface PollOptions {
  token: string
  setCheckoutStep: (step: any) => void
  showToast: (msg: string) => void
  maxAttempts?: number
  intervalMs?: number
  /** Injectable scheduler — defaults to setTimeout; override in tests */
  schedule?: (fn: () => void, ms: number) => void
}

export async function pollCheckoutEstado({
  token,
  setCheckoutStep,
  showToast,
  maxAttempts = 12,
  intervalMs = 2500,
  schedule = setTimeout,
}: PollOptions): Promise<void> {
  let attempts = 0

  const poll = async (): Promise<void> => {
    try {
      const estado = await getCheckoutEstado(token)
      if (estado.orderId || estado.estado === 'completed') {
        useCartStore.getState().patchCheckoutData({ checkoutId: estado.orderId ?? '' })
        setCheckoutStep('confirmado')
        return
      }
      if (estado.estado === 'failed') {
        showToast('Error al confirmar el pedido')
        setCheckoutStep(null)
        return
      }
    } catch {
      // network error — keep polling
    }

    attempts++
    if (attempts < maxAttempts) {
      await new Promise<void>((resolve) => schedule(resolve, intervalMs))
      await poll()
    } else {
      setCheckoutStep('confirmado')
    }
  }

  await poll()
}

// ─────────────────────────────────────────────────────────────────────────────

interface HookOptions {
  session: Session | null
  checkoutOk: string | null
  checkoutKo: string | null
  openCart: () => void
  setCheckoutStep: (step: any) => void
  showToast: (msg: string) => void
  onCleanUrl: () => void
  maxAttempts?: number
  intervalMs?: number
}

export function use3DSCallback({
  session,
  checkoutOk,
  checkoutKo,
  openCart,
  setCheckoutStep,
  showToast,
  onCleanUrl,
  maxAttempts = 12,
  intervalMs = 2500,
}: HookOptions) {
  const handledRef = useRef(false)

  useEffect(() => {
    if (!session || handledRef.current) return
    if (!checkoutOk && !checkoutKo) return

    handledRef.current = true
    onCleanUrl()

    if (checkoutKo) {
      showToast('Pago cancelado')
      return
    }

    openCart()
    setCheckoutStep('polling')

    pollCheckoutEstado({
      token: session.access_token,
      setCheckoutStep,
      showToast,
      maxAttempts,
      intervalMs,
    })
  }, [session]) // eslint-disable-line react-hooks/exhaustive-deps
}
