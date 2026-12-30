(function () {
  const hasGoogle = () => !!(window.google && window.google.maps);

  function createGoogleAdapter(el, opts) {
    const map = new google.maps.Map(el, {
      center: { lat: opts.lat, lng: opts.lon },
      zoom: opts.zoom || 14,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true
    });

    const circle = new google.maps.Circle({
      map,
      center: { lat: opts.lat, lng: opts.lon },
      radius: opts.radius || 1000,
      strokeColor: "#635BFF",
      strokeOpacity: 0.9,
      strokeWeight: 2,
      fillColor: "#635BFF",
      fillOpacity: 0.08
    });

    const infoWindow = new google.maps.InfoWindow();
    let markers = [];

    if (typeof opts.onMapClick === "function") {
      map.addListener("click", (e) => {
        if (!e.latLng) return;
        opts.onMapClick(e.latLng.lat(), e.latLng.lng());
      });
    }

    return {
      kind: "google",
      raw: map,
      setView(lat, lon, zoom) {
        map.setCenter({ lat, lng: lon });
        if (typeof zoom === "number") map.setZoom(zoom);
        circle.setCenter({ lat, lng: lon });
      },
      setRadius(radius) {
        circle.setRadius(radius);
      },
      clearMarkers() {
        markers.forEach((m) => m.setMap(null));
        markers = [];
      },
      setMarkers(items) {
        this.clearMarkers();
        markers = (items || []).map((item) => {
          const marker = new google.maps.Marker({
            map,
            position: { lat: item.lat, lng: item.lon },
            title: item.title || "",
            icon: {
              path: google.maps.SymbolPath.CIRCLE,
              scale: 7,
              fillColor: item.color || "#F79009",
              fillOpacity: 1,
              strokeColor: "#ffffff",
              strokeWeight: 2
            }
          });
          marker.addListener("click", () => {
            if (item.popupHtml) {
              infoWindow.setContent(item.popupHtml);
              infoWindow.open({ anchor: marker, map });
            }
            if (typeof item.onClick === "function") item.onClick(item);
          });
          return marker;
        });
      },
      invalidateSize() {
        google.maps.event.trigger(map, "resize");
      }
    };
  }

  function createLeafletAdapter(el, opts) {
    const map = L.map(el).setView([opts.lat, opts.lon], opts.zoom || 14);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      attribution: "Tiles &copy; Esri"
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    const circle = L.circle([opts.lat, opts.lon], {
      radius: opts.radius || 1000,
      color: "#635BFF",
      fillColor: "#635BFF",
      fillOpacity: 0.08
    }).addTo(map);

    if (typeof opts.onMapClick === "function") {
      map.on("click", (e) => opts.onMapClick(e.latlng.lat, e.latlng.lng));
    }

    return {
      kind: "leaflet",
      raw: map,
      setView(lat, lon, zoom) {
        map.setView([lat, lon], typeof zoom === "number" ? zoom : map.getZoom());
        circle.setLatLng([lat, lon]);
      },
      setRadius(radius) {
        circle.setRadius(radius);
      },
      clearMarkers() {
        layer.clearLayers();
      },
      setMarkers(items) {
        this.clearMarkers();
        (items || []).forEach((item) => {
          const m = L.circleMarker([item.lat, item.lon], {
            radius: 7,
            color: "#fff",
            weight: 2,
            fillColor: item.color || "#F79009",
            fillOpacity: 1
          }).addTo(layer);
          if (item.popupHtml) m.bindPopup(item.popupHtml);
          if (typeof item.onClick === "function") m.on("click", () => item.onClick(item));
        });
      },
      invalidateSize() {
        map.invalidateSize();
      }
    };
  }

  window.MPMapAdapter = {
    create(elementId, opts = {}) {
      const el = document.getElementById(elementId);
      if (!el) return null;
      return hasGoogle() ? createGoogleAdapter(el, opts) : createLeafletAdapter(el, opts);
    }
  };
})();
