/* MPMapAdapter: wrapper peta Google Maps JS API dengan fallback otomatis ke Leaflet (Esri World Street Map). */
(() => {
  "use strict";

  const DEFAULT_TILES =
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
  const FALLBACK_OSM_TILES =
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  const instances = new Map();
  let googleFailed = false;

  function hasGoogleMaps() {
    if (googleFailed) return false;
    return Boolean(
      window.google &&
        window.google.maps &&
        typeof window.google.maps.Map === "function"
    );
  }

  function buildGoogleAdapter(container, opts) {
    const gmaps = window.google.maps;
    const center = { lat: opts.lat, lng: opts.lon };

    const map = new gmaps.Map(container, {
      center,
      zoom: opts.zoom || 14,
      mapTypeId: gmaps.MapTypeId.ROADMAP,
      streetViewControl: false,
      fullscreenControl: true,
      mapTypeControl: false
    });

    const circle = new gmaps.Circle({
      map,
      center,
      radius: opts.radius || 1000,
      strokeColor: "#0F766E",
      strokeOpacity: 0.9,
      strokeWeight: 2,
      fillColor: "#0F766E",
      fillOpacity: 0.08,
      clickable: false
    });

    const infoWindow = new gmaps.InfoWindow();
    let markers = [];
    let markerClickLock = false;
    let lastMarkers = [];

    function clearMarkers() {
      markers.forEach((m) => m.setMap(null));
      markers = [];
      lastMarkers = [];
      infoWindow.close();
    }

    function setMarkers(items = []) {
      clearMarkers();
      lastMarkers = items;
      markers = items.map((item) => {
        const marker = new gmaps.Marker({
          map,
          position: { lat: item.lat, lng: item.lon },
          title: item.title || "",
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: item.color || "#F79009",
            fillOpacity: 1,
            strokeColor: "#FFFFFF",
            strokeWeight: 2
          }
        });

        marker.addListener("click", () => {
          markerClickLock = true;
          setTimeout(() => { markerClickLock = false; }, 160);

          if (item.popupHtml) {
            infoWindow.setContent(item.popupHtml);
            infoWindow.open({ anchor: marker, map });
          }
          if (typeof item.onClick === "function") {
            item.onClick(item);
          }
        });

        return marker;
      });
    }

    map.addListener("click", (e) => {
      if (markerClickLock) return;
      infoWindow.close();
      if (typeof opts.onClose === "function") {
        opts.onClose();
      }
      if (typeof opts.onMapClick === "function" && e.latLng) {
        opts.onMapClick(e.latLng.lat(), e.latLng.lng());
      }
    });

    infoWindow.addListener("closeclick", () => {
      if (typeof opts.onClose === "function") {
        opts.onClose();
      }
    });

    return {
      provider: "google",
      setView(lat, lon, zoom) {
        if (typeof lat !== "number" || typeof lon !== "number") return;
        const pos = { lat, lng: lon };
        map.panTo(pos);
        circle.setCenter(pos);
        if (typeof zoom === "number") {
          map.setZoom(zoom);
        }
      },
      setRadius(radiusMeters) {
        if (typeof radiusMeters !== "number" || Number.isNaN(radiusMeters)) return;
        circle.setRadius(radiusMeters);
      },
      setMarkers,
      clearMarkers,
      getLastMarkers: () => lastMarkers,
      getCenter: () => {
        const c = circle.getCenter();
        return c ? { lat: c.lat(), lon: c.lng() } : { lat: opts.lat, lon: opts.lon };
      },
      getRadius: () => circle.getRadius(),
      getZoom: () => map.getZoom(),
      closeInfoWindow() {
        infoWindow.close();
      },
      invalidateSize() {
        const c = circle.getCenter();
        gmaps.event.trigger(map, "resize");
        if (c) map.setCenter(c);
      }
    };
  }

  function buildLeafletAdapter(container, opts) {
    if (!window.L) return null;

    const map = window.L.map(container, {
      scrollWheelZoom: opts.scrollWheelZoom ?? false
    }).setView([opts.lat, opts.lon], opts.zoom || 14);

    const tile = window.L.tileLayer(opts.tileUrl || DEFAULT_TILES, {
      maxZoom: 19,
      attribution: "Tiles &copy; Esri"
    });
    tile.on("tileerror", () => {
      if (!tile._mpFallbackDone) {
        tile._mpFallbackDone = true;
        window.L.tileLayer(FALLBACK_OSM_TILES, {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap"
        }).addTo(map);
      }
    });
    tile.addTo(map);

    const circle = window.L.circle([opts.lat, opts.lon], {
      radius: opts.radius || 1000,
      color: "#0F766E",
      fillColor: "#0F766E",
      fillOpacity: 0.08,
      weight: 2,
      dashArray: "6 5"
    }).addTo(map);

    const layerGroup = window.L.layerGroup().addTo(map);
    let lastMarkers = [];

    function clearMarkers() {
      layerGroup.clearLayers();
      lastMarkers = [];
      map.closePopup();
    }

    function setMarkers(items = []) {
      clearMarkers();
      lastMarkers = items;
      items.forEach((item) => {
        const marker = window.L.circleMarker([item.lat, item.lon], {
          radius: 7,
          color: "#FFFFFF",
          weight: 2,
          fillColor: item.color || "#F79009",
          fillOpacity: 1
        });

        if (item.popupHtml) {
          marker.bindPopup(item.popupHtml);
        }
        if (typeof item.onClick === "function") {
          marker.on("click", () => item.onClick(item));
        }
        marker.addTo(layerGroup);
      });
    }

    map.on("click", (e) => {
      map.closePopup();
      if (typeof opts.onClose === "function") {
        opts.onClose();
      }
      if (typeof opts.onMapClick === "function" && e.latlng) {
        opts.onMapClick(e.latlng.lat, e.latlng.lng);
      }
    });

    map.on("popupclose", () => {
      if (typeof opts.onClose === "function") {
        opts.onClose();
      }
    });

    return {
      provider: "leaflet",
      setView(lat, lon, zoom) {
        if (typeof lat !== "number" || typeof lon !== "number") return;
        const targetZoom = typeof zoom === "number" ? zoom : map.getZoom();
        map.setView([lat, lon], targetZoom);
        circle.setLatLng([lat, lon]);
      },
      setRadius(radiusMeters) {
        if (typeof radiusMeters !== "number" || Number.isNaN(radiusMeters)) return;
        circle.setRadius(radiusMeters);
      },
      setMarkers,
      clearMarkers,
      getLastMarkers: () => lastMarkers,
      getCenter: () => {
        const c = circle.getLatLng();
        return c ? { lat: c.lat, lon: c.lng } : { lat: opts.lat, lon: opts.lon };
      },
      getRadius: () => circle.getRadius(),
      getZoom: () => map.getZoom(),
      closeInfoWindow() {
        map.closePopup();
      },
      invalidateSize() {
        map.invalidateSize();
      }
    };
  }

  function createProxy(container, opts) {
    let inner = hasGoogleMaps()
      ? buildGoogleAdapter(container, opts)
      : buildLeafletAdapter(container, opts);

    const proxy = {
      get provider() { return inner?.provider || "none"; },
      setView(lat, lon, zoom) { inner?.setView(lat, lon, zoom); },
      setRadius(r) { inner?.setRadius(r); },
      setMarkers(items) { inner?.setMarkers(items); },
      clearMarkers() { inner?.clearMarkers(); },
      closeInfoWindow() { inner?.closeInfoWindow(); },
      invalidateSize() { inner?.invalidateSize(); },
      switchToLeaflet() {
        if (!window.L) return;
        if (inner?.provider === "leaflet") {
          inner.invalidateSize();
          return;
        }
        const c = inner?.getCenter?.() || { lat: opts.lat, lon: opts.lon };
        const r = inner?.getRadius?.() ?? opts.radius;
        const z = inner?.getZoom?.() ?? opts.zoom;
        const prevMarkers = inner?.getLastMarkers?.() || [];
        container.innerHTML = "";
        inner = buildLeafletAdapter(container, { ...opts, lat: c.lat, lon: c.lon, radius: r, zoom: z });
        if (prevMarkers.length) inner?.setMarkers(prevMarkers);
        setTimeout(() => inner?.invalidateSize(), 60);
      }
    };
    return proxy;
  }

  function fallbackAllToLeaflet() {
    googleFailed = true;
    instances.forEach((proxy) => proxy.switchToLeaflet?.());
  }

  // Dipanggil otomatis oleh Google Maps JS API jika key invalid / quota / auth error
  const prevAuthFail = window.gm_authFailure;
  window.gm_authFailure = () => {
    if (typeof prevAuthFail === "function") prevAuthFail();
    fallbackAllToLeaflet();
  };

  window.MPMapAdapter = {
    create(containerId, options = {}) {
      const el =
        typeof containerId === "string"
          ? document.getElementById(containerId)
          : containerId;
      if (!el) return null;

      const key = el.id || el;
      if (instances.has(key)) {
        return instances.get(key);
      }

      const opts = {
        lat: typeof options.lat === "number" ? options.lat : -8.6535,
        lon: typeof options.lon === "number" ? options.lon : 115.2494,
        zoom: options.zoom || 14,
        radius: options.radius || 1000,
        scrollWheelZoom: options.scrollWheelZoom,
        tileUrl: options.tileUrl,
        onClose: options.onClose,
        onMapClick: options.onMapClick
      };

      const proxy = createProxy(el, opts);
      instances.set(key, proxy);
      return proxy;
    },

    get(containerId) {
      return instances.get(containerId) || null;
    },

    fallbackToLeaflet: fallbackAllToLeaflet
  };
})();
