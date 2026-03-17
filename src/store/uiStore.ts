import { create } from 'zustand'
import type { Lista } from '../types'

export type ToastType = 'default' | 'success' | 'error' | 'info'

interface UiStore {
  modoSeleccion: boolean
  seleccionIds: Set<string>
  listaActualId: string | null
  topbarTitle: string
  statusMsg: string
  statusError: boolean
  toastMsg: string
  toastType: ToastType
  toastVisible: boolean
  modalListaOpen: boolean
  modalListaData: Lista | null
  toggleSeleccionMode(): void
  toggleItemSelection(id: string): void
  toggleSelectAll(allIds: string[]): void
  clearSelection(): void
  setListaActual(id: string | null, nombre?: string): void
  setStatus(msg: string, error?: boolean): void
  showToast(msg: string, type?: ToastType): void
  hideToast(): void
  openListaModal(lista: Lista): void
  closeListaModal(): void
}

function inferType(msg: string): ToastType {
  if (msg.startsWith('✓') || msg.startsWith('✅')) return 'success'
  if (/^(error|⚠️|fallo|no se pudo)/i.test(msg.trim())) return 'error'
  return 'default'
}

export const useUiStore = create<UiStore>((set, get) => ({
  modoSeleccion: false,
  seleccionIds: new Set<string>(),
  listaActualId: null,
  topbarTitle: 'Nueva compra',
  statusMsg: 'Conectando…',
  statusError: false,
  toastMsg: '',
  toastType: 'default',
  toastVisible: false,
  modalListaOpen: false,
  modalListaData: null,

  toggleSeleccionMode() {
    set((state) => ({
      modoSeleccion: !state.modoSeleccion,
      seleccionIds: new Set<string>(),
    }))
  },

  toggleItemSelection(id) {
    const current = get().seleccionIds
    const next = new Set(current)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    set({ seleccionIds: next })
  },

  toggleSelectAll(allIds) {
    const current = get().seleccionIds
    const allSelected = allIds.every((id) => current.has(id))
    if (allSelected) {
      set({ seleccionIds: new Set<string>() })
    } else {
      set({ seleccionIds: new Set(allIds) })
    }
  },

  clearSelection() {
    set({ seleccionIds: new Set<string>() })
  },

  setListaActual(id, nombre) {
    set({
      listaActualId: id,
      topbarTitle: nombre ?? (id ? nombre ?? 'Nueva compra' : 'Nueva compra'),
    })
    if (!id) {
      set({ topbarTitle: 'Nueva compra' })
    } else if (nombre) {
      set({ topbarTitle: nombre })
    }
  },

  setStatus(msg, error = false) {
    set({ statusMsg: msg, statusError: error })
  },

  showToast(msg, type) {
    set({ toastMsg: msg, toastType: type ?? inferType(msg), toastVisible: true })
  },

  hideToast() {
    set({ toastVisible: false })
  },

  openListaModal(lista) {
    set({ modalListaOpen: true, modalListaData: lista })
  },

  closeListaModal() {
    set({ modalListaOpen: false, modalListaData: null })
  },
}))
