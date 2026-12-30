/* MPMapAdapter: wrapper peta Google Maps JS API dengan fallback Leaflet. */
(() => {
  "use strict";

  const DEFAULT_TILES =
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
  const instances = new Map();

  function hasGoogleMaps() {
    return Boolean(
      window.google &&
        window.google.maps &&
        typeof window.google.maps.Map === "function"
    );
  }

  function createGoogleAdapter(container, opts) {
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
      strokeColor: "#635BFF",
      strokeOpacity: 0.9,
      strokeWeight: 2,
      fillColor: "#635BFF",
      fillOpacity: 0.08,
      clickable: false
    });

    const infoWindow = new gmaps.InfoWindow();
    let markers = [];

    function clearMarkers() {
      markers.forEach((m) => m.setMap(null));
      markers = [];
      infoWindow.close();
    }

    function setMarkers(items = []) {
      clearMarkers();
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

  function createLeafletAdapter(container, opts) {
    if (!window.L) return null;

    const map = window.L.map(container, {
      scrollWheelZoom: opts.scrollWheelZoom ?? false
    }).setView([opts.lat, opts.lon], opts.zoom || 14);

    window.L.tileLayer(opts.tileUrl || DEFAULT_TILES, {
      maxZoom: 19,
      attribution: "Tiles &copy; Esri"
    }).addTo(map);

    const circle = window.L.circle([opts.lat, opts.lon], {
      radius: opts.radius || 1000,
      color: "#635BFF",
      fillColor: "#635BFF",
      fillOpacity: 0.08,
      weight: 2,
      dashArray: "6 5"
    }).addTo(map);

    const layerGroup = window.L.layerGroup().addTo(map);

    function clearMarkers() {
      layerGroup.clearLayers();
      map.closePopup();
    }

    function setMarkers(items = []) {
      clearMarkers();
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
      closeInfoWindow() {
        map.closePopup();
      },
      invalidateSize() {
        map.invalidateSize();
      }
    };
  }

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

      const adapter = hasGoogleMaps()
        ? createGoogleAdapter(el, opts)
        : createLeafletAdapter(el, opts);

      if (adapter) {
        instances.set(key, adapter);
      }
      return adapter;
    },

    get(containerId) {
      return instances.get(containerId) || null;
    }
  };
})();
