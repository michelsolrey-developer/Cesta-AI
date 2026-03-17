import { useState, useRef, useEffect, useCallback } from 'react'
import { marked } from 'marked'
import type { User } from '@supabase/supabase-js'
import styles from './ChatArea.module.css'
import { EmptyState } from './EmptyState'
import { Message } from './Message'
import { TypingIndicator } from './TypingIndicator'
import { ProductsPreview } from './ProductsPreview'
import { useCartStore } from '../../store/cartStore'
import { useUiStore } from '../../store/uiStore'
import { useApiToken } from '../../hooks/useApiToken'
import { sendChat } from '../../lib/api'
import type { ChatMessage, ListaItem } from '../../types'

interface ChatEntry {
  id: string
  tipo: 'user' | 'bot'
  html: string
  time: string
  productGrid?: { items: ListaItem[]; listaNombre?: string; autoAdded?: boolean }
}

interface ChatAreaProps {
  user: User
  onListaUpdated?: () => void
  onListaNombreChanged?: (id: string, nombre: string) => void
}

export function ChatArea({ user, onListaUpdated, onListaNombreChanged }: ChatAreaProps) {
  const [messages, setMessages] = useState<ChatEntry[]>([])
  const [typing, setTyping] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const [sending, setSending] = useState(false)
  const chatRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const historialRef = useRef<ChatMessage[]>([])

  const { cartItems, addItems } = useCartStore()
  const { setStatus, showToast } = useUiStore()
  const getToken = useApiToken()

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight
    }
  }, [messages, typing])

  function hora() {
    return new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  }

  function autoResize(el: HTMLTextAreaElement) {
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 120) + 'px'
  }

  const enviarPedido = useCallback(async (texto?: string) => {
    const msg = (texto ?? inputValue).trim()
    if (!msg || sending) return

    setInputValue('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    setSending(true)

    const userEntry: ChatEntry = {
      id: `u-${Date.now()}`,
      tipo: 'user',
      html: msg,
      time: hora(),
    }
    setMessages((prev) => [...prev, userEntry])
    setTyping(true)
    setStatus('El agente está procesando…')

    try {
      const token = await getToken()
      const data = await sendChat(token, msg, historialRef.current, cartItems)
      setTyping(false)

      let htmlRespuesta = marked.parse(data.respuesta || '') as string

      const botEntry: ChatEntry = {
        id: `b-${Date.now()}`,
        tipo: 'bot',
        html: htmlRespuesta,
        time: hora(),
      }

      if (data.accion === 'nuevo_pedido' && data.productosABuscar && data.productosABuscar.length > 0) {
        botEntry.productGrid = {
          items: data.productosABuscar,
          listaNombre: data.listaNombre,
          autoAdded: !!data.autoAgregar,
        }
        if (data.listaId && data.listaNombre && onListaNombreChanged) {
          onListaNombreChanged(data.listaId, data.listaNombre)
        }
        setStatus(`Lista guardada · ${data.productosABuscar.length} productos`)
        onListaUpdated?.()

        // Auto-add to cart when agent confirms intent (e.g. "añádelo al carrito")
        if (data.autoAgregar) {
          addItems(data.productosABuscar)
          showToast(`✓ ${data.productosABuscar.length} productos añadidos al carrito`)
        }
      } else if (data.accion === 'ninguna') {
        // If autoAgregar=true with no new products, add the last shown product grid
        if (data.autoAgregar) {
          setMessages((prev) => {
            const lastGrid = [...prev].reverse().find((e) => e.productGrid)
            if (lastGrid?.productGrid) {
              const { items } = lastGrid.productGrid
              addItems(items)
              showToast(`✓ ${items.length} productos añadidos al carrito`)
              // Mark that grid as auto-added so button reflects state
              return prev.map((e) =>
                e.id === lastGrid.id
                  ? { ...e, productGrid: { ...e.productGrid!, autoAdded: true } }
                  : e
              )
            }
            return prev
          })
        }
        setStatus('Listo')
      }

      if (data.accion === 'modificar_carrito' && data.carritoActualizado) {
        const updated = data.carritoActualizado.map((updatedItem) => {
          const existing = cartItems.find((c) => c.id === updatedItem.id)
          return {
            ...updatedItem,
            mercadona: existing?.mercadona ?? null,
            seleccionado: existing?.seleccionado ?? true,
          }
        })
        useCartStore.setState({ cartItems: updated })
      }

      setMessages((prev) => [...prev, botEntry])

      historialRef.current = [
        ...historialRef.current,
        { role: 'user' as const, content: msg },
        { role: 'assistant' as const, content: data.respuesta || '' },
      ].slice(-20)
    } catch (err) {
      setTyping(false)
      const errMsg = err instanceof Error ? err.message : 'Error desconocido'
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          tipo: 'bot',
          html: `⚠️ ${errMsg}`,
          time: hora(),
        },
      ])
      setStatus('Error de conexión', true)
    }

    setSending(false)
    textareaRef.current?.focus()
  }, [inputValue, sending, cartItems, getToken, addItems, setStatus, showToast, onListaUpdated, onListaNombreChanged])

  const userInitial = user.email?.[0]?.toUpperCase() ?? 'U'

  return (
    <>
      <div
        className={styles.chatArea}
        ref={chatRef}
        id="chatArea"
        role="log"
        aria-live="polite"
        aria-label="Conversación"
      >
        {messages.length === 0 && !typing ? (
          <EmptyState onExample={(text) => enviarPedido(text)} />
        ) : (
          <>
            {messages.map((entry) => (
              <div key={entry.id} className={styles.messageGroup}>
                <Message
                  tipo={entry.tipo}
                  html={entry.html}
                  time={entry.time}
                  userInitial={userInitial}
                />
                {entry.productGrid && (
                  <ProductsPreview
                    items={entry.productGrid.items}
                    listaNombre={entry.productGrid.listaNombre}
                    initialAdded={entry.productGrid.autoAdded}
                  />
                )}
              </div>
            ))}
            {typing && <TypingIndicator />}
          </>
        )}
      </div>

      <div className={styles.inputArea}>
        <div className={styles.inputCard}>
          <div className={styles.inputHints} role="group" aria-label="Sugerencias rápidas">
            <button className={styles.hint} onClick={() => enviarPedido('leche entera, pan y huevos')}>🥛 Básicos</button>
            <button className={styles.hint} onClick={() => enviarPedido('frutas y verduras de temporada')}>🥦 Frutas</button>
            <button className={styles.hint} onClick={() => enviarPedido('productos de limpieza para el hogar')}>🧹 Limpieza</button>
            <button className={styles.hint} onClick={() => enviarPedido('ingredientes para hacer pizza casera')}>🍕 Pizza</button>
          </div>
          <label htmlFor="inputField" className="sr-only">Mensaje al agente</label>
          <textarea
            ref={textareaRef}
            className={styles.inputField}
            id="inputField"
            placeholder="Dime qué necesitas comprar…"
            rows={1}
            autoComplete="off"
            spellCheck
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value)
              autoResize(e.target)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                enviarPedido()
              }
            }}
          />
          <div className={styles.inputFooter}>
            <div className={styles.inputFooterLeft} />
            <button
              className={styles.btnSend}
              id="btnSend"
              onClick={() => enviarPedido()}
              aria-label="Enviar mensaje"
              disabled={sending}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
