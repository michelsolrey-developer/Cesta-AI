import { describe, it, expect, beforeEach } from 'vitest'
import { useUiStore } from '../../src/store/uiStore'
import type { Lista } from '../../src/types'

const sampleLista: Lista = {
  id: 'lista-1',
  nombre: 'Compra semana',
  items: [],
  createdAt: '2025-01-01T00:00:00Z',
}

beforeEach(() => {
  useUiStore.setState({
    modoSeleccion: false,
    seleccionIds: new Set<string>(),
    listaActualId: null,
    topbarTitle: 'Nueva compra',
    statusMsg: 'Conectando…',
    statusError: false,
    toastMsg: '',
    toastVisible: false,
    modalListaOpen: false,
    modalListaData: null,
  })
})

describe('uiStore', () => {
  it('toggleSeleccionMode() twice → back to false, seleccionIds empty both times', () => {
    useUiStore.getState().toggleSeleccionMode()
    expect(useUiStore.getState().modoSeleccion).toBe(true)
    expect(useUiStore.getState().seleccionIds.size).toBe(0)
    useUiStore.getState().toggleSeleccionMode()
    expect(useUiStore.getState().modoSeleccion).toBe(false)
    expect(useUiStore.getState().seleccionIds.size).toBe(0)
  })

  it('toggleItemSelection("a") → Set has "a"', () => {
    useUiStore.getState().toggleItemSelection('a')
    expect(useUiStore.getState().seleccionIds.has('a')).toBe(true)
  })

  it('toggleItemSelection("a") twice → Set is empty', () => {
    useUiStore.getState().toggleItemSelection('a')
    useUiStore.getState().toggleItemSelection('a')
    expect(useUiStore.getState().seleccionIds.size).toBe(0)
  })

  it('toggleSelectAll(["a","b","c"]) → Set has 3 items', () => {
    useUiStore.getState().toggleSelectAll(['a', 'b', 'c'])
    expect(useUiStore.getState().seleccionIds.size).toBe(3)
  })

  it('toggleSelectAll(["a","b","c"]) when all already selected → clears', () => {
    useUiStore.getState().toggleSelectAll(['a', 'b', 'c'])
    useUiStore.getState().toggleSelectAll(['a', 'b', 'c'])
    expect(useUiStore.getState().seleccionIds.size).toBe(0)
  })

  it('clearSelection() → Set empty', () => {
    useUiStore.getState().toggleSelectAll(['x', 'y'])
    useUiStore.getState().clearSelection()
    expect(useUiStore.getState().seleccionIds.size).toBe(0)
  })

  it('setListaActual("x", "Mi lista") → listaActualId: "x", topbarTitle: "Mi lista"', () => {
    useUiStore.getState().setListaActual('x', 'Mi lista')
    const { listaActualId, topbarTitle } = useUiStore.getState()
    expect(listaActualId).toBe('x')
    expect(topbarTitle).toBe('Mi lista')
  })

  it('setListaActual(null) → listaActualId: null, topbarTitle: "Nueva compra"', () => {
    useUiStore.getState().setListaActual('x', 'Mi lista')
    useUiStore.getState().setListaActual(null)
    const { listaActualId, topbarTitle } = useUiStore.getState()
    expect(listaActualId).toBeNull()
    expect(topbarTitle).toBe('Nueva compra')
  })

  it('setStatus("ok") → statusMsg: "ok", statusError: false', () => {
    useUiStore.getState().setStatus('ok')
    const { statusMsg, statusError } = useUiStore.getState()
    expect(statusMsg).toBe('ok')
    expect(statusError).toBe(false)
  })

  it('setStatus("err", true) → statusError: true', () => {
    useUiStore.getState().setStatus('err', true)
    expect(useUiStore.getState().statusError).toBe(true)
  })

  it('showToast("hi") → toastVisible: true, toastMsg: "hi"', () => {
    useUiStore.getState().showToast('hi')
    const { toastVisible, toastMsg } = useUiStore.getState()
    expect(toastVisible).toBe(true)
    expect(toastMsg).toBe('hi')
  })

  it('openListaModal(lista) → modalListaOpen: true, modalListaData === lista', () => {
    useUiStore.getState().openListaModal(sampleLista)
    const { modalListaOpen, modalListaData } = useUiStore.getState()
    expect(modalListaOpen).toBe(true)
    expect(modalListaData).toBe(sampleLista)
  })

  it('closeListaModal() → modalListaOpen: false, modalListaData: null', () => {
    useUiStore.getState().openListaModal(sampleLista)
    useUiStore.getState().closeListaModal()
    const { modalListaOpen, modalListaData } = useUiStore.getState()
    expect(modalListaOpen).toBe(false)
    expect(modalListaData).toBeNull()
  })
})
