import React, { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext.jsx'
import { useRouteOptimiser } from '../hooks'
import { api, tokens } from '../lib/api'
import { Card, CardHeader, CardBody, Button, Badge, EmptyState, Spinner, SectionTitle } from '../components/ui/index.jsx'
import { vehicleIcon } from '../utils/helpers'

const V_STATUS = {
  active:  { color:'#22c55e', bg:'rgba(34,197,94,0.12)',   label:'Available'  },
  busy:    { color:'#f59e0b', bg:'rgba(245,158,11,0.12)',  label:'On pickup'  },
  offline: { color:'rgba(255,255,255,0.25)', bg:'rgba(255,255,255,0.06)', label:'Offline' },
}

export default function Volunteers() {
  const { state, showToast } = useApp()
  const [volunteers, setVolunteers] = useState(state.volunteers)
  const { route, optimising, optimise, reset } = useRouteOptimiser()
  const [selected, setSelected] = useState(null)
  const routeBounds = route?.polyline?.length ? route.polyline.reduce((bounds, point) => ({
    minLat: Math.min(bounds.minLat, point.lat), maxLat: Math.max(bounds.maxLat, point.lat),
    minLng: Math.min(bounds.minLng, point.lng), maxLng: Math.max(bounds.maxLng, point.lng),
  }), { minLat: Infinity, maxLat: -Infinity, minLng: Infinity, maxLng: -Infinity }) : null
  const routePoint = (point) => {
    if (!routeBounds) return { x: 150, y: 75 }
    const lngSpan = Math.max(routeBounds.maxLng - routeBounds.minLng, 0.001)
    const latSpan = Math.max(routeBounds.maxLat - routeBounds.minLat, 0.001)
    return {
      x: 20 + ((point.lng - routeBounds.minLng) / lngSpan) * 260,
      y: 135 - ((point.lat - routeBounds.minLat) / latSpan) * 120,
    }
  }

  useEffect(() => {
    if (!tokens.access) return
    api.get('/volunteers').then((rows) => {
      setVolunteers(rows.map((vol) => ({
        ...vol,
        avatar: vol.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
        status: vol.is_available ? 'active' : 'offline',
        deliveries: vol.total_deliveries,
        kgDelivered: vol.kg_delivered,
      })))
    }).catch(() => {
      // Keep the demo list visible if the live request is unavailable.
    })
  }, [])

  const handleOptimise = (vol) => {
    const from = { lat: Number(vol.last_location_lat), lng: Number(vol.last_location_lng), name: vol.name }
    const availableListings = state.listings.filter(listing => listing.status === 'available' && listing.location)
    if (!Number.isFinite(from.lat) || !Number.isFinite(from.lng)) {
      showToast(`${vol.name} has not shared a current location`, 'error')
      return
    }
    if (!availableListings.length) {
      showToast('No available pickup locations to route to', 'error')
      return
    }
    const pickup = availableListings.reduce((nearest, listing) => {
      const distance = Math.hypot(listing.location.lat - from.lat, listing.location.lng - from.lng)
      const nearestDistance = Math.hypot(nearest.location.lat - from.lat, nearest.location.lng - from.lng)
      return distance < nearestDistance ? listing : nearest
    })
    setSelected(vol.id)
    optimise(
      from,
      { lat: pickup.location.lat, lng: pickup.location.lng, name: pickup.source }
    )
  }

  return (
    <div style={{ display:'grid', gridTemplateColumns:'1fr 360px', gap:16, alignItems:'start', animation:'fade-in 0.25s ease' }}>

      {/* ── Volunteer list ── */}
      <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <SectionTitle subtitle={`${volunteers.filter(v=>v.status==='active').length} available · ${volunteers.filter(v=>v.status==='busy').length} on pickup`}>
            Volunteer network
          </SectionTitle>
          <Badge color="#22c55e">{volunteers.length} registered</Badge>
        </div>

        {volunteers.map(vol => {
          const ss       = V_STATUS[vol.status] || V_STATUS.offline
          const assigned = state.listings.find(l => l.assignedVolunteer === vol.name && l.status === 'in-transit')
          const isSelected = selected === vol.id

          return (
            <Card key={vol.id} style={{ border:`1px solid ${isSelected ? 'rgba(22,163,74,0.35)' : 'rgba(255,255,255,0.07)'}`, transition:'border-color 0.2s' }}>
              <CardBody style={{ display:'flex', gap:14, alignItems:'flex-start' }}>
                {/* Avatar with status dot */}
                <div style={{ position:'relative', flexShrink:0 }}>
                  <div style={{ width:48, height:48, borderRadius:'50%', background:'#1e293b', display:'flex', alignItems:'center', justifyContent:'center', fontSize:14, fontWeight:700, color:'#94a3b8' }}>
                    {vol.avatar}
                  </div>
                  <div style={{ position:'absolute', bottom:1, right:1, width:11, height:11, borderRadius:'50%', background:ss.color, border:'2px solid #111' }} />
                </div>

                {/* Info */}
                <div style={{ flex:1 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:6 }}>
                    <span style={{ fontSize:15, fontWeight:600, color:'#fff' }}>{vol.name}</span>
                    <span style={{ padding:'3px 9px', borderRadius:9999, fontSize:11, fontWeight:600, color:ss.color, background:ss.bg }}>{ss.label}</span>
                  </div>

                  <div style={{ display:'flex', gap:14, flexWrap:'wrap', marginBottom:8 }}>
                    {[
                      [vehicleIcon[vol.vehicle], vol.vehicle],
                      ['⭐', `${vol.rating} rating`],
                      ['📦', `${vol.deliveries} deliveries`],
                      ['⚖️', `${vol.kgDelivered} kg total`],
                    ].map(([ic, val], i) => (
                      <span key={i} style={{ fontSize:12, color:'rgba(255,255,255,0.45)', display:'flex', alignItems:'center', gap:4 }}>
                        {ic} {val}
                      </span>
                    ))}
                  </div>

                  {/* Star rating */}
                  <div style={{ display:'flex', alignItems:'center', gap:4, marginBottom: assigned ? 10 : 0 }}>
                    {[1,2,3,4,5].map(i => (
                      <span key={i} style={{ fontSize:12, color: i <= Math.floor(vol.rating) ? '#f59e0b' : 'rgba(255,255,255,0.12)' }}>★</span>
                    ))}
                    <span style={{ fontSize:11, color:'rgba(255,255,255,0.28)', marginLeft:4 }}>{vol.rating} / 5.0</span>
                  </div>

                  {/* Active assignment */}
                  {assigned && (
                    <div style={{ padding:'7px 10px', background:'rgba(59,130,246,0.08)', border:'1px solid rgba(59,130,246,0.18)', borderRadius:8, fontSize:12, color:'#60a5fa', fontWeight:500 }}>
                      🛵 Currently: {assigned.emoji} {assigned.name} ({assigned.quantity} {assigned.unit})
                    </div>
                  )}
                </div>

                {/* Action */}
                {vol.status === 'active' && (
                  <Button
                    variant="blue"
                    size="sm"
                    onClick={() => handleOptimise(vol)}
                    style={{ flexShrink:0, alignSelf:'flex-start' }}
                  >
                    🗺️ Optimise route
                  </Button>
                )}
              </CardBody>
            </Card>
          )
        })}
      </div>

      {/* ── Route Optimiser ── */}
      <div style={{ position:'sticky', top:72, display:'flex', flexDirection:'column', gap:12 }}>
        <Card>
          <CardHeader>
            <div>
              <div style={{ fontSize:14, fontWeight:700, color:'#fff' }}>🗺️ Route Optimiser</div>
              <div style={{ fontSize:11, color:'rgba(255,255,255,0.32)', marginTop:2 }}>Nearest-Neighbour TSP · Google Maps API</div>
            </div>
            {route && (
              <Button variant="ghost" size="sm" onClick={() => { reset(); setSelected(null) }}>Reset</Button>
            )}
          </CardHeader>

          {!route && !optimising && (
            <EmptyState
              icon="🗺️"
              title="No route calculated"
              subtitle='Click "Optimise route" on any available volunteer'
            />
          )}

          {optimising && (
            <CardBody style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:12, padding:'2.5rem' }}>
              <Spinner size={36} />
              <span style={{ fontSize:13, color:'rgba(255,255,255,0.4)' }}>Calculating optimal route…</span>
            </CardBody>
          )}

          {route && !optimising && (
            <CardBody>
              {/* Mini map SVG */}
              <svg viewBox="0 0 300 150" style={{ width:'100%', height:150, background:'#0d0d0d', borderRadius:10, marginBottom:14, display:'block' }}>
                <polyline
                  points={route.polyline.map(point => {
                    const { x, y } = routePoint(point)
                    return `${x},${y}`
                  }).join(' ')}
                  stroke="#16a34a" strokeWidth="2.5" fill="none"
                />
                {(() => { const point = routePoint(route.polyline[0]); return <circle cx={point.x} cy={point.y} r="7" fill="#3b82f6" /> })()}
                <text x="55" y="119" textAnchor="middle" fontSize="9" fill="white">★</text>
                <text x="55" y="132" textAnchor="middle" fontSize="7" fill="rgba(255,255,255,0.4)" fontFamily="system-ui">NGO</text>
                {(() => { const point = routePoint(route.polyline[route.polyline.length - 1]); return <circle cx={point.x} cy={point.y} r="7" fill="#ef4444" /> })()}
                <text x="235" y="42" textAnchor="middle" fontSize="9" fill="white">📍</text>
                <text x="235" y="55" textAnchor="middle" fontSize="7" fill="rgba(255,255,255,0.4)" fontFamily="system-ui">Pickup</text>
                <text x="148" y="82" textAnchor="middle" fontSize="8" fill="white">🛵</text>
              </svg>

              {/* Stats grid */}
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:14 }}>
                {[
                  ['📏', 'Distance',   `${route.distanceKm} km`],
                  ['⏱️', 'ETA',        `${route.etaMinutes} min`],
                  ['⛽', 'Fuel saved',  `${route.fuelSavedL} L`],
                  ['🔀', 'Algorithm',  route.algorithm],
                ].map(([ic, lbl, val], i) => (
                  <div key={i} style={{ background:'#1a1a1a', borderRadius:9, padding:'9px 12px' }}>
                    <div style={{ fontSize:10, color:'rgba(255,255,255,0.28)', marginBottom:3 }}>{ic} {lbl}</div>
                    <div style={{ fontSize:i === 3 ? 11 : 15, fontWeight:700, color:'#fff' }}>{val}</div>
                  </div>
                ))}
              </div>

              {/* Turn-by-turn */}
              <div style={{ fontSize:11, fontWeight:500, letterSpacing:'0.06em', textTransform:'uppercase', color:'rgba(255,255,255,0.28)', marginBottom:8 }}>
                Turn-by-turn directions
              </div>
              {route.steps.map((step, i) => (
                <div key={i} style={{ display:'flex', gap:10, alignItems:'flex-start', marginBottom:8 }}>
                  <div style={{ width:20, height:20, borderRadius:'50%', background: i === route.steps.length-1 ? '#16a34a' : '#1e293b', display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, color:'#fff', flexShrink:0, marginTop:1 }}>
                    {i + 1}
                  </div>
                  <div>
                    <div style={{ fontSize:12, color:'#fff' }}>{step.instruction}</div>
                    {step.distance && <div style={{ fontSize:10, color:'rgba(255,255,255,0.28)', marginTop:1 }}>{step.distance} · {step.duration}</div>}
                  </div>
                </div>
              ))}

              <div style={{ marginTop:10, padding:'8px 10px', background:'rgba(34,197,94,0.07)', borderRadius:8, fontSize:12, color:'rgba(34,197,94,0.7)', fontWeight:500 }}>
                ↑ {route.timeSavingPct}% faster than unoptimised assignment
              </div>
            </CardBody>
          )}
        </Card>

        {/* Tech note */}
        <div style={{ background:'rgba(167,139,250,0.06)', border:'1px solid rgba(167,139,250,0.14)', borderRadius:12, padding:'13px 14px' }}>
          <div style={{ fontSize:12, fontWeight:600, color:'#a78bfa', marginBottom:5 }}>How route optimisation works</div>
          <div style={{ fontSize:12, color:'rgba(255,255,255,0.38)', lineHeight:1.65 }}>
            Uses Haversine distance + Nearest-Neighbour TSP to minimise total travel distance across multiple stops. In production, routes are validated against real-time traffic via Google Maps Directions API.
          </div>
        </div>
      </div>
    </div>
  )
}
