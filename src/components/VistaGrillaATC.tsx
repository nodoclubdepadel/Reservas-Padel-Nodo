import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { textoActualizado } from '../lib/fechas'
import type { Reserva } from '../../supabase/functions/atc-grilla/normalizar'

const CANCHAS = ['C1', 'C2', 'C3']
const ALTO = 36 // px por cada media hora
const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** Grilla igual a la de ATC: cada reserva con su inicio y duración reales */
export default function VistaGrillaATC({ fecha, token, alVencerSesion }: { fecha: string; token: string; alVencerSesion: () => void }) {
  const [datos, setDatos] = useState<{ reservas: Reserva[]; actualizado: string } | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const actual = useRef(fecha)
  actual.current = fecha

  const leer = useCallback(async () => {
    const { data, error } = await supabase.rpc('reservas_nodo_atc_grilla_leer', { p_token: token, p_fecha: fecha })
    if (actual.current !== fecha) return
    if (error) return error.code === '28000' ? alVencerSesion() : setError('No se pudo leer la grilla guardada.')
    setDatos((data as { reservas: Reserva[]; actualizado: string }[])[0] ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha, token])

  useEffect(() => {
    setDatos(null)
    setError(null)
    leer()
  }, [leer])

  async function actualizar() {
    setCargando(true)
    setError(null)
    const { data, error } = await supabase.functions.invoke('atc-grilla', { body: { fecha, token } })
    setCargando(false)
    if (actual.current !== fecha) return
    if (error) {
      const r = (error as { context?: Response }).context
      if (r?.status === 401) return alVencerSesion()
      const detalle = await r?.json?.().catch(() => null)
      return setError(detalle?.error ?? 'No se pudo consultar ATC.')
    }
    setDatos(data)
  }

  const reservas = datos?.reservas ?? []
  const desde = Math.min(min('07:30'), ...reservas.map((r) => min(r.inicio)))
  const hasta = Math.max(min('23:30'), ...reservas.map((r) => min(r.inicio) + r.duracion))
  const marcas = Array.from({ length: Math.ceil((hasta - desde) / 30) }, (_, i) => desde + i * 30)
  const px = (m: number) => (m / 30) * ALTO

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-tinta">
          {datos ? <>Actualizado: <strong className="text-noche">{textoActualizado(datos.actualizado, 'ATC')}</strong></> : 'Sin datos de ATC para este día. Tocá Actualizar.'}
        </p>
        <button onClick={actualizar} disabled={cargando}
          className="shrink-0 rounded-lg bg-escudo px-3 py-2 font-tablero text-lg font-bold leading-none text-white disabled:opacity-70">
          {cargando ? 'Actualizando…' : 'Actualizar'}
        </button>
      </div>
      {error && <p className="rounded-xl bg-rojo/10 px-4 py-3 text-sm font-medium text-rojo">{error}</p>}
      {datos && (
        <div className="overflow-hidden rounded-2xl border border-linea bg-white">
          <div className="grid grid-cols-[3.5rem_repeat(3,1fr)] bg-noche py-2 text-center font-tablero text-2xl font-bold text-white">
            <span />{CANCHAS.map((c) => <span key={c}>{c}</span>)}
          </div>
          <div className="grid grid-cols-[3.5rem_repeat(3,1fr)]">
            <div>{marcas.map((m) => <div key={m} style={{ height: ALTO }} className="border-t border-linea px-2 text-xs tabular-nums text-tinta">{hhmm(m)}</div>)}</div>
            {CANCHAS.map((c) => (
              <div key={c} className="relative border-l border-linea">
                {marcas.map((m) => <div key={m} style={{ height: ALTO }} className="border-t border-linea" />)}
                {reservas.filter((r) => r.cancha === c).map((r) => (
                  <div key={r.inicio + r.nombre} style={{ top: px(min(r.inicio) - desde) + 1, height: px(r.duracion) - 2 }}
                    className={`absolute inset-x-0.5 overflow-hidden rounded-lg px-1.5 py-1 text-[11px] leading-tight text-white ${r.bloqueo ? 'bg-tinta' : r.fijo ? 'bg-noche' : 'bg-escudo'}`}>
                    <div className="opacity-80">{r.inicio}–{hhmm(min(r.inicio) + r.duracion)} · {r.bloqueo ? 'BLOQUEO' : r.fijo ? 'FIJO' : 'ÚNICO'}</div>
                    <div className="font-bold">{r.nombre}</div>
                    {r.nota && <div className="opacity-80">{r.nota}</div>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
