// Pasa la respuesta de ATC (/c/sportclubs/:id/bookings) a lo mínimo que muestra la app. No se guardan teléfonos ni precios.
export interface Reserva { cancha: string; inicio: string; duracion: number; nombre: string; fijo: boolean; bloqueo: boolean; nota: string | null }

const CANCHAS: Record<string, string> = { '6261': 'C1', '6262': 'C2', '6263': 'C3' }

// ATC informa los fijos con la hora en decimal (20.5 = 20:30) y los únicos con "YYYY-MM-DD HH:MM"
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`

// deno-lint-ignore no-explicit-any
export function normalizar(cuerpo: any): Reserva[] {
  if (!Array.isArray(cuerpo?.data)) throw new Error('ATC devolvió un formato inesperado')
  const out = new Map<number, Reserva>()
  for (const c of cuerpo.data) {
    const cancha = CANCHAS[String(c.id)]
    if (!cancha) continue
    for (const b of [...(c.booking_once ?? []), ...(c.booking_fixed ?? []), ...(c.booking_done ?? [])]) {
      const x = b?.bookeable
      const inicio = typeof x?.datetime_start === 'string' ? x.datetime_start.slice(11, 16) : typeof x?.time === 'number' ? hhmm(x.time) : null
      // si cambia el formato, mejor fallar que mostrar libre una cancha ocupada
      if (!inicio || !Number(x?.duration)) throw new Error('ATC devolvió una reserva con formato inesperado')
      out.set(b.id, {
        cancha, inicio, duracion: Number(x.duration), nombre: String(b.user?.name ?? 'Sin nombre'),
        fijo: Boolean(b.fixed), bloqueo: Boolean(b.blocker), nota: b.note?.text ? String(b.note.text) : null,
      })
    }
  }
  return [...out.values()].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.cancha.localeCompare(b.cancha))
}
