'use client'

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import {
  Map as MapLibreMap,
  NavigationControl,
  AttributionControl,
  Marker as MapLibreMarker,
  Popup as MapLibrePopup,
  GeoJSONSource,
  setWorkerUrl,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  Compass,
  Crosshair,
  Maximize2,
  Search,
  MapPin,
  Layers,
  Globe,
  Loader2,
  X,
  Navigation,
  Sparkles,
  Satellite,
  Moon,
  Map as MapIcon,
  Filter,
  SlidersHorizontal,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react'
import { searchPhotonLocations, GeocodingResult } from '@/lib/air-providers/geocoding'
import {
  PRESET_CLEAN_ROUTES,
  buildRouteGeoJson,
  buildRouteWaypointsGeoJson,
  CleanRoutePlan,
} from '@/lib/air-providers/routing'
import { StationData } from './station-panel'
import { CleanRoutePanel } from './clean-route-panel'
import {
  StationFilters,
  DEFAULT_STATION_FILTERS,
  POLLUTANT_FILTER_OPTIONS,
  CATEGORY_FILTER_OPTIONS,
  FRESHNESS_FILTER_OPTIONS,
  PROVIDER_FILTER_OPTIONS,
  filterStations,
} from '@/lib/air-providers/station-filters'
import { PRESET_VIEWS, MapPresetKey } from '@/lib/air-providers/india-stations'

export interface AqiMapProps {
  stations: StationData[]
  selectedStationId?: number | null
  onSelectStation: (station: StationData) => void
  onHoverStation?: (station: StationData | null) => void
  onViewportChange?: (visibleStations: StationData[]) => void
  liveAqiMap?: Record<number, number>
  filters?: StationFilters
  onFiltersChange?: (filters: StationFilters) => void
  filteredStations?: StationData[]
  activePreset?: MapPresetKey
  onPresetChange?: (preset: MapPresetKey) => void
  className?: string
}

export { PRESET_VIEWS, type MapPresetKey }

/**
 * High-Resolution Direct Aerial Satellite Hybrid Style
 * Combines ESRI World Imagery (high-resolution global satellite photography)
 * with Carto Voyager transparent street, highway, and city labels.
 * 100% resilient: zero API keys required, zero CORS issues, zero domain restrictions.
 */
export const SATELLITE_HYBRID_DIRECT_STYLE: any = {
  version: 8,
  name: 'Satellite Hybrid (Direct Aerial Stream)',
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: '© Esri, Maxar, Earthstar Geographics, USDA, USGS',
      maxzoom: 19,
    },
    'carto-labels': {
      type: 'raster',
      tiles: [
        'https://basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
      ],
      tileSize: 256,
      attribution: '© CARTO, © OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'esri-satellite-imagery',
      type: 'raster',
      source: 'esri-world-imagery',
      minzoom: 0,
      maxzoom: 19,
      paint: {
        'raster-opacity': 1.0,
      },
    },
    {
      id: 'carto-hybrid-labels',
      type: 'raster',
      source: 'carto-labels',
      minzoom: 0,
      maxzoom: 19,
      paint: {
        'raster-opacity': 0.92,
      },
    },
  ],
}

const isRealMapTilerKey = (k?: string): boolean =>
  Boolean(
    k &&
    k.trim() &&
    !k.includes('placeholder') &&
    !k.includes('your_') &&
    k !== 'null' &&
    k !== 'undefined' &&
    k !== 'xfq3IPq4TdqMT6JDt6W8'
  )

const MAP_STYLES: Record<
  'hybrid' | 'dark' | 'streets',
  { label: string; icon: string; getUrl: (key?: string) => any; fallback: any }
> = {
  hybrid: {
    label: 'Satellite',
    icon: '🛰️',
    getUrl: () => SATELLITE_HYBRID_DIRECT_STYLE,
    fallback: SATELLITE_HYBRID_DIRECT_STYLE,
  },
  dark: {
    label: 'Dark',
    icon: '🌙',
    getUrl: () => 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    fallback: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  },
  streets: {
    label: 'Streets',
    icon: '🗺️',
    getUrl: () => 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
    fallback: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
  },
}

