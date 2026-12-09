import { useListingActions as usePersistedPickupActions } from '../hooks'
import React, { useState } from 'react'
import { useApp, ACTIONS } from '../context/AppContext.jsx'
import { useAuth } from '../context/AuthContext.tsx'
import { Card, CardHeader, CardBody, Button, Badge, SpoilageBar, EmptyState, LiveBadge, Spinner } from '../components/ui/index.jsx'
import { spoilageColor, generateQRCode } from '../utils/helpers'

const STEPS = [
  { label:'Listed',       icon:'📋' },
  { label:'NGO Accepted', icon:'✓'  },
  { label:'Assigned',     icon:'👤' },
  { label:'En Route',     icon:'🛵' },
  { label:'QR Verified',  icon:'📱' },
  { label:'Delivered',    icon:'🏠' },
]

const getStep = l =>
  l.status === 'delivered' ? 5 :
  l.qrVerified             ? 4 :
  l.status === 'in-transit'? 3 :
  l.assignedVolunteer      ? 2 :
  l.acceptedAt             ? 1 : 0

function QRModal({ listing, onClose }) {
  const { refreshListings, showToast } = useApp()
  const { verifyQR, markDelivered } = usePersistedPickupActions()
  const [code, setCode] = useState('')
  const [verified, setVerified] = useState(Boolean(listing.qrVerified))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const reload = async () => {
    try { await refreshListings() }
    catch (err) { console.error(err); showToast('Saved. Refresh the page to reload tracking.', 'error') }
  }

  const scan = async () => {
    if (busy || !code.trim()) return
    setBusy(true); setError('')
    try {
      await verifyQR(listing.id, code.trim())
      setVerified(true)
      setCode('')
      showToast('Pickup verified by server', 'success')
      await reload()
    } catch (err) { setError(err.message || 'QR verification failed') }
    finally { setBusy(false) }
  }

  const deliver = async () => {
    if (!verified || busy) return
    setBusy(true); setError('')
    try {
      await markDelivered(listing.id)
      showToast('Delivery confirmed', 'success')
      await reload()
      onClose()
    } catch (err) { setError(err.message || 'Delivery failed') }
    finally { setBusy(false) }
  }

  return (
    <div style={{position:'fixed',inset:0,zIndex:500,background:'rgba(0,0,0,.72)',display:'flex',alignItems:'center',justifyContent:'center'}}>
      <div style={{background:'#141414',color:'#fff',border:'1px solid rgba(255,255,255,.12)',borderRadius:16,padding:24,width:420,maxWidth:'92vw'}}>
        <h3 style={{margin:'0 0 8px'}}>QR verification</h3>
        <p style={{fontSize:13,color:'#aaa'}}>{listing.name}</p>
        {!verified ? (
          <>
            <p style={{fontSize:13,color:'#aaa'}}>Enter the actual pickup code supplied by the donor or NGO. This is manual verification, not a camera scan.</p>
            <input value={code} onChange={e=>setCode(e.target.value)} placeholder="FB-..." autoComplete="off" disabled={busy} style={{width:'100%',boxSizing:'border-box',padding:12,marginBottom:12,borderRadius:8,border:'1px solid #444',background:'#1a1a1a',color:'#fff'}} />
            <Button onClick={scan} disabled={busy || !code.trim()} style={{width:'100%'}}>{busy?'Verifying...':'Verify pickup code'}</Button>
          </>
        ) : (
          <>
            <p style={{color:'#4ade80'}}>Pickup verified by server.</p>
            <Button onClick={deliver} disabled={busy} style={{width:'100%'}}>{busy?'Saving...':'Mark as delivered'}</Button>
          </>
        )}
        {error && <p role="alert" style={{fontSize:13,color:'#f87171'}}>{error}</p>}
        <Button variant="ghost" onClick={onClose} disabled={busy} style={{width:'100%',marginTop:10}}>Close</Button>
      </div>
    </div>
  )
}

