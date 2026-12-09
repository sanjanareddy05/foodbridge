import React, { useState, useEffect } from 'react'
import { useApp } from '../context/AppContext.jsx'
import { api } from '../lib/api'
import { useSpoilagePrediction } from '../hooks'
import { Card, CardHeader, CardBody, Button, Input, Select, FieldLabel, Spinner, SpoilageBar } from '../components/ui/index.jsx'
import { spoilageColor } from '../utils/helpers'
import { FOOD_TYPES, STORAGE_CONDITIONS, FOOD_EMOJIS } from '../data/mockData'

const BLANK = { name:'',type:'',quantity:'',unit:'kg',preparedAt:'',pickupDeadline:'',storage:'',allergens:'',notes:'',pickupAddress:'',pickupLat:'',pickupLng:'' }
const FOOD = {'Cooked Meals':'cooked_meals','Bakery':'bakery','Raw Produce':'raw_produce','Dairy':'dairy','Catering / Event':'catering_event','Packaged Food':'packaged_food'}
const STORAGE = {'Room Temperature':'room_temperature','Refrigerated':'refrigerated','Hot / Heated':'hot_heated','Frozen':'frozen'}
function preparedDate(time) {
  if (!time) return undefined
  const [h,m] = time.split(':').map(Number)
  const d = new Date()
  d.setHours(h,m,0,0)
  return d
}