export function AqiMap({
  stations,
  selectedStationId,
  onSelectStation,
  onHoverStation,
  onViewportChange,
  liveAqiMap = {},
  filters: propFilters,
  onFiltersChange,
  filteredStations: propFilteredStations,
  activePreset: propActivePreset,
  onPresetChange: propOnPresetChange,
  className = '',
}: AqiMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const userMarkerRef = useRef<MapLibreMarker | null>(null)
  const popupRef = useRef<MapLibrePopup | null>(null)
  const fallbackAppliedRef = useRef(false)

  const [activePreset, setActivePreset] = useState<MapPresetKey>(propActivePreset || 'all-ncr')

  // Keep internal preset in sync if parent updates controlled activePreset
  useEffect(() => {
    if (propActivePreset && propActivePreset !== activePreset) {
      setActivePreset(propActivePreset)
      if (mapRef.current) {
        const target = PRESET_VIEWS[propActivePreset]
        mapRef.current.flyTo({
          center: target.center,
          zoom: target.zoom,
          essential: true,
        })
      }
    }
  }, [propActivePreset])
  const [activeStyle, setActiveStyle] = useState<'hybrid' | 'dark' | 'streets'>('hybrid')
  const [satelliteSource, setSatelliteSource] = useState<'maptiler' | 'direct'>('direct')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [locatingUser, setLocatingUser] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [mapLoaded, setMapLoaded] = useState(false)

  // Internal filters state if not controlled from parent
  const [internalFilters, setInternalFilters] = useState<StationFilters>(DEFAULT_STATION_FILTERS)
  const [showFilterBar, setShowFilterBar] = useState(false)

  const activeFilters = propFilters || internalFilters

  const handleUpdateFilters = (updates: Partial<StationFilters>) => {
    const next = { ...activeFilters, ...updates }
    if (onFiltersChange) {
      onFiltersChange(next)
    } else {
      setInternalFilters(next)
    }
  }

  const handleResetFilters = () => {
    if (onFiltersChange) {
      onFiltersChange(DEFAULT_STATION_FILTERS)
    } else {
      setInternalFilters(DEFAULT_STATION_FILTERS)
    }
  }

  // Count active non-default filters
  const activeFiltersCount = useMemo(() => {
    let count = 0
    if (activeFilters.pollutant !== 'all') count++
    if (activeFilters.category !== 'all') count++
    if (activeFilters.freshness !== 'all') count++
    if (activeFilters.provider !== 'all') count++
    return count
  }, [activeFilters])

  // Effective list of stations to display on the map
  const displayedStations = useMemo(() => {
    if (propFilteredStations) return propFilteredStations
    return filterStations(stations, activeFilters, '', liveAqiMap)
  }, [propFilteredStations, stations, activeFilters, liveAqiMap])

  // Clean Air Route State
  const [showCleanRoute, setShowCleanRoute] = useState(false)
  const [activeRouteKey, setActiveRouteKey] = useState<string>('anand-vihar-to-chanakyapuri')
  const [customRoutePlan, setCustomRoutePlan] = useState<CleanRoutePlan | null>(null)
  const [routeMode, setRouteMode] = useState<'preset' | 'custom'>('preset')
  const [savedWorkCommute, setSavedWorkCommute] = useState<{ origin: string; dest: string } | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const o = localStorage.getItem('bw_user_address') || localStorage.getItem('bw_user_commute_origin')
      const d = localStorage.getItem('bw_user_commute_dest') || localStorage.getItem('bw_user_work_area')
      if (o || d) {
        setSavedWorkCommute({ origin: o || 'Home', dest: d || 'Work Area' })
      }
    }
  }, [])

  const currentRoutePlan: CleanRoutePlan | null =
    routeMode === 'custom'
      ? customRoutePlan
      : (PRESET_CLEAN_ROUTES[activeRouteKey] || PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'])

  const mapTilerKey =
    process.env.NEXT_PUBLIC_MAPTILER_API_KEY ||
    process.env.NEXT_PUBLIC_MAPTILER_KEY ||
    ''

  // Convert station list to GeoJSON FeatureCollection
  const buildGeoJson = useCallback(() => {
    const features: GeoJSON.Feature[] = displayedStations
      .filter((s) => s.coordinates?.longitude && s.coordinates?.latitude)
      .map((s) => {
        const hasDirectAqi =
          liveAqiMap[s.openAqId] !== undefined &&
          liveAqiMap[s.openAqId] !== null &&
          typeof liveAqiMap[s.openAqId] === 'number' &&
          !isNaN(liveAqiMap[s.openAqId]) &&
          liveAqiMap[s.openAqId] > 0
        const aqi = hasDirectAqi ? liveAqiMap[s.openAqId] : null
        const isStale =
          s.freshness === 'stale' ||
          s.freshness === 'never_reported' ||
          s.freshness === 'unavailable' ||
          !s.isActive

        let color = '#64748B' // Neutral slate for stale or insufficient data
        if (!isStale && hasDirectAqi && aqi !== null) {
          if (aqi <= 50) color = '#10B981'
          else if (aqi <= 100) color = '#84CC16'
          else if (aqi <= 200) color = '#EAB308'
          else if (aqi <= 300) color = '#F97316'
          else if (aqi <= 400) color = '#EF4444'
          else color = '#7F1D1D'
        } else if (!isStale && !hasDirectAqi) {
          color = '#38BDF8' // Active reporting, single-pollutant sub-index
        }

        return {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [s.coordinates.longitude, s.coordinates.latitude],
          },
          properties: {
            id: s.id,
            openAqId: s.openAqId,
            name: s.name,
            city: s.city,
            provider: s.provider,
            isActive: s.isActive,
            isStale,
            hasAqi: hasDirectAqi,
            aqi,
            color,
            isSelected: selectedStationId === s.openAqId,
          },
        }
      })

    return {
      type: 'FeatureCollection' as const,
      features,
    }
  }, [displayedStations, liveAqiMap, selectedStationId])

  // Setup Routing Layers on Map
  const setupRouteLayers = useCallback((map: MapLibreMap) => {
    if (!map || !map.isStyleLoaded()) return

    if (!showCleanRoute || !currentRoutePlan) {
      if (map.getLayer('route-waypoints-circle')) map.removeLayer('route-waypoints-circle')
      if (map.getLayer('route-points-outer')) map.removeLayer('route-points-outer')
      if (map.getLayer('route-points')) map.removeLayer('route-points')
      if (map.getLayer('route-clean-line')) map.removeLayer('route-clean-line')
      if (map.getLayer('route-clean-glow')) map.removeLayer('route-clean-glow')
      if (map.getLayer('route-standard-line')) map.removeLayer('route-standard-line')
      if (map.getSource('clean-routes')) map.removeSource('clean-routes')
      if (map.getSource('clean-waypoints')) map.removeSource('clean-waypoints')
      return
    }

    const routeData = buildRouteGeoJson(currentRoutePlan)
    const waypointsData = buildRouteWaypointsGeoJson(currentRoutePlan)

    if (map.getSource('clean-routes')) {
      (map.getSource('clean-routes') as GeoJSONSource).setData(routeData)
    } else {
      map.addSource('clean-routes', {
        type: 'geojson',
        data: routeData,
      })
    }

    if (map.getSource('clean-waypoints')) {
      (map.getSource('clean-waypoints') as GeoJSONSource).setData(waypointsData)
    } else {
      map.addSource('clean-waypoints', {
        type: 'geojson',
        data: waypointsData,
      })
    }

    // Standard Direct Route (dashed orange line)
    if (!map.getLayer('route-standard-line')) {
      map.addLayer({
        id: 'route-standard-line',
        type: 'line',
        source: 'clean-routes',
        filter: ['==', ['get', 'routeType'], 'standard'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#F97316',
          'line-width': 4.0,
          'line-dasharray': [2, 2],
          'line-opacity': 0.9,
        },
      })
    }

    // Clean Route Glow Layer (Soft sky blue aura)
    if (!map.getLayer('route-clean-glow')) {
      map.addLayer({
        id: 'route-clean-glow',
        type: 'line',
        source: 'clean-routes',
        filter: ['==', ['get', 'routeType'], 'clean'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#38BDF8',
          'line-width': 10,
          'line-opacity': 0.45,
          'line-blur': 3,
        },
      })
    }

    // Clean Route Foreground (Solid blue line)
    if (!map.getLayer('route-clean-line')) {
      map.addLayer({
        id: 'route-clean-line',
        type: 'line',
        source: 'clean-routes',
        filter: ['==', ['get', 'routeType'], 'clean'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#0284C7',
          'line-width': 5.0,
          'line-opacity': 0.98,
        },
      })
    }

    // Intermediate Waypoint Nodes
    if (!map.getLayer('route-waypoints-circle')) {
      map.addLayer({
        id: 'route-waypoints-circle',
        type: 'circle',
        source: 'clean-waypoints',
        paint: {
          'circle-color': [
            'case',
            ['==', ['get', 'routeType'], 'clean'],
            '#0284C7',
            '#F97316',
          ],
          'circle-radius': 5.5,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
          'circle-opacity': 0.95,
        },
      })
    }

    // Origin & Destination Outer Pulse Ring
    if (!map.getLayer('route-points-outer')) {
      map.addLayer({
        id: 'route-points-outer',
        type: 'circle',
        source: 'clean-routes',
        filter: ['has', 'pointType'],
        paint: {
          'circle-color': 'transparent',
          'circle-radius': 13,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': [
            'case',
            ['==', ['get', 'pointType'], 'origin'],
            '#EF4444',
            '#10B981',
          ],
          'circle-stroke-opacity': 0.85,
        },
      })
    }

    // Origin & Destination solid points
    if (!map.getLayer('route-points')) {
      map.addLayer({
        id: 'route-points',
        type: 'circle',
        source: 'clean-routes',
        filter: ['has', 'pointType'],
        paint: {
          'circle-color': [
            'case',
            ['==', ['get', 'pointType'], 'origin'],
            '#EF4444',
            '#10B981',
          ],
          'circle-radius': 7.5,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
        },
      })
    }

    // Interactive Popups for Route Waypoints
    map.on('mouseenter', 'route-waypoints-circle', (e: any) => {
      map.getCanvas().style.cursor = 'pointer'
      if (!e.features || !e.features[0]) return
      const props = e.features[0].properties
      const coords = (e.features[0].geometry as GeoJSON.Point).coordinates

      if (popupRef.current) popupRef.current.remove()
      popupRef.current = new MapLibrePopup({ closeButton: false, closeOnClick: false, offset: 12 })
        .setLngLat([coords[0], coords[1]])
        .setHTML(
          `<div style="font-family: system-ui; font-size: 11px; padding: 5px 7px; background: #030407; color: #FFF; border-radius: 8px; border: 1px solid #334155; max-width: 210px;">
            <div style="font-size: 8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: ${props.routeType === 'clean' ? '#34D399' : '#F87171'};">${props.routeType === 'clean' ? 'Modeled Green Detour' : 'Direct Arterial Baseline'}</div>
            <div style="font-weight: 700; color: #FFF; margin-top: 2px;">${props.name}</div>
            <div style="font-size: 9.5px; color: #94A3B8; margin-top: 3px;">Modeled AQI Indicator: <b style="color: #FFF;">~${props.aqi}</b> · PM2.5: <b style="color: #FFF;">~${props.pm25} µg/m³</b></div>
            <div style="font-size: 8px; color: #64748B; margin-top: 2px; font-style: italic;">*Illustrative prototype model — not a live micro-sensor measurement</div>
          </div>`
        )
        .addTo(map)
    })

    map.on('mouseleave', 'route-waypoints-circle', () => {
      map.getCanvas().style.cursor = ''
      if (popupRef.current) {
        popupRef.current.remove()
        popupRef.current = null
      }
    })

    // Interactive Popups for Origin/Destination Endpoints
    map.on('mouseenter', 'route-points', (e: any) => {
      map.getCanvas().style.cursor = 'pointer'
      if (!e.features || !e.features[0]) return
      const props = e.features[0].properties
      const coords = (e.features[0].geometry as GeoJSON.Point).coordinates

      if (popupRef.current) popupRef.current.remove()
      popupRef.current = new MapLibrePopup({ closeButton: false, closeOnClick: false, offset: 14 })
        .setLngLat([coords[0], coords[1]])
        .setHTML(
          `<div style="font-family: system-ui; font-size: 11px; padding: 6px; background: #030407; color: #FFF; border-radius: 8px; border: 1px solid ${props.pointType === 'origin' ? '#EF4444' : '#10B981'};">
            <span style="font-size: 8px; font-weight: 800; text-transform: uppercase; color: ${props.pointType === 'origin' ? '#F87171' : '#34D399'};">${props.pointType === 'origin' ? '● Origin Terminal' : '★ Destination Terminal'}</span>
            <div style="font-weight: 700; margin-top: 2px;">${props.name}</div>
            <div style="font-size: 8px; color: #64748B; margin-top: 2px; font-style: italic;">*Corridor transit endpoint</div>
          </div>`
        )
        .addTo(map)
    })

    map.on('mouseleave', 'route-points', () => {
      map.getCanvas().style.cursor = ''
      if (popupRef.current) {
        popupRef.current.remove()
        popupRef.current = null
      }
    })
  }, [showCleanRoute, currentRoutePlan])

  // Setup Clustered & Unclustered Station Layers
  const setupStationLayers = useCallback((map: MapLibreMap) => {
    if (!map || !map.isStyleLoaded()) return

    if (map.getSource('stations')) {
      (map.getSource('stations') as GeoJSONSource).setData(buildGeoJson())
      return
    }

    map.addSource('stations', {
      type: 'geojson',
      data: buildGeoJson(),
      cluster: true,
      clusterMaxZoom: 13,
      clusterRadius: 40,
    })

    // Clusters circle layer — sleek compact glass badges (zero oversized opaque discs)
    map.addLayer({
      id: 'clusters',
      type: 'circle',
      source: 'stations',
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': '#0F172A',
        'circle-radius': ['step', ['get', 'point_count'], 10, 8, 12, 25, 15],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': [
          'step',
          ['get', 'point_count'],
          '#38BDF8',
          8,
          '#34D399',
          25,
          '#FBBF24',
        ],
        'circle-opacity': 0.90,
      },
    })

    // Cluster count label
    map.addLayer({
      id: 'cluster-count',
      type: 'symbol',
      source: 'stations',
      filter: ['has', 'point_count'],
      layout: {
        'text-field': '{point_count_abbreviated}',
        'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
        'text-size': 10,
      },
      paint: {
        'text-color': '#F8FAFC',
      },
    })

    // Selected Station Outer Ring (Electric cyan / sky blue highlight)
    map.addLayer({
      id: 'unclustered-selected-ring',
      type: 'circle',
      source: 'stations',
      filter: ['all', ['!has', 'point_count'], ['==', 'isSelected', true]] as any,
      paint: {
        'circle-color': 'transparent',
        'circle-radius': 10,
        'circle-stroke-width': 2,
        'circle-stroke-color': '#38BDF8',
        'circle-stroke-opacity': 0.95,
      },
    })

    // Unclustered station circle markers — compact 4.5px pin with crisp white border
    map.addLayer({
      id: 'unclustered-point',
      type: 'circle',
      source: 'stations',
      filter: ['!has', 'point_count'],
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': ['case', ['==', ['get', 'isSelected'], true], 6.5, 4.5],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#FFFFFF',
        'circle-opacity': ['case', ['==', ['get', 'isStale'], true], 0.65, 0.95],
      },
    })

    // Click cluster to zoom
    map.on('click', 'clusters', async (e: any) => {
      const features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] })
      const clusterId = features[0]?.properties?.cluster_id
      if (clusterId === undefined) return

      const source = map.getSource('stations') as GeoJSONSource
      try {
        const zoom = await source.getClusterExpansionZoom(clusterId)
        const coords = (features[0].geometry as GeoJSON.Point).coordinates
        map.easeTo({
          center: [coords[0], coords[1]],
          zoom,
        })
      } catch (err) {
        console.warn('Error expanding cluster', err)
      }
    })

    // Click unclustered station point to select and lock in side panel
    map.on('click', 'unclustered-point', (e: any) => {
      if (!e.features || !e.features[0]) return
      const openAqId = e.features[0].properties?.openAqId
      const targetStation = stations.find((s) => s.openAqId === openAqId)
      if (targetStation) {
        onSelectStation(targetStation)
      }
    })

    // Hover unclustered station point to update side panel without large map popups
    map.on('mouseenter', 'unclustered-point', (e: any) => {
      map.getCanvas().style.cursor = 'pointer'
      if (!e.features || !e.features[0]) return
      const openAqId = e.features[0].properties?.openAqId
      const targetStation = stations.find((s) => s.openAqId === openAqId)
      if (targetStation && onHoverStation) {
        onHoverStation(targetStation)
      }
    })

    map.on('mouseleave', 'unclustered-point', () => {
      map.getCanvas().style.cursor = ''
      if (onHoverStation) {
        onHoverStation(null)
      }
    })

    // Cluster pointer cursors
    map.on('mouseenter', 'clusters', () => {
      map.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', 'clusters', () => {
      map.getCanvas().style.cursor = ''
    })
  }, [buildGeoJson, onSelectStation, onHoverStation, stations])

  // Helper: Smoothly fit bounds over current clean commute corridor
  const fitRouteBounds = useCallback((plan: CleanRoutePlan | null) => {
    if (!mapRef.current || !plan) return
    const allCoords = [
      ...(plan.cleanRoute?.coordinates || []),
      ...(plan.standardRoute?.coordinates || []),
    ]
    if (allCoords.length === 0) return

    const minLng = Math.min(...allCoords.map((c) => c[0]))
    const maxLng = Math.max(...allCoords.map((c) => c[0]))
    const minLat = Math.min(...allCoords.map((c) => c[1]))
    const maxLat = Math.max(...allCoords.map((c) => c[1]))

    mapRef.current.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: { top: 90, bottom: 90, left: 80, right: 80 },
        maxZoom: 13.5,
        duration: 1200,
      }
    )
  }, [])

  // 1. Initialize MapLibre ONCE on component mount
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return

    if (typeof window !== 'undefined') {
      try {
        setWorkerUrl('/maplibre-gl-worker.mjs')
      } catch (err) {
        console.warn('Failed to set worker URL', err)
      }
    }

    const initial = PRESET_VIEWS['all-ncr']
    const initialStyleUrl = MAP_STYLES.hybrid.getUrl(mapTilerKey)

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: initialStyleUrl,
      center: initial.center,
      zoom: initial.zoom,
      attributionControl: false,
    })

    map.addControl(
      new NavigationControl({
        showCompass: true,
        showZoom: true,
      }),
      'bottom-right'
    )

    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: '© OpenAQ · MapTiler · Esri, Maxar, Earthstar · CARTO · OpenStreetMap',
      }),
      'bottom-left'
    )

    const handleMoveEnd = () => {
      if (!map) return
      try {
        const bounds = map.getBounds()
        if (!bounds) return
        const north = bounds.getNorth()
        const south = bounds.getSouth()
        const east = bounds.getEast()
        const west = bounds.getWest()

        const visible = stations.filter((st) => {
          const lat = st.coordinates?.latitude
          const lng = st.coordinates?.longitude
          if (typeof lat !== 'number' || typeof lng !== 'number') return false
          return lat >= south && lat <= north && lng >= west && lng <= east
        })

        onViewportChange?.(visible)
      } catch {
        // Safe boundary
      }
    }

    const handleReady = () => {
      setMapLoaded(true)
      setupStationLayers(map)
      setupRouteLayers(map)
      map.resize()
      handleMoveEnd()
    }

    map.on('moveend', handleMoveEnd)
    map.on('load', handleReady)
    map.on('style.load', () => {
      setupStationLayers(map)
      setupRouteLayers(map)
      map.resize()
    })

    // Fail-safe error interception: if MapTiler key is restricted or 403 occurs,
    // switch ONCE and immediately to the resilient direct high-resolution aerial stream.
    map.on('error', (e: any) => {
      const errMsg = e.error?.message || e.message || ''
      const status = e.status || e.error?.status
      const isAuthOrKeyError =
        status === 403 ||
        status === 401 ||
        errMsg.includes('403') ||
        errMsg.includes('Unauthorized') ||
        errMsg.includes('Key usage restricted') ||
        errMsg.includes('Forbidden')

      if (isAuthOrKeyError && !fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true
        console.warn(
          'MapTiler key usage restricted by domain or quota. Gracefully switching to direct Satellite Hybrid aerial stream.'
        )
        setSatelliteSource('direct')
        map.setStyle(SATELLITE_HYBRID_DIRECT_STYLE)
      }
    })

    const timer = setTimeout(() => {
      map.resize()
    }, 250)

    mapRef.current = map

    return () => {
      clearTimeout(timer)
      if (popupRef.current) {
        popupRef.current.remove()
        popupRef.current = null
      }
      map.remove()
      mapRef.current = null
    }
  }, []) // Empty dependency array ensures map is initialized only once!

  // 2. Handle Basemap Style Change dynamically on existing map instance
  const handleStyleChange = (styleKey: 'hybrid' | 'dark' | 'streets') => {
    setActiveStyle(styleKey)
    fallbackAppliedRef.current = false
    if (!mapRef.current) return

    const styleConfig = MAP_STYLES[styleKey]
    const targetStyle = styleConfig.getUrl(mapTilerKey)
    mapRef.current.setStyle(targetStyle)
    if (styleKey === 'hybrid') {
      setSatelliteSource(mapTilerKey ? 'maptiler' : 'direct')
    }
  }

  // 3. Update Station GeoJSON data when stations or selection change
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return
    if (!mapRef.current.isStyleLoaded()) return
    const source = mapRef.current.getSource('stations') as GeoJSONSource | undefined
    if (source) {
      source.setData(buildGeoJson())
    }
  }, [buildGeoJson, mapLoaded])

  // 4. Update Route layers when routing state changes
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return
    if (!mapRef.current.isStyleLoaded()) return
    setupRouteLayers(mapRef.current)
  }, [showCleanRoute, activeRouteKey, customRoutePlan, routeMode, mapLoaded, setupRouteLayers])

  // 5. Automatically focus and zoom over route corridor when Clean-Air Route is toggled on or changed
  useEffect(() => {
    if (!mapRef.current || !mapLoaded || !showCleanRoute || !currentRoutePlan) return
    fitRouteBounds(currentRoutePlan)
  }, [showCleanRoute, activeRouteKey, customRoutePlan, routeMode, mapLoaded, currentRoutePlan, fitRouteBounds])

  // 6. Center map when selected station changes (if clean route is not active)
  useEffect(() => {
    if (!mapRef.current || !selectedStationId || showCleanRoute) return
    const station = stations.find((s) => s.openAqId === selectedStationId)
    if (station?.coordinates?.longitude && station?.coordinates?.latitude) {
      mapRef.current.flyTo({
        center: [station.coordinates.longitude, station.coordinates.latitude],
        zoom: Math.max(mapRef.current.getZoom(), 11),
        essential: true,
      })
    }
  }, [selectedStationId, stations, showCleanRoute])

  // 7. Preset view change handler
  const handlePresetChange = (preset: MapPresetKey) => {
    setActivePreset(preset)
    propOnPresetChange?.(preset)
    setShowCleanRoute(false) // Exit route view to give unhindered regional view
    if (!mapRef.current) return
    const target = PRESET_VIEWS[preset]
    mapRef.current.flyTo({
      center: target.center,
      zoom: target.zoom,
      essential: true,
    })
    setTimeout(() => {
      mapRef.current?.resize()
    }, 350)
  }

  // 8. "Locate Me" Geolocation handler
  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.')
      return
    }

    setLocatingUser(true)
    setLocationError(null)

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingUser(false)
        const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude]

        if (!mapRef.current) return

        if (!userMarkerRef.current) {
          const el = document.createElement('div')
          el.className = 'w-4 h-4 rounded-full border-2 border-white bg-blue-500 shadow-lg animate-pulse'
          userMarkerRef.current = new MapLibreMarker({ element: el })
            .setLngLat(coords)
            .addTo(mapRef.current)
        } else {
          userMarkerRef.current.setLngLat(coords)
        }

        mapRef.current.flyTo({
          center: coords,
          zoom: 12,
          essential: true,
        })
      },
      (err) => {
        setLocatingUser(false)
        if (err.code === 1) {
          setLocationError('Location permission denied.')
        } else {
          setLocationError('Unable to determine location.')
        }
        setTimeout(() => setLocationError(null), 4000)
      },
      { timeout: 10000, enableHighAccuracy: true }
    )
  }

  // 9. Photon Geocoding Search Debounce
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      setSearchResults([])
      setIsSearching(false)
      return
    }

    setIsSearching(true)
    const timeout = setTimeout(async () => {
      try {
        const results = await searchPhotonLocations(searchQuery, 5)
        setSearchResults(results)
      } finally {
        setIsSearching(false)
      }
    }, 320)

    return () => clearTimeout(timeout)
  }, [searchQuery])

  const handleSelectSearchResult = (result: GeocodingResult) => {
    setSearchResults([])
    setSearchQuery('')
    if (!mapRef.current) return
    mapRef.current.flyTo({
      center: result.coordinates,
      zoom: 12,
      essential: true,
    })
  }

  // Toggle clean air route handler
  const handleToggleCleanRoute = () => {
    const next = !showCleanRoute
    setShowCleanRoute(next)
    if (!next && mapRef.current) {
      const target = PRESET_VIEWS[activePreset]
      mapRef.current.flyTo({
        center: target.center,
        zoom: target.zoom,
        essential: true,
      })
    }
  }

  return (
    <div
      className={`relative w-full rounded-2xl overflow-hidden border ${className}`}
      style={{
        background: '#030407',
        borderColor: 'var(--bw-border)',
        minHeight: '560px',
      }}
    >
      {/* Top Floating Controls Bar */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2">
          {/* Left: View Presets, Clean Route Switcher & Filter Toggle */}
          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            {/* Preset Buttons */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl backdrop-blur-md"
              style={{
                background: 'rgba(3, 4, 7, 0.88)',
                border: '1px solid var(--bw-border)',
              }}
            >
              {((['all-ncr', 'new-delhi', 'faridabad', 'ghaziabad', 'noida', 'gurugram', 'greater-noida'] as const)).map((preset) => (
                <button
                  key={preset}
                  onClick={() => handlePresetChange(preset)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                  style={{
                    background:
                      activePreset === preset && !showCleanRoute
                        ? 'var(--bw-primary)'
                        : 'transparent',
                    color:
                      activePreset === preset && !showCleanRoute
                        ? '#FFFFFF'
                        : '#CBD5E1',
                  }}
                >
                  {PRESET_VIEWS[preset].label}
                </button>
              ))}
            </div>

            {/* Filter Toggle Button */}
            <button
              onClick={() => setShowFilterBar(!showFilterBar)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-lg backdrop-blur-md"
              style={{
                background: showFilterBar || activeFiltersCount > 0 ? 'rgba(21, 88, 201, 0.4)' : 'rgba(3, 4, 7, 0.92)',
                border: `1px solid ${activeFiltersCount > 0 ? '#38BDF8' : 'rgba(255, 255, 255, 0.2)'}`,
                color: activeFiltersCount > 0 ? '#93C5FD' : '#FFFFFF',
              }}
              title="Toggle interactive station filters"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters</span>
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-bold">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {/* Clean Air Route Toggle Button */}
            <button
              onClick={handleToggleCleanRoute}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-lg backdrop-blur-md"
              style={{
                background: showCleanRoute && routeMode === 'preset' ? '#10B981' : 'rgba(3, 4, 7, 0.92)',
                border: `1px solid ${showCleanRoute && routeMode === 'preset' ? '#10B981' : 'rgba(255, 255, 255, 0.2)'}`,
                color: showCleanRoute && routeMode === 'preset' ? '#030407' : '#FFFFFF',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Clean-Air Route</span>
              <span
                className="text-[9px] px-1 rounded font-black uppercase"
                style={{
                  background: showCleanRoute && routeMode === 'preset' ? '#030407' : 'rgba(16, 185, 129, 0.25)',
                  color: showCleanRoute && routeMode === 'preset' ? '#10B981' : '#34D399',
                }}
              >
                Model
              </span>
            </button>

            {/* Travel Commute / Work Area Route Button */}
            <button
              onClick={() => {
                setShowCleanRoute(true)
                setRouteMode('custom')
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-lg backdrop-blur-md"
              style={{
                background: showCleanRoute && routeMode === 'custom' ? '#38BDF8' : 'rgba(3, 4, 7, 0.92)',
                border: `1px solid ${showCleanRoute && routeMode === 'custom' ? '#38BDF8' : 'rgba(255, 255, 255, 0.2)'}`,
                color: showCleanRoute && routeMode === 'custom' ? '#030407' : '#FFFFFF',
              }}
              title="Show less polluted clean-air route for work or travel"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>{savedWorkCommute?.dest ? `Work Route (${savedWorkCommute.dest.split(',')[0].trim()})` : 'Travel Route'}</span>
              <span
                className="text-[9px] px-1 rounded font-black uppercase"
                style={{
                  background: showCleanRoute && routeMode === 'custom' ? '#030407' : 'rgba(56, 189, 248, 0.25)',
                  color: showCleanRoute && routeMode === 'custom' ? '#38BDF8' : '#7DD3FC',
                }}
              >
                Travel
              </span>
            </button>
          </div>

          {/* Right: Satellite Engine Pill, Style Switcher & Photon Search */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            {/* Active Satellite Provider Indicator */}
            {activeStyle === 'hybrid' && (
              <div
                className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold backdrop-blur-md"
                style={{
                  background: 'rgba(3, 4, 7, 0.88)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#34D399',
                }}
                title={
                  satelliteSource === 'maptiler'
                    ? 'Streaming MapTiler Satellite Hybrid v4'
                    : 'Streaming High-Resolution Direct Aerial Hybrid'
                }
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Aerial Satellite HD</span>
              </div>
            )}

            {/* Basemap Style Switcher */}
            <div
              className="flex items-center gap-0.5 p-1 rounded-xl backdrop-blur-md"
              style={{
                background: 'rgba(3, 4, 7, 0.88)',
                border: '1px solid var(--bw-border)',
              }}
            >
              {(['hybrid', 'dark', 'streets'] as const).map((styleKey) => (
                <button
                  key={styleKey}
                  onClick={() => handleStyleChange(styleKey)}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                  style={{
                    background: activeStyle === styleKey ? 'rgba(255, 255, 255, 0.22)' : 'transparent',
                    color: activeStyle === styleKey ? '#FFFFFF' : '#CBD5E1',
                  }}
                  title={MAP_STYLES[styleKey].label}
                >
                  {MAP_STYLES[styleKey].icon} {MAP_STYLES[styleKey].label}
                </button>
              ))}
            </div>

            {/* Photon Geocoding Search Input */}
            <div className="relative w-full sm:w-60">
              <div
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl backdrop-blur-md"
                style={{
                  background: 'rgba(3, 4, 7, 0.92)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                }}
              >
                {isSearching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                ) : (
                  <Search className="h-3.5 w-3.5 text-slate-300" />
                )}
                <input
                  type="text"
                  placeholder="Jump to city..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-transparent text-xs outline-none text-white placeholder-slate-400 font-medium"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--bw-text-subtle)' }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Search Results Dropdown */}
              {searchResults.length > 0 && (
                <div
                  className="absolute top-full left-0 right-0 mt-1.5 rounded-xl overflow-hidden shadow-2xl z-30 backdrop-blur-lg flex flex-col"
                  style={{
                    background: 'rgba(10, 15, 29, 0.96)',
                    border: '1px solid var(--bw-border)',
                  }}
                >
                  {searchResults.map((res) => (
                    <button
                      key={res.id}
                      onClick={() => handleSelectSearchResult(res)}
                      className="px-3 py-2 text-left hover:bg-white/10 transition-colors flex items-start gap-2 border-b last:border-0 cursor-pointer"
                      style={{ borderColor: 'var(--bw-border)' }}
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--bw-primary)' }} />
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold leading-tight" style={{ color: 'var(--bw-text)' }}>
                          {res.name}
                        </span>
                        <span className="text-[10px] leading-tight" style={{ color: 'var(--bw-text-subtle)' }}>
                          {res.label}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Expandable Glassmorphic Filter Controls Bar */}
        {showFilterBar && (
          <div
            className="p-3 rounded-2xl shadow-2xl backdrop-blur-xl border flex flex-col gap-2.5 pointer-events-auto transition-all"
            style={{
              background: 'rgba(3, 4, 7, 0.94)',
              borderColor: 'rgba(255, 255, 255, 0.12)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-blue-400" />
                <span className="text-xs font-bold text-white tracking-wide">
                  Station Map Filters
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-300 font-semibold">
                  Showing {displayedStations.length} of {stations.length} stations
                </span>
              </div>

              {activeFiltersCount > 0 && (
                <button
                  onClick={handleResetFilters}
                  className="flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300 cursor-pointer transition"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>

            {/* Filter Rows */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              {/* 1. Pollutant Filter */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Pollutant
                </label>
                <select
                  value={activeFilters.pollutant}
                  onChange={(e) => handleUpdateFilters({ pollutant: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs outline-none cursor-pointer focus:border-blue-500"
                >
                  {POLLUTANT_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. CPCB AQI Category Filter */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  CPCB NAQI Category
                </label>
                <select
                  value={activeFilters.category}
                  onChange={(e) => handleUpdateFilters({ category: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs outline-none cursor-pointer focus:border-blue-500"
                >
                  {CATEGORY_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Freshness Filter */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Freshness
                </label>
                <select
                  value={activeFilters.freshness}
                  onChange={(e) => handleUpdateFilters({ freshness: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs outline-none cursor-pointer focus:border-blue-500"
                >
                  {FRESHNESS_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Monitoring Agency Provider */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Agency / Provider
                </label>
                <select
                  value={activeFilters.provider}
                  onChange={(e) => handleUpdateFilters({ provider: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs outline-none cursor-pointer focus:border-blue-500"
                >
                  {PROVIDER_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clean Route HUD Panel Overlay */}
      {showCleanRoute && (
        <div className="absolute top-14 left-3 bottom-3 z-20 w-80 sm:w-96 max-w-[92vw] flex flex-col pointer-events-none">
          <CleanRoutePanel
            plan={currentRoutePlan}
            stations={displayedStations}
            liveAqiMap={liveAqiMap}
            activeRouteKey={activeRouteKey}
            routeMode={routeMode}
            onRouteModeChange={(mode) => setRouteMode(mode)}
            onRouteChange={(key) => {
              setRouteMode('preset')
              setCustomRoutePlan(null)
              setActiveRouteKey(key)
              const p = PRESET_CLEAN_ROUTES[key]
              if (p?.origin?.coordinates && displayedStations.length > 0) {
                const [oLng, oLat] = p.origin.coordinates
                let nearest = displayedStations[0]
                let minDist = Infinity
                for (const st of displayedStations) {
                  if (st.coordinates?.latitude && st.coordinates?.longitude) {
                    const dist = Math.hypot(oLat - st.coordinates.latitude, oLng - st.coordinates.longitude)
                    if (dist < minDist) {
                      minDist = dist
                      nearest = st
                    }
                  }
                }
                if (nearest) {
                  onSelectStation(nearest)
                }
              }
            }}
            onPlanCalculated={(plan) => {
              setRouteMode('custom')
              setCustomRoutePlan(plan)
              if (plan?.origin?.coordinates && displayedStations.length > 0) {
                const [oLng, oLat] = plan.origin.coordinates
                let nearest = displayedStations[0]
                let minDist = Infinity
                for (const st of displayedStations) {
                  if (st.coordinates?.latitude && st.coordinates?.longitude) {
                    const dist = Math.hypot(oLat - st.coordinates.latitude, oLng - st.coordinates.longitude)
                    if (dist < minDist) {
                      minDist = dist
                      nearest = st
                    }
                  }
                }
                if (nearest) {
                  onSelectStation(nearest)
                }
              }
            }}
            onClose={() => handleToggleCleanRoute()}
          />
        </div>
      )}

      {/* Locate Me Button & Error Toast */}
      <div className="absolute bottom-6 right-14 z-10 flex items-center gap-2">
        {locationError && (
          <div
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur-md shadow-lg"
            style={{
              background: 'rgba(239, 68, 68, 0.9)',
              color: '#FFFFFF',
            }}
          >
            {locationError}
          </div>
        )}
        <button
          onClick={handleLocateMe}
          disabled={locatingUser}
          className="p-2.5 rounded-xl backdrop-blur-md shadow-lg transition-transform hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
          style={{
            background: 'rgba(3, 4, 7, 0.88)',
            border: '1px solid var(--bw-border)',
            color: 'var(--bw-text)',
          }}
          title="Locate my position"
          aria-label="Locate my position"
        >
          {locatingUser ? (
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--bw-primary)' }} />
          ) : (
            <Crosshair className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
          )}
        </button>
      </div>

      {/* Map Legend & Active Station Count Pill */}
      <div
        className="absolute bottom-3 left-3 z-10 hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl backdrop-blur-md text-[10px]"
        style={{
          background: 'rgba(3, 4, 7, 0.88)',
          border: '1px solid var(--bw-border)',
          color: 'var(--bw-text-subtle)',
        }}
      >
        <div className="flex items-center gap-1 font-semibold text-slate-300 pr-1.5 border-r border-white/10">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{displayedStations.length} Stations</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#10B981' }} />
          <span>Good</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#84CC16' }} />
          <span>Satisfactory</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#EAB308' }} />
          <span>Moderate</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#F97316' }} />
          <span>Poor</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#EF4444' }} />
          <span>Very Poor</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#7F1D1D' }} />
          <span>Severe</span>
        </div>
        <div className="flex items-center gap-1 ml-1 border-l pl-2" style={{ borderColor: 'var(--bw-border)' }}>
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#64748B' }} />
          <span>Stale / Insufficient</span>
        </div>
      </div>

      {/* Map Canvas Container */}
      <div
        ref={mapContainerRef}
        className="w-full h-full"
        style={{ minHeight: '560px', width: '100%' }}
      />
    </div>
  )
}