export default function Tracking() {
  const { state, dispatch, showToast } = useApp()
  const { user } = useAuth()
  const [qrTarget, setQrTarget] = useState(null)

  const active  = state.listings.filter(l => l.status === 'in-transit')
  const recent  = state.listings.filter(l => l.status === 'delivered').slice(0, 3)

  return (
    <div style={{ display:'flex',flexDirection:'column',gap:16,animation:'fade-in 0.25s ease' }}>

      {/* Header */}
      <div style={{ display:'flex',alignItems:'center',gap:12 }}>
        <span style={{ fontSize:15,fontWeight:700,color:'#fff' }}>Active pickups</span>
        <LiveBadge />
        <span style={{ marginLeft:'auto',fontSize:12,color:'rgba(255,255,255,0.28)' }}>{active.length} active · {recent.length} delivered</span>
      </div>

      {/* Empty state */}
      {active.length === 0 && (
        <Card>
          <EmptyState icon="🛵" title="No active pickups" subtitle="Accept a listing from the Listings page to see it tracked here" />
        </Card>
      )}

      {/* Active pickup cards */}
      {active.map(l => {
        const step = getStep(l)
        const assignedVolunteerUserId = l.assignedVolunteerUserId
          ?? state.volunteers.find(volunteer => volunteer.id === l.assignedVolunteerId)?.userId
        const canVerifyPickup = user?.role === 'admin' || assignedVolunteerUserId === user?.id
        return (
          <Card key={l.id}>
            <CardHeader>
              <div>
                <div style={{ fontSize:14,fontWeight:700,color:'#fff' }}>{l.emoji} {l.name}</div>
                <div style={{ fontSize:12,color:'rgba(255,255,255,0.38)',marginTop:2 }}>
                  {l.source} → Shelter · Volunteer: <span style={{ color:'#60a5fa' }}>{l.assignedVolunteer ?? 'Assigning…'}</span>
                </div>
              </div>
              <div style={{ display:'flex',gap:8 }}>
                {canVerifyPickup && <Button variant="ghost" size="sm" onClick={() => setQrTarget(l)}>📱 QR Verify</Button>}
                {canVerifyPickup && l.qrVerified && l.status !== 'delivered' && (
                  <Button
  size="sm"
  onClick={() => setQrTarget(l)}
>
  ✓ Mark delivered
</Button>
                )}
              </div>
            </CardHeader>

            {/* Step tracker */}
            <CardBody>
              <div style={{ display:'flex',gap:0,overflowX:'auto',paddingBottom:4 }}>
                {STEPS.map((s, i) => {
                  const done = i < step
                  const cur  = i === step
                  return (
                    <div key={i} style={{ flex:1,minWidth:72,display:'flex',flexDirection:'column',alignItems:'center',gap:6,position:'relative' }}>
                      {i < STEPS.length - 1 && (
                        <div style={{ position:'absolute',left:'50%',top:14,right:'-50%',height:2,background:done?'#16a34a':'rgba(255,255,255,0.07)',zIndex:0,transition:'background 0.4s' }} />
                      )}
                      <div style={{ width:28,height:28,borderRadius:'50%',zIndex:1,background:done?'#16a34a':cur?'#0d2a1a':'#181818',border:`2px solid ${done?'#16a34a':cur?'#4ade80':'rgba(255,255,255,0.1)'}`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,transition:'all 0.3s',boxShadow:cur?'0 0 0 4px rgba(74,222,128,0.12)':'none' }}>
                        {done ? <span style={{ color:'#fff',fontSize:10,fontWeight:700 }}>✓</span> : <span style={{ opacity:cur?1:0.35,fontSize:11 }}>{s.icon}</span>}
                      </div>
                      <div style={{ fontSize:9.5,color:done?'#4ade80':cur?'#fff':'rgba(255,255,255,0.25)',textAlign:'center',lineHeight:1.3,fontWeight:cur?600:400 }}>{s.label}</div>
                    </div>
                  )
                })}
              </div>

              {/* Info row */}
              <div style={{ display:'flex',gap:10,marginTop:16,flexWrap:'wrap' }}>
                {[['⏱️','ETA','Not available','#60a5fa'],[l.emoji,'Qty',`${l.quantity} ${l.unit}`,'#fff']].map(([ic,lbl,val,col],i)=>(
                  <div key={i} style={{ background:'#1a1a1a',borderRadius:9,padding:'9px 13px',display:'flex',gap:8,alignItems:'center',flex:1,minWidth:100 }}>
                    <span style={{ fontSize:18 }}>{ic}</span>
                    <div>
                      <div style={{ fontSize:10,color:'rgba(255,255,255,0.28)' }}>{lbl}</div>
                      <div style={{ fontSize:14,fontWeight:700,color:col }}>{val}</div>
                    </div>
                  </div>
                ))}
                <div style={{ background:'#1a1a1a',borderRadius:9,padding:'9px 13px',flex:1,minWidth:140 }}>
                  <SpoilageBar risk={l.spoilageRisk} />
                </div>
                {l.qrVerified && (
                  <div style={{ background:'rgba(22,163,74,0.08)',border:'1px solid rgba(22,163,74,0.2)',borderRadius:9,padding:'9px 13px',flex:1,minWidth:140,display:'flex',alignItems:'center',gap:8 }}>
                    <span style={{ fontSize:18 }}>✅</span>
                    <div>
                      <div style={{ fontSize:10,color:'rgba(22,163,74,0.55)' }}>QR verified</div>
                      <div style={{ fontSize:10,fontFamily:'monospace',color:'#4ade80' }}>{l.qrCode}</div>
                    </div>
                  </div>
                )}
              </div>
            </CardBody>
          </Card>
        )
      })}

      {/* Recently delivered */}
      {recent.length > 0 && (
        <>
          <div style={{ fontSize:14,fontWeight:600,color:'#fff',marginTop:4 }}>Recently delivered</div>
          <div style={{ display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:10 }}>
            {recent.map(l => (
              <Card key={l.id} padding="14px 16px">
                <div style={{ display:'flex',gap:10,alignItems:'center',marginBottom:8 }}>
                  <span style={{ fontSize:24 }}>{l.emoji}</span>
                  <div>
                    <div style={{ fontSize:13,fontWeight:600,color:'#fff' }}>{l.name}</div>
                    <div style={{ fontSize:11,color:'rgba(255,255,255,0.35)' }}>{l.quantity} {l.unit} · {l.source}</div>
                  </div>
                </div>
                <div style={{ display:'flex',gap:6,flexWrap:'wrap' }}>
                  <Badge color="#8b5cf6">✓ Delivered</Badge>
                  {l.qrVerified && <Badge color="#22c55e">QR verified</Badge>}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {qrTarget && <QRModal listing={qrTarget} onClose={() => setQrTarget(null)} />}
    </div>
  )
}
