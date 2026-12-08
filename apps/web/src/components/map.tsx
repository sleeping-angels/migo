import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import { Component, useContext, useEffect, useMemo } from 'react';
import { Map as BaseMap, type MapRef, useMap } from '@/components/ui/map';
import { ThemeContext } from '@/hooks/use-theme';
import { paintStyle } from '@/lib/map-palette';
import { cn } from '@/lib/utils';
import { MIAGAO_CENTER, MIAGAO_VIEW_BOUNDS } from '@/lib/miagao';

/* Serve MapLibre's worker from our build, not unpkg, so maps work offline. */
setWorkerUrl(workerUrl);

const DEFAULT_ZOOM = 11;
/* The furthest out a map zooms. */
const MIN_ZOOM = 9;

/* OpenFreeMap's Liberty: detailed labels, roads and 3D buildings. */
const LIBERTY = 'https://tiles.openfreemap.org/styles/liberty';

/* Liberty's style JSON, fetched once per session; tiles load from it. */
const libertyQuery = queryOptions({
  queryKey: ['basemap', 'liberty'],
  queryFn: async (): Promise<StyleSpecification> => {
    const response = await fetch(LIBERTY);
    if (!response.ok) throw new Error(`Liberty style: ${response.status}`);
    return response.json();
  },
  staleTime: Infinity,
});

/**
 * Liberty recolored for both themes before MapLibre draws it, so the stock
 * colors never flash. Undefined until the style JSON arrives.
 */
function useBasemapStyles() {
  const { data } = useQuery(libertyQuery);
  return useMemo(
    () =>
      data && {
        light: paintStyle(data, 'light'),
        dark: paintStyle(data, 'dark'),
      },
    [data],
  );
}

/**
 * MapLibre opens the compact attribution until the first drag, covering much
 * of a small map. Collapse it once the base map's attribution arrives; its
 * info button still opens it.
 */
function CollapsedAttribution() {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const collapse = () => {
      const open = map.getContainer().querySelector('.maplibregl-compact-show');
      if (!open) return;
      open.classList.remove('maplibregl-compact-show');
      map.off('styledata', collapse);
      map.off('sourcedata', collapse);
    };
    // The same events MapLibre updates the attribution on.
    map.on('styledata', collapse);
    map.on('sourcedata', collapse);
    return () => {
      map.off('styledata', collapse);
      map.off('sourcedata', collapse);
    };
  }, [map]);
  return null;
}

type MapProps = React.ComponentProps<typeof BaseMap> & {
  ref?: React.Ref<MapRef>;
};

/**
 * Shows a note in the map's place when it fails, most often because the
 * browser has no WebGL2, so the rest of the page keeps working.
 */
class MapBoundary extends Component<
  { className?: string; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="note"
        className={cn(
          'flex items-center justify-center bg-muted p-4 text-center text-sm text-muted-foreground',
          this.props.className,
        )}
      >
        Map unavailable on this device.
      </div>
    );
  }
}

/** The app's map: mapcn's `Map` with our base map, view and theme; any prop overrides them. */
export function Map(props: MapProps) {
  return (
    <MapBoundary className={props.className}>
      <ThemedMap {...props} />
    </MapBoundary>
  );
}

function ThemedMap({ ref, children, ...props }: MapProps) {
  // mapcn only reads a `dark` or `light` class on <html> and otherwise follows
  // the OS, but our toggle sets no class in light mode. Pass the chosen theme;
  // leave "system" (or no provider) to mapcn, which then follows the OS as we do.
  const theme = useContext(ThemeContext)?.theme;
  const styles = useBasemapStyles();
  return (
    <BaseMap
      ref={ref}
      center={MIAGAO_CENTER}
      zoom={DEFAULT_ZOOM}
      // Panning and zooming out stop at Miagao.
      maxBounds={MIAGAO_VIEW_BOUNDS}
      minZoom={MIN_ZOOM}
      theme={theme === 'system' ? undefined : theme}
      // A blank base with the loader until our styles are ready; mapcn then swaps them in.
      {...(styles ? { styles } : { blank: true, loading: true })}
      {...props}
    >
      <CollapsedAttribution />
      {children}
    </BaseMap>
  );
}
