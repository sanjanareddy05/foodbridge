
import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useEffect
} from 'react'

import {
  initialNGOs,
  impactData,
  FOOD_EMOJIS
} from '../data/mockData'

import { api, tokens } from '../lib/api'

export const ACTIONS = {
  ADD_LISTING: 'ADD_LISTING',
  ACCEPT_LISTING: 'ACCEPT_LISTING',
  VERIFY_QR: 'VERIFY_QR',
  MARK_DELIVERED: 'MARK_DELIVERED',
  MARK_READ: 'MARK_READ',
  MARK_ALL_READ: 'MARK_ALL_READ',
  SET_ROLE: 'SET_ROLE',
  SET_VIEW: 'SET_VIEW',
  SET_FILTER: 'SET_FILTER',
  SET_TOAST: 'SET_TOAST',
  SET_VOLUNTEERS: 'SET_VOLUNTEERS',
  SET_LISTINGS: 'SET_LISTINGS',
}

const initialState = {
  listings: [],
  ngos: initialNGOs,
  volunteers: [],
  notifications: [],
  impact: impactData,
  role: 'ngo',
  currentView: 'dashboard',
  filter: {
    status: 'all',
    type: 'all',
    sort: 'urgency'
  },
  toast: null,
}

// Convert backend fields into the frontend format
function mapListing(row) {
  const foodTypes = {
    cooked_meals: 'Cooked Meals',
    bakery: 'Bakery',
    raw_produce: 'Raw Produce',
    dairy: 'Dairy',
    catering_event: 'Catering / Event',
    packaged_food: 'Packaged Food',
  }

  const storageTypes = {
    room_temperature: 'Room Temperature',
    refrigerated: 'Refrigerated',
    hot_heated: 'Hot / Heated',
    frozen: 'Frozen',
  }

  const formatTime = value =>
    value
      ? new Date(value).toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : ''

  const type = foodTypes[row.food_type] ?? row.food_type

  return {
    id: row.id,
    name: row.name,
    type,
    source: row.donor_name ?? 'Donor',
    sourceId: row.donor_id,
    quantity: Number(row.quantity),
    unit: row.unit,
    storage: storageTypes[row.storage] ?? row.storage,
    status:
  row.status === 'available' &&
  new Date(row.pickup_deadline).getTime() <= Date.now()
    ? 'expired'
    : row.status.replaceAll('_', '-'),
    spoilageRisk: Number(row.spoilage_risk ?? 0),

    distance: row.distance_km == null
      ? null
      : Number(row.distance_km),

    allergens: Array.isArray(row.allergens)
      ? row.allergens.join(', ') || 'None'
      : row.allergens || 'None',

    notes: row.notes ?? '',
    preparedAt: formatTime(row.prepared_at),
    pickupDeadline: formatTime(row.pickup_deadline),
    pickupDeadlineAt: row.pickup_deadline,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at,
    deliveredAt: row.delivered_at,

    assignedVolunteer: row.volunteer_name,
    assignedVolunteerId: row.volunteer_id,
    // The list endpoint returns volunteer_user_id. Keep the alternate alias
    // for compatibility with listing-detail payloads.
    assignedVolunteerUserId: row.volunteer_user_id ?? row.assigned_volunteer_user_id ?? null,
    assignedNgo: row.assigned_ngo_id,

    qrCode: row.qr_code,
    qrVerified: Boolean(row.qr_verified_at),

    location: {
      lat: Number(row.pickup_lat),
      lng: Number(row.pickup_lng),
    },

    emoji: FOOD_EMOJIS[type] ?? '🍽️',
  }
}

