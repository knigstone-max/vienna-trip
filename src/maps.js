import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { cats, embedUrl, mapsUrl, placeById, places } from "./places.js";

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
  ));
}

function pinIcon(color) {
  return L.divIcon({
    className: "pin-wrap",
    html: `<span class="pin" style="background:${color}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -14],
  });
}

function popupHtml(place) {
  const site = place.site
    ? `<a href="${esc(place.site)}" target="_blank" rel="noopener noreferrer">אתר</a> · `
    : "";
  return `<div class="map-popup" dir="rtl">
    <strong>${esc(place.label)}</strong>
    <p dir="ltr">${esc(place.address)}</p>
    <p>${esc(place.blurb)}</p>
    <p>${site}<a href="${esc(mapsUrl(place.query))}" target="_blank" rel="noopener noreferrer">גוגל מפות</a></p>
  </div>`;
}

function mountLeaflet(element) {
  const map = L.map(element, {
    scrollWheelZoom: false,
    zoomControl: true,
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  const markers = new Map();
  places.forEach((place) => {
    const marker = L.marker([place.lat, place.lng], {
      icon: pinIcon(cats[place.cat].color),
      title: place.label,
    });
    marker.bindPopup(popupHtml(place), { autoPanPadding: [24, 24] });
    marker.addTo(map);
    markers.set(place.id, marker);
  });

  const fit = (cat) => {
    const visible = places.filter((place) => cat === "all" || place.cat === cat);
    if (!visible.length) return;
    if (visible.length === 1) {
      map.setView([visible[0].lat, visible[0].lng], 16);
      return;
    }
    map.fitBounds(visible.map((place) => [place.lat, place.lng]), {
      padding: [28, 28],
      maxZoom: 15,
    });
  };

  const show = (cat) => {
    places.forEach((place) => {
      const marker = markers.get(place.id);
      const on = cat === "all" || place.cat === cat;
      if (on) marker.addTo(map);
      else map.removeLayer(marker);
    });
    fit(cat);
  };

  const focus = (id) => {
    const place = placeById(id);
    const marker = markers.get(id);
    if (!place || !marker) return;
    if (!map.hasLayer(marker)) marker.addTo(map);
    map.flyTo([place.lat, place.lng], 16, { duration: 0.6 });
    marker.openPopup();
  };

  show("all");
  map.invalidateSize();
  window.addEventListener("resize", () => map.invalidateSize());
  setTimeout(() => map.invalidateSize(), 250);

  return { map, show, focus };
}

function bindChips(buttons, onPick) {
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      buttons.forEach((item) => {
        const on = item === button;
        item.classList.toggle("is-active", on);
        item.setAttribute("aria-pressed", on ? "true" : "false");
      });
      const value = button.dataset.place
        || button.dataset.homeFilter
        || button.dataset.fullFilter
        || button.dataset.filter;
      onPick(value);
    });
  });
}

function initHome() {
  const mapEl = document.querySelector("#home-leaflet");
  const iframe = document.querySelector("#home-gmap");
  if (!mapEl || !iframe) return;

  const api = mountLeaflet(mapEl);
  const switches = [...document.querySelectorAll("[data-gswitch]")];
  bindChips(switches, (id) => {
    const place = placeById(id);
    if (!place) return;
    iframe.src = embedUrl(place.query);
    api.focus(id);
  });

  const filters = [...document.querySelectorAll("[data-home-filter]")];
  bindChips(filters, (cat) => api.show(cat));
}

function initFull() {
  const mapEl = document.querySelector("#full-leaflet");
  const iframe = document.querySelector("#full-gmap");
  const list = document.querySelector("#place-list");
  const current = document.querySelector("#map-current");
  if (!mapEl || !iframe || !list) return;

  const api = mountLeaflet(mapEl);

  const setEmbed = (place) => {
    iframe.src = embedUrl(place.query);
    if (current) current.textContent = place.label;
    list.querySelectorAll("button").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.id === place.id);
    });
  };

  places.forEach((place) => {
    const item = document.createElement("li");
    item.dataset.cat = place.cat;
    const site = place.site
      ? `<a href="${esc(place.site)}" target="_blank" rel="noopener noreferrer">אתר</a>`
      : "";
    item.innerHTML = `
      <button type="button" data-id="${esc(place.id)}">${esc(place.label)}</button>
      <p dir="ltr">${esc(place.address)}</p>
      <p>${esc(place.blurb)}</p>
      <p class="row-links">
        <a href="${esc(mapsUrl(place.query))}" target="_blank" rel="noopener noreferrer">גוגל מפות</a>
        ${site}
      </p>`;
    item.querySelector("button").addEventListener("click", () => {
      api.focus(place.id);
      setEmbed(place);
    });
    list.appendChild(item);
  });

  const filters = [...document.querySelectorAll("[data-full-filter]")];
  bindChips(filters, (cat) => {
    api.show(cat);
    list.querySelectorAll("li").forEach((item) => {
      item.hidden = cat !== "all" && item.dataset.cat !== cat;
    });
  });

  setEmbed(placeById("admiral"));
}

export function initMaps() {
  initHome();
  initFull();
}
