export interface MercadonaProducto {
  id: string | number
  nombre: string
  imagen?: string
  precioStr?: string
  precio?: number
  url?: string
}

export interface ListaItem {
  nombre: string
  cantidad: number
  unidad?: string
  mercadona?: MercadonaProducto | null
}

export interface CartItem extends ListaItem {
  id: string
  seleccionado: boolean
}

export interface Lista {
  id: string
  nombre: string
  items: ListaItem[]
  createdAt: string
  esRecurrente?: boolean
  frecuenciaDias?: number
  activa?: boolean
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ChatResponse {
  accion: 'nuevo_pedido' | 'modificar_carrito' | 'respuesta_texto' | 'ninguna'
  respuesta: string
  productosABuscar?: ListaItem[]
  listaId?: string
  listaNombre?: string
  carritoActualizado?: CartItem[]
  autoAgregar?: boolean
  seleccionados?: 'todos' | 'ninguno' | string[] | null
}

export interface Perfil {
  id: string
  email: string
  codigo_postal?: string
  supermercado_pref?: string
  alergias?: string[]
  tieneCredenciales?: boolean
}

export interface Compra {
  id: string
  nombre?: string
  estado: 'completada' | 'pendiente' | 'ejecutando' | 'error'
  total?: number
  createdAt: string
  supermercado?: string
}

export interface Direccion {
  id: string
  alias?: string
  street: string
  city: string
  postalCode: string
  // Raw fields passed back to backend for full delivery-info payload
  addressRaw?: string
  addressDetail?: string
  comments?: string
  latitude?: string
  longitude?: string
  enteredManually?: boolean
  permanentAddress?: boolean
}

export interface Slot {
  id: string
  date: string
  timeFrom: string
  timeTo: string
  price: number
  // Raw fields passed back to backend for full delivery-info payload
  startIso?: string
  endIso?: string
  available?: boolean
  open?: boolean
  timezone?: string
}

export interface Tarjeta {
  id: string
  brand: string
  last4: string
  isDefault?: boolean
}

export interface AuthParams {
  URL_Base: string
  [key: string]: string
}

export interface ConfirmarResult {
  confirmed?: boolean
  orderId?: string
  authRequired?: boolean
  authParams?: AuthParams
}

export interface EstadoResult {
  orderId?: string
  estado?: string
}

export type CheckoutStep = null | 'polling' | 'direccion' | 'slot' | 'telefono' | 'pago' | 'confirmado'

export interface CheckoutData {
  checkoutId?: string
  direcciones?: Direccion[]
  slots?: Slot[]
  tarjetas?: Tarjeta[]
  selectedAddressId?: string
  selectedSlotId?: string
  selectedSlotDate?: string
  selectedTarjetaId?: string
  totalPagado?: number
  phoneSet?: boolean
}