function reducer(state, { type, payload }) {
  switch (type) {

    case ACTIONS.SET_LISTINGS:
      return {
        ...state,
        listings: payload,
      }

    case ACTIONS.ADD_LISTING: {
      const l = {
        ...payload,
        id: payload.id ??
          `L${String(state.listings.length + 1).padStart(3, '0')}`,
        status: payload.status ?? 'available',
        createdAt: payload.createdAt ?? new Date().toISOString(),
      }

      const n = {
        id: `NT${Date.now()}`,
        type: 'info',
        read: false,
        listingId: l.id,
        title: `New: ${l.quantity} ${l.unit} ${l.name}`,
        desc: l.source,
        time: 'Just now',
      }

      return {
        ...state,
        listings: [l, ...state.listings],
        notifications: [n, ...state.notifications],
      }
    }

    case ACTIONS.ACCEPT_LISTING: {
      const { listingId, volunteerId, ngoId } = payload
      const vol = state.volunteers.find(v => v.id === volunteerId)

      const n = {
        id: `NT${Date.now()}`,
        type: 'tracking',
        read: false,
        listingId,
        title: `${vol?.name ?? 'Volunteer'} assigned`,
        desc: 'Pickup assigned',
        time: 'Just now',
      }

      return {
        ...state,
        listings: state.listings.map(l =>
          l.id === listingId
            ? {
                ...l,
                status: 'in-transit',
                assignedVolunteer: vol?.name,
                assignedVolunteerId: volunteerId,
                assignedNgo: ngoId,
                acceptedAt: new Date().toISOString(),
              }
            : l
        ),
        notifications: [n, ...state.notifications],
      }
    }

    case ACTIONS.VERIFY_QR: {
      const l = state.listings.find(x => x.id === payload.listingId)

      const n = {
        id: `NT${Date.now()}`,
        type: 'success',
        read: false,
        listingId: payload.listingId,
        title: 'QR verified',
        desc: `${l?.name} · ${payload.qrCode}`,
        time: 'Just now',
      }

      return {
        ...state,
        listings: state.listings.map(l =>
          l.id === payload.listingId
            ? {
                ...l,
                qrVerified: true,
                qrCode: payload.qrCode,
              }
            : l
        ),
        notifications: [n, ...state.notifications],
      }
    }

    case ACTIONS.MARK_DELIVERED: {
      const l = state.listings.find(x => x.id === payload.listingId)

      const n = {
        id: `NT${Date.now()}`,
        type: 'success',
        read: false,
        listingId: payload.listingId,
        title: `Delivered — ${l?.name}`,
        desc: 'Mission complete ✓',
        time: 'Just now',
      }

      return {
        ...state,
        listings: state.listings.map(l =>
          l.id === payload.listingId
            ? {
                ...l,
                status: 'delivered',
                deliveredAt: new Date().toISOString(),
              }
            : l
        ),
        notifications: [n, ...state.notifications],
      }
    }

    case ACTIONS.MARK_READ:
      return {
        ...state,
        notifications: state.notifications.map(n =>
          n.id === payload ? { ...n, read: true } : n
        ),
      }

    case ACTIONS.MARK_ALL_READ:
      return {
        ...state,
        notifications: state.notifications.map(n => ({
          ...n,
          read: true,
        })),
      }

    case ACTIONS.SET_ROLE:
      return { ...state, role: payload }

    case ACTIONS.SET_VIEW:
      return { ...state, currentView: payload }

    case ACTIONS.SET_FILTER:
      return {
        ...state,
        filter: { ...state.filter, ...payload },
      }

    case ACTIONS.SET_TOAST:
      return { ...state, toast: payload }

    case ACTIONS.SET_VOLUNTEERS:
      return { ...state, volunteers: payload }

    default:
      return state
  }
}

const AppContext = createContext(null)

export function AppProvider({
  children,
  initialRole = 'ngo'
}) {
  const [state, dispatch] = useReducer(reducer, {
    ...initialState,
    role: initialRole,
  })

  const showToast = useCallback((message, variant = 'success') => {
    dispatch({
      type: ACTIONS.SET_TOAST,
      payload: { message, variant },
    })

    setTimeout(() => {
      dispatch({
        type: ACTIONS.SET_TOAST,
        payload: null,
      })
    }, 3500)
  }, [])

  // Fetch real listings from the backend
  const refreshListings = useCallback(async () => {
    const rows = []
    let page = 1
    let totalPages = 1

    do {
      const data = await api.get(`/listings?status=all&page=${page}`)

      rows.push(...data.listings)
      totalPages = data.pagination?.pages ?? 1
      page += 1
    } while (page <= totalPages)

    const listings = rows.map(mapListing)

    dispatch({
      type: ACTIONS.SET_LISTINGS,
      payload: listings,
    })

    return listings
  }, [])

  // Fetch real volunteers from the backend
  const refreshVolunteers = useCallback(async () => {
    if (!tokens.access) return

    const rows = await api.get('/volunteers')

    dispatch({
      type: ACTIONS.SET_VOLUNTEERS,
      payload: rows.map(vol => ({
        id: vol.id,
        userId: vol.user_id,
        name: vol.name,
        phone: vol.phone,

        vehicle: vol.vehicle
          ? `${vol.vehicle[0].toUpperCase()}${vol.vehicle.slice(1)}`
          : 'Vehicle not set',

        rating: Number(vol.rating) || 0,
        deliveries: Number(vol.total_deliveries) || 0,
        kgDelivered: Number(vol.kg_delivered) || 0,
        status: vol.is_available ? 'active' : 'busy',

        avatar: (vol.name ?? 'Volunteer')
          .split(/\s+/)
          .map(part => part[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),

        joinedAt: vol.created_at,
      })),
    })
  }, [])

  // Load database records when the application starts
  useEffect(() => {
    refreshListings().catch(error => {
      console.error('Failed to load listings:', error)
      showToast('Failed to load food listings', 'error')
    })

    refreshVolunteers().catch(error => {
      console.error('Failed to load volunteers:', error)
      showToast('Failed to load volunteers', 'error')
    })
  }, [refreshListings, refreshVolunteers, showToast])

  return (
    <AppContext.Provider
      value={{
        state,
        dispatch,
        showToast,
        refreshListings,
        refreshVolunteers,
      }}
    >
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