export default function AddListing() {
  const { refreshListings, showToast } = useApp()
  const [submitting, setSubmitting] = useState(false)
  const { prediction, loading, error: predictionError, predict, reset } = useSpoilagePrediction()
  const [form, setForm]     = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [done, setDone]     = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiResult, setAiResult] = useState(null)

  const set = (field, val) => {
    setForm(p => ({ ...p, [field]: val }))
    if (errors[field]) setErrors(e => ({ ...e, [field]: null }))
  }

  useEffect(() => {
    if (form.type || form.storage) {
      predict({
        foodType: FOOD[form.type],
        storage: STORAGE[form.storage],
        preparedAt: preparedDate(form.preparedAt)?.toISOString(),
        quantity: Number(form.quantity),
      })
    } else {
      reset()
    }
  }, [form.type, form.storage, form.preparedAt, form.quantity, predict, reset])

  const validate = () => {
    const e = {}
    if (form.name.trim().length < 2 || form.name.trim().length > 255) e.name = 'Enter 2-255 characters'
    if (!FOOD[form.type]) e.type = 'Required'
    if (!Number.isFinite(Number(form.quantity)) || Number(form.quantity) <= 0 || Number(form.quantity) > 10000) e.quantity = 'Enter a quantity between 0 and 10000'
    const deadline = new Date(form.pickupDeadline).getTime()
    if (!Number.isFinite(deadline) || deadline <= Date.now()) e.pickupDeadline = 'Choose a future date and time'
    if (!STORAGE[form.storage]) e.storage = 'Required'
    if (form.pickupAddress.trim().length < 5 || form.pickupAddress.trim().length > 500) e.pickupAddress = 'Enter a pickup address (5-500 characters)'
    if (!form.pickupLat.trim() || !Number.isFinite(Number(form.pickupLat)) || Math.abs(Number(form.pickupLat)) > 90) e.pickupLat = 'Latitude must be between -90 and 90'
    if (!form.pickupLng.trim() || !Number.isFinite(Number(form.pickupLng)) || Math.abs(Number(form.pickupLng)) > 180) e.pickupLng = 'Longitude must be between -180 and 180'
    if (form.notes.length > 1000) e.notes = 'Maximum 1000 characters'
    const prepared = preparedDate(form.preparedAt)
    if (prepared && (prepared.getTime() > Date.now() || prepared.getTime() >= deadline)) e.preparedAt = 'Preparation must be before now and pickup'
    return e
  }

  const submit = async e => {
    e.preventDefault()
    if (submitting) return
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setSubmitting(true)
    try {
      await api.post('/listings', {
        name: form.name.trim(),
        food_type: FOOD[form.type],
        quantity: Number(form.quantity),
        unit: form.unit,
        storage: STORAGE[form.storage],
        allergens: form.allergens.split(',').map(a => a.trim()).filter(Boolean),
        notes: form.notes.trim() || undefined,
        prepared_at: preparedDate(form.preparedAt)?.toISOString(),
        pickup_deadline: new Date(form.pickupDeadline).toISOString(),
        pickup_lat: Number(form.pickupLat),
        pickup_lng: Number(form.pickupLng),
        pickup_address: form.pickupAddress.trim(),
      })
      setDone(true)
      showToast('Listing saved successfully', 'success')
      try { await refreshListings() } catch (err) {
        console.error(err)
        showToast('Listing saved. Refresh the page to reload listings.', 'error')
      }
      setTimeout(() => { setForm(BLANK); setDone(false); reset() }, 2800)
    } catch (err) {
      console.error(err)
      showToast(err.message || 'Failed to save listing', 'error')
    } finally { setSubmitting(false) }
  }

  return (
    <div style={{ display:'grid',gridTemplateColumns:'1fr 360px',gap:16,alignItems:'start',animation:'fade-in 0.25s ease' }}>

      {/* ── Form ── */}
      <Card>
        <CardHeader>
          <div>
            <div style={{ fontSize:15,fontWeight:700,color:'#fff' }}>Add surplus food listing</div>
            <div style={{ fontSize:12,color:'rgba(255,255,255,0.38)',marginTop:3 }}>Save a donation for nearby NGOs</div>
          </div>
          <span style={{ fontSize:11,padding:'3px 10px',borderRadius:9999,background:'rgba(34,197,94,0.1)',color:'#4ade80',fontWeight:600 }}>Explainable risk estimate</span>
        </CardHeader>

        {done ? (
          <div style={{ padding:'5rem 2rem',textAlign:'center' }}>
            <div style={{ fontSize:56,marginBottom:16 }}>✅</div>
            <div style={{ fontSize:20,fontWeight:700,color:'#4ade80' }}>Listing posted!</div>
            <div style={{ fontSize:13,color:'rgba(255,255,255,0.4)',marginTop:8 }}>Your donation was saved to the database</div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <CardBody style={{ display:'flex',flexDirection:'column',gap:14 }}>
              <div style={{ display:'grid',gridTemplateColumns:'1fr 1fr',gap:14 }}>

                <div>
                  <FieldLabel error={errors.name}>Food name *</FieldLabel>
                  <Input value={form.name} onChange={e=>set('name',e.target.value)} placeholder="e.g. Chicken Biryani" error={errors.name} />
                </div>

                <div>
                  <FieldLabel error={errors.type}>Food type *</FieldLabel>
                  <Select value={form.type} onChange={e=>set('type',e.target.value)} error={errors.type}>
                    <option value="">Select type…</option>
                    {FOOD_TYPES.map(t=><option key={t} value={t}>{FOOD_EMOJIS[t]} {t}</option>)}
                  </Select>
                </div>

                <div style={{ gridColumn:'1/-1' }}>
                  <FieldLabel error={errors.pickupAddress}>Pickup address *</FieldLabel>
                  <Input value={form.pickupAddress} onChange={e=>set('pickupAddress',e.target.value)} placeholder="Full pickup address" error={errors.pickupAddress} />
                </div>
                <div>
                  <FieldLabel error={errors.pickupLat}>Pickup latitude *</FieldLabel>
                  <Input value={form.pickupLat} onChange={e=>set('pickupLat',e.target.value)} placeholder="23.2599" error={errors.pickupLat} />
                </div>
                <div>
                  <FieldLabel error={errors.pickupLng}>Pickup longitude *</FieldLabel>
                  <Input value={form.pickupLng} onChange={e=>set('pickupLng',e.target.value)} placeholder="77.4126" error={errors.pickupLng} />
                </div>

                <div style={{ display:'flex',gap:10 }}>
                  <div style={{ flex:2 }}>
                    <FieldLabel error={errors.quantity}>Quantity *</FieldLabel>
                    <Input type="number" value={form.quantity} onChange={e=>set('quantity',e.target.value)} placeholder="80" error={errors.quantity} />
                  </div>
                  <div style={{ flex:1 }}>
                    <FieldLabel>Unit</FieldLabel>
                    <Select value={form.unit} onChange={e=>set('unit',e.target.value)}>
                      <option value="kg">kg</option>
                      <option value="portions">portions</option>
                      <option value="litres">litres</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <FieldLabel error={errors.storage}>Storage condition *</FieldLabel>
                  <Select value={form.storage} onChange={e=>set('storage',e.target.value)} error={errors.storage}>
                    <option value="">Select condition…</option>
                    {STORAGE_CONDITIONS.map(s=><option key={s} value={s}>{s}</option>)}
                  </Select>
                </div>

                <div>
                  <FieldLabel error={errors.preparedAt}>Prepared today at (optional)</FieldLabel>
                  <Input type="time" value={form.preparedAt} onChange={e=>set('preparedAt',e.target.value)} error={errors.preparedAt} />
                </div>

                <div>
                  <FieldLabel error={errors.pickupDeadline}>Pickup deadline *</FieldLabel>
                  <Input type="datetime-local" value={form.pickupDeadline} onChange={e=>set('pickupDeadline',e.target.value)} error={errors.pickupDeadline} />
                </div>

                <div style={{ gridColumn:'1/-1' }}>
                  <FieldLabel>Allergens</FieldLabel>
                  <Input value={form.allergens} onChange={e=>set('allergens',e.target.value)} placeholder="e.g. Nuts, Dairy, Gluten" />
                </div>

              </div>

              <div>
                <FieldLabel error={errors.notes}>Notes (optional)</FieldLabel>
                <textarea value={form.notes} onChange={e=>set('notes',e.target.value)}
                  placeholder="Container details, special handling, volunteers needed…" rows={3}
                  style={{ width:'100%',padding:'9px 12px',borderRadius:8,border:'1px solid rgba(255,255,255,0.1)',background:'#1a1a1a',color:'#fff',fontSize:13,fontFamily:'inherit',outline:'none',resize:'vertical' }}
                />
                <div style={{ display:'flex',gap:8,marginTop:8 }}>
                  <Button type="button" size="sm" onClick={async ()=>{
                    setAiLoading(true)
                    try {
                      const resp = await fetch('/api/ai/describe', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          name: form.name || 'Listing',
                          food_type: form.type,
                          storage: form.storage,
                          quantity: Number(form.quantity) || 0,
                          unit: form.unit,
                          prepared_at: preparedDate(form.preparedAt)?.toISOString(),
                          pickup_deadline: form.pickupDeadline || undefined,
                          pickup_lat: undefined,
                          pickup_lng: undefined,
                          notes: form.notes || undefined,
                        })
                      })
                      const data = await resp.json()
                      if (resp.ok) {
                        set('notes', data.description)
                        setAiResult(data)
                      }
                    } catch (e) {
                      console.error(e)
                    } finally { setAiLoading(false) }
                  }} style={{ background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.06)' }}>
                    {aiLoading ? 'Generating…' : 'Auto-generate description'}
                  </Button>
                  {aiResult && (
                    <div style={{ fontSize:12,color:'rgba(255,255,255,0.44)',alignSelf:'center' }}>Suggested priority: <strong style={{ color:'#fff' }}>{aiResult.tier}</strong></div>
                  )}
                </div>
              </div>

              <Button type="submit" disabled={submitting} size="lg" style={{ marginTop:4,background:'linear-gradient(135deg,#16a34a,#15803d)',boxShadow:'0 2px 14px rgba(22,163,74,0.3)',width:'100%' }}>
                {submitting ? 'Saving...' : 'Post listing'}
              </Button>
            </CardBody>
          </form>
        )}
      </Card>

      {/* ── Spoilage estimate panel ── */}
      <div style={{ display:'flex',flexDirection:'column',gap:12,position:'sticky',top:72 }}>

        <Card>
          <CardHeader>
            <div style={{ display:'flex',gap:8,alignItems:'center' }}>
              <span style={{ fontSize:20 }}>🧠</span>
              <div>
                <div style={{ fontSize:13,fontWeight:700,color:'#fff' }}>Spoilage-risk estimate</div>
                <div style={{ fontSize:11,color:'rgba(255,255,255,0.32)' }}>Updates as you fill the form</div>
              </div>
            </div>
          </CardHeader>
          <CardBody>
            {!form.type && !form.storage ? (
              <div style={{ textAlign:'center',padding:'2rem 1rem',color:'rgba(255,255,255,0.22)',fontSize:13 }}>
                Select food type and storage condition to calculate an estimate
              </div>
            ) : loading ? (
              <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:12,padding:'2rem' }}>
                <Spinner size={32} />
                <span style={{ fontSize:12,color:'rgba(255,255,255,0.32)' }}>Calculating estimate…</span>
              </div>
            ) : predictionError ? (
              <div style={{ textAlign:'center',padding:'2rem 1rem',color:'rgba(255,255,255,0.35)',fontSize:13 }}>
                Estimate unavailable. The listing can still be saved and will be scored by the server.
              </div>
            ) : prediction ? (
              <>
                {/* Risk gauge */}
                <div style={{ textAlign:'center',marginBottom:16 }}>
                  <div style={{ fontSize:54,fontWeight:800,color:spoilageColor(prediction.risk),lineHeight:1 }}>{prediction.risk}%</div>
                  <div style={{ fontSize:11,color:'rgba(255,255,255,0.35)',marginTop:4 }}>spoilage risk</div>
                  <div style={{ marginTop:12 }}><SpoilageBar risk={prediction.risk} showLabel={false} height={7} /></div>
                </div>

                {/* Feature breakdown */}
                <div style={{ background:'#1a1a1a',borderRadius:9,padding:'10px 12px',marginBottom:12 }}>
                  <div style={{ fontSize:11,fontWeight:500,letterSpacing:'0.06em',textTransform:'uppercase',color:'rgba(255,255,255,0.28)',marginBottom:8 }}>How this estimate was calculated</div>
                  {[
                    ['Base risk (type × storage)', `+${prediction.features.base}%`],
                    ['Time since preparation',      `+${prediction.features.timeDecay}%`],
                  ].map(([l,v],i)=>(
                    <div key={i} style={{ display:'flex',justifyContent:'space-between',fontSize:12,color:'rgba(255,255,255,0.45)',marginBottom:4 }}>
                      <span>{l}</span><span style={{ color:'#fff',fontWeight:600 }}>{v}</span>
                    </div>
                  ))}
                  <div style={{ borderTop:'1px solid rgba(255,255,255,0.07)',paddingTop:6,marginTop:4,display:'flex',justifyContent:'space-between',fontSize:12 }}>
                    <span style={{ color:'rgba(255,255,255,0.35)' }}>Input completeness</span>
                    <span style={{ color:'#4ade80',fontWeight:700 }}>{(prediction.confidence*100).toFixed(0)}%</span>
                  </div>
                </div>

                {/* Recommendations */}
                <div style={{ fontSize:11,fontWeight:500,letterSpacing:'0.06em',textTransform:'uppercase',color:'rgba(255,255,255,0.28)',marginBottom:8 }}>Recommendations</div>
                {prediction.tips.map((tip,i)=>(
                  <div key={i} style={{ display:'flex',gap:8,marginBottom:7 }}>
                    <span style={{ color:'#4ade80',fontSize:12,marginTop:1,flexShrink:0 }}>→</span>
                    <span style={{ fontSize:12,color:'rgba(255,255,255,0.55)',lineHeight:1.5 }}>{tip}</span>
                  </div>
                ))}
                <div style={{ marginTop:12,fontSize:11,color:'rgba(255,255,255,0.32)',lineHeight:1.5 }}>
                  {prediction.assumptions[2]}
                </div>
              </>
            ) : null}
          </CardBody>
        </Card>

        {/* Tech callout */}
        <div style={{ background:'rgba(96,165,250,0.07)',border:'1px solid rgba(96,165,250,0.15)',borderRadius:12,padding:'13px 14px' }}>
          <div style={{ fontSize:12,fontWeight:600,color:'#60a5fa',marginBottom:5 }}>Transaction isolation</div>
          <div style={{ fontSize:12,color:'rgba(255,255,255,0.38)',lineHeight:1.65 }}>
            Listings use PostgreSQL <code style={{ background:'rgba(255,255,255,0.07)',padding:'1px 5px',borderRadius:4,fontSize:11 }}>SERIALIZABLE</code> isolation to prevent double-booking. Each accepted listing locks atomically.
          </div>
        </div>

        <div style={{ background:'rgba(34,197,94,0.06)',border:'1px solid rgba(34,197,94,0.14)',borderRadius:12,padding:'13px 14px' }}>
          <div style={{ fontSize:12,fontWeight:600,color:'#4ade80',marginBottom:5 }}>About this estimate</div>
          <div style={{ fontSize:12,color:'rgba(255,255,255,0.38)',lineHeight:1.65 }}>
            This rule-based triage estimate uses food type, stated storage condition, and elapsed preparation time. It is not a food-safety clearance and cannot replace temperature records or an on-site food-condition check.
          </div>
        </div>
      </div>
    </div>
  )
}
