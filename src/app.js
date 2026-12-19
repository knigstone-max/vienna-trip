import L from "leaflet";
import { RATE, cats, credits, days, lines, pois, presets, shekels } from "./data.js";

const base = import.meta.env.BASE_URL;
const byId = new Map(pois.map((poi) => [poi.id, poi]));
const SAVED_KEY = "vienna-trip-saved";
const TILE_KEY = "vienna-trip-tiles";

const ICONS = {
  hotel: `<path d="M3 18V9h5V5h8v4h5v9"/><path d="M3 14h18"/>`,
  mall: `<path d="M4 20V9l8-5 8 5v11"/><path d="M10 20v-6h4v6"/>`,
  shop: `<path d="M6 8h12l-1.2 11H7.2L6 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>`,
  austrian: `<path d="M8 13c.2-3 2-5 4-5s3.8 2 4 5c.2 2.4-1.4 4-4 4s-4.2-1.6-4-4z"/><path d="M9.2 11.2c1.6-2.4 4-2.4 5.6 0"/><path d="M12 8.2v7.2"/>`,
  meat: `<path d="M8 13c.2-3.4 2.4-6 5.2-5.6 2.6.4 4.2 2.6 4.2 5.2 0 3.2-2.4 5.4-5.2 5.4-3.2 0-4.6-2-4.2-5z"/><path d="M10.2 12.6c1.2.6 2.6.6 3.8 0"/>`,
  italian: `<path d="M12 4.5 19 18H5z"/><path d="M12 9.2v.2M10.2 12.2h.2M13.2 13.4h.2M11.4 15.2h.2"/>`,
  dairy: `<path d="M8 8h7v5.2a3.5 3.5 0 0 1-7 0V8z"/><path d="M15 9.2h2a1.8 1.8 0 0 1 0 3.6h-2"/><path d="M10 5.2c.3 1 .3 1.5 0 2.4M12.4 5.2c.3 1 .3 1.5 0 2.4"/>`,
  bar: `<path d="M8 8h7v7.2a2.8 2.8 0 0 1-2.8 2.8h-1.4A2.8 2.8 0 0 1 8 15.2V8z"/><path d="M15 9.4h2.2a1.7 1.7 0 0 1 0 3.4H15"/><path d="M9.4 8c.4-1.6 1-1.6 1.3 0M12 8c.4-1.6 1-1.6 1.3 0"/>`,
  street: `<path d="M4 10h16"/><path d="M6 10v8h12v-8"/><path d="M6 10c1-2.4 2-2.4 3 0s2-2.4 3 0 2-2.4 3 0 2-2.4 3 0"/>`,
  metro: `<rect x="4" y="6" width="16" height="12" rx="2.5"/><path d="M8 18l-2 3M16 18l2 3M8 6V4M16 6V4M4 12h16"/>`,
  landmark: `<path d="M12 3l2.2 5.5H20l-4.6 3.6L18 18l-6-3.8L6 18l2.6-5.9L4 8.5h5.8z"/>`,
};

const state = {
  cats: Object.fromEntries(Object.keys(cats).map((id) => [id, true])),
  q: "",
  saved: loadSaved(),
  savedOnly: false,
  sunday: false,
  day: null,
  selected: null,
  tiles: localStorage.getItem(TILE_KEY) === "streets" ? "streets" : "night",
};

let map;
let markers;
let routeLine;
let routeShade;
let dossierFor = null;
let labelsOn = false;
const built = {};

const ui = {};

export function init() {
  for (const day of days) {
    for (const id of day.ids) {
      if (!byId.has(id)) console.error("missing route stop", id);
    }
  }
  cacheUi();
  buildMap();
  renderChips();
  bindShell();
  sync();
  map.fitBounds(L.latLngBounds(frameList(pois).map((poi) => [poi.lat, poi.lng])), pads());
  syncHud();
  window.addEventListener("resize", syncHud);
}

function cacheUi() {
  for (const id of ["q", "chips", "dock", "dock-handle", "list-view", "list-meta", "list", "dossier", "overlay", "overlay-body", "overlay-close", "route-banner", "zone", "tile-toggle", "saved-toggle", "saved-count"]) {
    ui[id] = document.getElementById(id);
  }
}

function buildMap() {
  map = L.map(document.getElementById("map"), {
    zoomControl: true,
    scrollWheelZoom: true,
    minZoom: 11,
  });
  map.attributionControl.setPosition("bottomleft");
  map.attributionControl.setPrefix(false);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map);
  markers = new Map(pois.map((poi) => {
    const marker = L.marker([poi.lat, poi.lng], {
      icon: iconFor(poi),
      keyboard: true,
      title: poi.cat === "hotel" ? `${poi.heb} $${poi.priceBadge}` : poi.heb,
      zIndexOffset: poi.cat === "hotel" ? 900 : 220,
      riseOnHover: true,
    });
    if (poi.cat === "hotel") {
      marker.bindTooltip(hotelTip(poi), { className: "hotel-tip", direction: "top", offset: [0, -20], opacity: 1 });
    }
    marker.on("click", () => select(poi.id));
    return [poi.id, marker];
  }));
  map.on("zoomend", () => {
    const next = map.getZoom() >= 15;
    if (next !== labelsOn) {
      labelsOn = next;
      updateMarkers();
    }
  });
  map.on("click", () => {
    if (state.selected || window.innerWidth < 900) backToMap();
  });
}

function bindShell() {
  ui.q.addEventListener("input", () => {
    state.q = ui.q.value;
    sync({ refit: true });
  });
  ui["dock-handle"].addEventListener("click", () => {
    const open = ui.dock.classList.contains("is-open");
    if (!open) {
      ui.dock.classList.add("is-open");
      return;
    }
    backToMap();
  });
  ui["saved-toggle"].addEventListener("click", () => {
    state.savedOnly = !state.savedOnly;
    ui["saved-toggle"].setAttribute("aria-pressed", state.savedOnly ? "true" : "false");
    sync({ refit: true });
  });
  ui["tile-toggle"].addEventListener("click", () => {
    state.tiles = state.tiles === "night" ? "streets" : "night";
    localStorage.setItem(TILE_KEY, state.tiles);
    paintTileButton();
  });
  document.querySelectorAll("[data-open]").forEach((button) => {
    button.addEventListener("click", () => openOverlay(button.dataset.open));
  });
  ui["overlay-close"].addEventListener("click", closeOverlay);
  ui.overlay.addEventListener("click", (event) => {
    if (event.target === ui.overlay) closeOverlay();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!ui.overlay.hidden) {
      closeOverlay();
      return;
    }
    if (state.selected || ui.dock.classList.contains("is-open")) backToMap();
  });
  paintTileButton();
}

function renderChips() {
  const buttons = Object.entries(cats).map(([id, cat]) => (
    `<button type="button" class="chip" data-cat="${id}" aria-pressed="true" style="--c:${cat.color}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>
      <span>${cat.chip || cat.heb}</span>
      <b class="count">0</b>
    </button>`
  )).join("");
  ui.chips.innerHTML = `
    <button type="button" class="chip ghost" data-act="all" aria-pressed="true">הכל</button>
    <button type="button" class="chip ghost" data-act="clear">נקה</button>
    <button type="button" class="chip ghost" data-act="food">אוכל</button>
    <button type="button" class="chip ghost" data-act="shopping">שופינג</button>
    ${buttons}
    <button type="button" class="chip sun" data-act="sunday" aria-pressed="false">ראשון</button>
    <button type="button" class="chip ghost" data-act="fit">התאם מפה</button>`;
  ui.chips.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.cat) {
      state.cats[button.dataset.cat] = !state.cats[button.dataset.cat];
      sync({ refit: true });
      return;
    }
    if (button.dataset.act === "sunday") {
      state.sunday = !state.sunday;
      sync({ refit: true });
    } else if (button.dataset.act === "all") {
      for (const id of Object.keys(state.cats)) state.cats[id] = true;
      state.sunday = false;
      sync({ refit: true });
    } else if (button.dataset.act === "food") {
      setOnly(presets.food);
      sync({ refit: true });
    } else if (button.dataset.act === "shopping") {
      setOnly(presets.shop);
      sync({ refit: true });
    } else if (button.dataset.act === "clear") {
      state.q = "";
      ui.q.value = "";
      state.savedOnly = false;
      state.sunday = false;
      state.day = null;
      ui["saved-toggle"].setAttribute("aria-pressed", "false");
      for (const id of Object.keys(state.cats)) state.cats[id] = true;
      sync({ refit: true });
    } else if (button.dataset.act === "fit") {
      const visible = pois.filter((poi) => matches(poi));
      const target = visible.length ? frameList(visible) : frameList(pois);
      map.fitBounds(L.latLngBounds(target.map((poi) => [poi.lat, poi.lng])), pads());
    }
  });
}

function setOnly(ids) {
  for (const id of Object.keys(state.cats)) state.cats[id] = ids.includes(id);
}

function sync(options = {}) {
  updateChips();
  updateList();
  updateMarkers();
  drawRoute(Boolean(options.fitDay));
  if (options.refit && !state.day) maybeFit();
  if (state.selected) {
    if (dossierFor !== state.selected) renderDossier(byId.get(state.selected));
    else updateSaveButton();
  } else if (dossierFor) {
    dossierFor = null;
    ui.dossier.hidden = true;
    ui["list-view"].hidden = false;
  }
  updateHandle();
  paintZone();
  ui["saved-count"].textContent = String(state.saved.size);
  ui["saved-toggle"].setAttribute("aria-pressed", state.savedOnly ? "true" : "false");
}

function matches(poi, options = {}) {
  const checkCat = options.cat !== false;
  if (checkCat && !state.cats[poi.cat]) return false;
  if (state.savedOnly && !state.saved.has(poi.id)) return false;
  if (state.sunday && poi.openSunday === false) return false;
  const query = state.q.trim().toLowerCase();
  if (!query) return true;
  const hay = [
    poi.name, poi.heb, poi.address, poi.district, poi.why, poi.do, poi.tip, poi.vibe, poi.hours,
    poi.toMariahilfer, poi.metroNote, cats[poi.cat].heb, cats[poi.cat].chip, cats[poi.cat].short,
    ...(poi.tags || []), ...(poi.lines || []), ...(poi.pros || []), ...(poi.cons || []),
  ].join("\n").toLowerCase();
  return hay.includes(query);
}

function listed() {
  if (state.day) {
    const day = days.find((item) => item.id === state.day);
    return day.ids.map((id) => byId.get(id)).filter((poi) => poi && matches(poi));
  }
  const order = Object.keys(cats);
  return pois.filter((poi) => matches(poi)).slice().sort((a, b) => {
    const byCat = order.indexOf(a.cat) - order.indexOf(b.cat);
    if (byCat) return byCat;
    if (a.cat === "hotel") return a.priceBadge - b.priceBadge;
    return a.heb.localeCompare(b.heb, "he");
  });
}

function updateChips() {
  for (const id of Object.keys(cats)) {
    const button = ui.chips.querySelector(`[data-cat="${id}"]`);
    button.setAttribute("aria-pressed", state.cats[id] ? "true" : "false");
    button.querySelector(".count").textContent = String(pois.filter((poi) => poi.cat === id && matches(poi, { cat: false })).length);
  }
  ui.chips.querySelector('[data-act="sunday"]').setAttribute("aria-pressed", state.sunday ? "true" : "false");
  const allOn = Object.values(state.cats).every(Boolean);
  ui.chips.querySelector('[data-act="all"]').setAttribute("aria-pressed", allOn ? "true" : "false");
  ui.chips.querySelector('[data-act="food"]').setAttribute("aria-pressed", exactCats(presets.food) ? "true" : "false");
  ui.chips.querySelector('[data-act="shopping"]').setAttribute("aria-pressed", exactCats(presets.shop) ? "true" : "false");
}

function exactCats(ids) {
  return Object.keys(state.cats).every((id) => state.cats[id] === ids.includes(id));
}

function updateList() {
  const items = listed();
  const day = days.find((item) => item.id === state.day);
  ui["list-meta"].textContent = day
    ? `${day.title}. ${items.length} עצירות על הקו. השאר על המפה, מעומעמים.`
    : `${items.length} נקודות`;
  if (!items.length) {
    ui.list.innerHTML = `<p class="empty">אין נקודות לסינון הזה.</p>`;
    return;
  }
  ui.list.innerHTML = items.map((poi, index) => {
    const cat = cats[poi.cat];
    const order = day ? `${index + 1}. ` : "";
    const price = poi.priceBadge ? ` · <bdi class="ltr">$${poi.priceBadge}</bdi>` : "";
    const star = poi.pick ? "★ " : "";
    return `<button type="button" class="poi-row ${state.selected === poi.id ? "is-on" : ""}" data-id="${poi.id}">
      <i style="--c:${cat.color}"><svg viewBox="0 0 24 24">${ICONS[poi.cat]}</svg></i>
      <span>
        <strong>${star}${order}${esc(poi.heb)}${price}</strong>
        <em>${esc(cat.short)}${poi.far ? " · מחוץ לעיר" : ""} · ${esc(poi.district)}</em>
      </span>
      ${state.saved.has(poi.id) ? `<b class="star">★</b>` : ""}
    </button>`;
  }).join("");
  if (!ui.list.dataset.bound) {
    ui.list.dataset.bound = "1";
    ui.list.addEventListener("click", (event) => {
      const button = event.target.closest("[data-id]");
      if (button) select(button.dataset.id);
    });
  }
}

function updateMarkers() {
  const routeIds = state.day ? days.find((item) => item.id === state.day).ids : [];
  for (const poi of pois) {
    const marker = markers.get(poi.id);
    const visible = matches(poi);
    const onMap = map.hasLayer(marker);
    if (visible && !onMap) marker.addTo(map);
    if (!visible && onMap) map.removeLayer(marker);
    marker.setIcon(iconFor(poi, routeIds));
    marker.setZIndexOffset(state.selected === poi.id ? 1400 : poi.cat === "hotel" ? 900 : 220);
  }
}

function iconFor(poi, routeIds = state.day ? days.find((item) => item.id === state.day).ids : []) {
  const cat = cats[poi.cat];
  const onRoute = routeIds.includes(poi.id);
  const dim = Boolean(state.day) && !onRoute;
  const order = onRoute ? routeIds.indexOf(poi.id) + 1 : 0;
  const flags = `${dim ? " is-dim" : ""}${onRoute ? " is-route" : ""}${state.saved.has(poi.id) ? " is-saved" : ""}${state.selected === poi.id ? " is-on" : ""}`;
  if (poi.cat === "hotel") {
    const width = poi.pick ? 102 : 86;
    return L.divIcon({
      className: "pin-wrap",
      html: `<div class="hotel-pill${poi.pick ? " is-pick" : ""}${flags}" style="--c:${cat.color}">
        ${order ? `<b class="pin-no">${order}</b>` : ""}
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.hotel}</svg>
        <b class="pill-price">${poi.pick ? "★ " : ""}$${poi.priceBadge}</b>
      </div>`,
      iconSize: [width, 34],
      iconAnchor: [Math.round(width / 2), 17],
    });
  }
  const showLabel = labelsOn || onRoute || state.selected === poi.id;
  const dots = (poi.lines || []).map((id) => `<i style="background:${lines[id].color}"></i>`).join("");
  return L.divIcon({
    className: "pin-wrap",
    html: `<div class="gta-pin${flags}" style="--c:${cat.color}">
      ${order ? `<b class="pin-no">${order}</b>` : ""}
      <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[poi.cat]}</svg>
      ${dots ? `<span class="pin-lines">${dots}</span>` : ""}
    </div>${showLabel ? `<span class="pin-label">${esc(poi.heb)}</span>` : ""}`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function hotelTip(poi) {
  const usd = `$${poi.priceMin}–${poi.priceMax}`;
  const ils = `₪${shekels(poi.priceMin)}–${shekels(poi.priceMax)}`;
  return `<strong>${esc(poi.heb)}</strong><br><span class="ltr">${esc(poi.name)}</span><br><span class="ltr">${esc(usd)}</span> · <span class="ltr">${esc(ils)}</span>`;
}

function drawRoute(fit) {
  if (routeLine) map.removeLayer(routeLine);
  if (routeShade) map.removeLayer(routeShade);
  routeLine = null;
  routeShade = null;
  const day = days.find((item) => item.id === state.day);
  ui["route-banner"].hidden = !day;
  if (!day) return;
  const latlngs = day.ids.map((id) => byId.get(id)).filter(Boolean).map((poi) => [poi.lat, poi.lng]);
  routeShade = L.polyline(latlngs, { color: "#07080c", weight: 9, opacity: 0.72, interactive: false }).addTo(map);
  routeLine = L.polyline(latlngs, {
    color: "#e8c45c",
    weight: day.mode === "walk" ? 4 : 3,
    opacity: 0.95,
    dashArray: day.mode === "walk" ? "12 8" : "1 11",
    interactive: false,
  }).addTo(map);
  ui["route-banner"].innerHTML = `<strong>${esc(day.title)}</strong><span>${esc(day.blurb)}</span><button type="button" id="route-clear">סגור מסלול</button>`;
  ui["route-banner"].querySelector("#route-clear").addEventListener("click", () => {
    state.day = null;
    sync();
  });
  if (fit) map.fitBounds(routeLine.getBounds(), pads());
}

function frameList(list) {
  const near = list.filter((poi) => !poi.far);
  return near.length ? near : list;
}

function maybeFit() {
  const visible = pois.filter((poi) => matches(poi));
  if (!visible.length || visible.length > 16) return;
  map.fitBounds(L.latLngBounds(frameList(visible).map((poi) => [poi.lat, poi.lng])), { ...pads(), maxZoom: 15 });
}

function select(id) {
  const poi = byId.get(id);
  if (!poi) return;
  state.selected = id;
  sync();
  ui.dock.classList.add("is-open");
  const zoom = Math.max(map.getZoom(), 16);
  map.flyTo([poi.lat, poi.lng], zoom, { duration: 0.65 });
}

function clearSelection() {
  state.selected = null;
  sync();
}

function backToMap() {
  if (state.selected) clearSelection();
  if (window.innerWidth < 900) ui.dock.classList.remove("is-open");
}

function renderDossier(poi) {
  dossierFor = poi.id;
  ui["list-view"].hidden = true;
  ui.dossier.hidden = false;
  const cat = cats[poi.cat];
  const day = days.find((item) => item.id === state.day);
  const routeIndex = day ? day.ids.indexOf(poi.id) : -1;
  const station = poi.metro ? byId.get(poi.metro) : null;
  const near = poi.cat === "metro" ? nearby(poi) : [];
  const steps = [
    routeIndex > 0 ? `<button type="button" data-step="-1">הקודם</button>` : "",
    day && routeIndex >= 0 && routeIndex < day.ids.length - 1 ? `<button type="button" data-step="1">הבא</button>` : "",
  ].filter(Boolean).join("");
  ui.dossier.innerHTML = `
    <div class="dossier-back">
      <button type="button" class="back-map" data-back>→ חזרה למפה</button>
      ${steps ? `<div class="dossier-nav">${steps}</div>` : ""}
    </div>
    ${photosHtml(poi)}
    <div class="dossier-body">
      <p class="badge" style="--c:${cat.color}">${esc(cat.heb)}${poi.pick ? " · ★ המומלץ" : ""}</p>
      <h2>${esc(poi.heb)}</h2>
      <p class="latin">${latin(poi.name)}</p>
      <p class="addr">${latin(poi.address)}</p>
      <p class="meta">${esc(poi.district)}${poi.walk ? ` · ${esc(poi.walk)}` : ""}</p>
      ${lineBadges(poi)}
      ${station ? `<button type="button" class="jump" data-jump="${station.id}">מטרו: ${esc(station.heb)} ${latin(station.name)}</button>` : ""}
      ${poi.metroNote ? `<p>${esc(poi.metroNote)}</p>` : ""}
      ${sundayBadge(poi)}
      ${priceHtml(poi)}
      <h3>למה ללכת</h3>
      <p>${esc(poi.why)}</p>
      <h3>מה עושים שם</h3>
      <p>${esc(poi.do)}</p>
      ${poi.hours ? `<h3>שעות</h3><p>${esc(poi.hours)}</p>` : ""}
      ${poi.pros ? `<h3>בעד</h3><ul>${poi.pros.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>` : ""}
      ${poi.cons ? `<h3>נגד</h3><ul>${poi.cons.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>` : ""}
      ${near.length ? `<h3>מסביב לתחנה</h3><div class="near">${near.map(({ poi: item, minutes }) => `<button type="button" data-jump="${item.id}">${esc(item.heb)} · ${minutes} דק׳</button>`).join("")}</div>` : ""}
      <p class="tip"><strong>טיפ. </strong>${esc(poi.tip)}</p>
      <div class="row-actions">
        <button type="button" data-save>${state.saved.has(poi.id) ? "שמור במסלול" : "שמור למסלול שלי"}</button>
        <a class="text-btn" href="${mapsUrl(poi.query)}" target="_blank" rel="noopener noreferrer">פתח ב-Google Maps</a>
        ${poi.site ? `<a class="text-btn" href="${esc(poi.site)}" target="_blank" rel="noopener noreferrer">אתר</a>` : ""}
      </div>
      <button type="button" class="embed-toggle" data-embed>הצג מפת גוגל כאן</button>
      <div class="embed-box" hidden>
        <iframe title="גוגל מפות" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
      </div>
    </div>`;
  ui.dossier.querySelector("[data-back]").addEventListener("click", backToMap);
  ui.dossier.querySelector("[data-save]").addEventListener("click", () => toggleSave(poi.id));
  ui.dossier.querySelector("[data-embed]").addEventListener("click", (event) => toggleEmbed(event.currentTarget, poi));
  ui.dossier.querySelectorAll("[data-jump]").forEach((button) => {
    button.addEventListener("click", () => select(button.dataset.jump));
  });
  ui.dossier.querySelectorAll("[data-step]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = day.ids[routeIndex + Number(button.dataset.step)];
      if (next) select(next);
    });
  });
  ui.dossier.scrollTop = 0;
  ui.dossier.querySelector("[data-back]").focus({ preventScroll: true });
}

function photosHtml(poi) {
  if (!poi.photos.length) {
    const cat = cats[poi.cat];
    return `<div class="fallback" style="--c:${cat.color}"><span>${esc(cats[poi.cat].short)}</span><strong>${esc(poi.heb)}</strong></div>`;
  }
  return `<div class="shots">${poi.photos.map((item) => `
    <figure>
      <img src="${base}images/${item.file}" alt="${esc(item.alt)}" width="1280" height="853">
      ${item.note ? `<figcaption>${esc(item.note)}</figcaption>` : ""}
    </figure>`).join("")}</div>`;
}

function lineBadges(poi) {
  if (!poi.lines) return "";
  return `<p class="lines">${poi.lines.map((id) => `<span style="--c:${lines[id].color}">${latin(id)} ${esc(lines[id].heb)}</span>`).join("")}</p>`;
}

function sundayBadge(poi) {
  if (poi.openSunday === true) return `<p class="sun-note">פתוח ביום ראשון.</p>${poi.sundayNote ? `<p>${esc(poi.sundayNote)}</p>` : ""}`;
  if (poi.openSunday === false) return `<p class="sun-note is-closed">סגור ביום ראשון. גם ב-1 בינואר וב-6 בינואר 2027.</p>`;
  return `<p class="sun-note">${esc(poi.sundayNote || "בראשון רק חלק מהמקום פתוח.")}</p>`;
}

function priceHtml(poi) {
  if (poi.priceMin) {
    const usd = latin(`$${poi.priceMin}–${poi.priceMax}`);
    const ils = latin(`₪${shekels(poi.priceMin)}–${shekels(poi.priceMax)}`);
    return `<p class="price">בערך ${usd} ${esc(poi.priceUnit)} (${ils}). הערכה לינואר 2027, לא הצעת מחיר.</p>`;
  }
  if (poi.cat === "metro") {
    return `<p class="price">כרטיס לפי התעריף באתר של וינר ליניאן. לא שמים כאן מספר, הוא משתנה.</p>`;
  }
  return poi.vibe ? `<p class="price">${esc(poi.vibe)}</p>` : "";
}

function toggleEmbed(button, poi) {
  const box = button.nextElementSibling;
  const frame = box.querySelector("iframe");
  const open = box.hidden;
  box.hidden = !open;
  button.textContent = open ? "הסתר מפת גוגל" : "הצג מפת גוגל כאן";
  if (open && !frame.src) frame.src = embedUrl(poi.query);
}

function updateSaveButton() {
  const button = ui.dossier.querySelector("[data-save]");
  if (button && state.selected) button.textContent = state.saved.has(state.selected) ? "שמור במסלול" : "שמור למסלול שלי";
}

function toggleSave(id) {
  if (state.saved.has(id)) state.saved.delete(id);
  else state.saved.add(id);
  localStorage.setItem(SAVED_KEY, JSON.stringify([...state.saved]));
  if (state.savedOnly) sync();
  else {
    updateMarkers();
    updateList();
    updateSaveButton();
    ui["saved-count"].textContent = String(state.saved.size);
  }
}

function nearby(poi) {
  return pois
    .filter((item) => item.id !== poi.id && item.cat !== "metro")
    .map((item) => ({ poi: item, km: kilometers(poi, item) }))
    .filter((item) => item.km <= 1.15)
    .sort((a, b) => a.km - b.km)
    .slice(0, 6)
    .map((item) => ({ ...item, minutes: Math.max(1, Math.round(item.km / 0.075)) }));
}

function kilometers(a, b) {
  const r = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

function openOverlay(which) {
  ui.overlay.hidden = false;
  ui.overlay.dataset.which = which;
  if (which === "deals") ui["overlay-body"].innerHTML = dealsHtml();
  else if (which === "routes") ui["overlay-body"].innerHTML = routesHtml();
  else ui["overlay-body"].innerHTML = creditsHtml();
  bindOverlay(which);
  ui["overlay-close"].focus();
}

function bindOverlay(which) {
  if (which === "deals") {
    const form = ui["overlay-body"].querySelector("#budget");
    const paint = () => {
      ui["overlay-body"].querySelector("#b-out").innerHTML = budgetHtml(readBudget(form));
    };
    form.addEventListener("input", paint);
    paint();
    ui["overlay-body"].querySelectorAll("[data-jump]").forEach((button) => {
      button.addEventListener("click", () => {
        closeOverlay();
        select(button.dataset.jump);
      });
    });
  }
  if (which === "routes") {
    ui["overlay-body"].querySelectorAll("[data-day]").forEach((button) => {
      button.addEventListener("click", () => {
        state.day = state.day === button.dataset.day ? null : button.dataset.day;
        for (const id of Object.keys(state.cats)) state.cats[id] = true;
        closeOverlay();
        sync({ fitDay: true });
      });
    });
  }
}

function closeOverlay() {
  ui.overlay.hidden = true;
}

function dealsHtml() {
  const hotels = pois.filter((poi) => poi.cat === "hotel").sort((a, b) => a.priceBadge - b.priceBadge);
  return `
    <h2>דילים, טיסות ומלונות</h2>
    <p class="lead">הערכות לינואר 2027. דולר אחד מול 3.7 שקלים, מעוגל לעשרות. לא הצעת מחיר.</p>
    <h3>טיסות תל אביב–וינה</h3>
    <p>אל על, בלו בירד ואוסטריאן. בערך ${latin("$230–380")} הלוך-חזור (₪850–1,400). מי שזול תלוי בתאריך, לא בשם החברה.</p>
    <div class="flight">
      <p><strong>Blue Bird, דוגמה.</strong> הלוך: המראה ${latin("10:30")} מתל אביב, נחיתה ${latin("13:15")} בוינה.</p>
      <p>חזור, אחר הצהריים: המראה ${latin("16:05")} מוינה, נחיתה ${latin("20:50")} בתל אביב.</p>
      <p>הפרש השעות בינואר הוא שעה. טיסה של בערך שלוש שעות וארבעים וחמש דקות. תבדקו שהחזור לא נוחת באמצע הלילה אם אתם עובדים למחרת.</p>
    </div>
    <p class="links">
      <a href="https://www.elal.com/" target="_blank" rel="noopener noreferrer">El Al</a>
      <a href="https://www.bluebirdair.com/" target="_blank" rel="noopener noreferrer">Blue Bird</a>
      <a href="https://www.austrian.com/" target="_blank" rel="noopener noreferrer">Austrian</a>
    </p>
    <h3>חבילה או לבד</h3>
    <table class="grid">
      <thead><tr><th></th><th>לבד</th><th>איילה / אופיר</th></tr></thead>
      <tbody>
        <tr><td>מלון</td><td>נועלים את אדמירל</td><td>מלון מהמאגר שלהם</td></tr>
        <tr><td>שעות</td><td>בוחרים 10:30 או מה שנוח</td><td>לפעמים טיסת לילה</td></tr>
        <tr><td>עברית</td><td>אתרי החברות</td><td>נציג, נוח יותר</td></tr>
        <tr><td>מחיר</td><td>לרוב נמוך יותר בינואר</td><td>משתלם רק אם המלון שלהם זול באמת</td></tr>
      </tbody>
    </table>
    <p>להזמין טיסות ומלון בנפרד. חבילה חלקית נוחה כשרוצים מישהו על הקו, לא כשרוצים מלון מסוים.</p>
    <p class="links">
      <a href="https://www.ayala.co.il/" target="_blank" rel="noopener noreferrer">איילה</a>
      <a href="https://www.ophirtours.co.il/" target="_blank" rel="noopener noreferrer">אופיר</a>
    </p>
    <h3>${hotels.length} מלונות, לפי מחיר ללילה</h3>
    <p>★ אדמירל הוא הבסיס המומלץ. הוא לא הזול ולא היקר. הלחיצה על השם פותחת את המלון על המפה.</p>
    <table class="grid hotels">
      <thead><tr><th>מלון</th><th>לילה</th><th>עד מריהילפר</th><th>בקצרה</th></tr></thead>
      <tbody>
        ${hotels.map((poi) => `<tr>
          <td><button type="button" data-jump="${poi.id}">${poi.pick ? "★ " : ""}${esc(poi.heb)}</button><span class="sub">${esc(poi.district)}</span></td>
          <td>${latin(`$${poi.priceMin}–${poi.priceMax}`)}<br>${latin(`₪${shekels(poi.priceMin)}–${shekels(poi.priceMax)}`)}</td>
          <td>${esc(poi.toMariahilfer || poi.walk || "")}</td>
          <td>${esc(poi.pros[0])}. ${esc(poi.cons[0])}.</td>
        </tr>`).join("")}
      </tbody>
    </table>
    <h3>פרנדורף, אם נשאר חצי יום</h3>
    <p>אאוטלט מותגים מחוץ לעיר. רכבת אזורית מהאופטבאנהוף או שאטל, לא מטרו. החנויות סגורות בראשון, וב-1 בינואר וב-6 בינואר. <button type="button" data-jump="parndorf">הנקודה על המפה</button></p>
    <h3>תקציב</h3>
    <form id="budget" class="budget">
      <label>אנשים <input name="people" type="number" min="1" max="8" value="2"></label>
      <label>לילות <input name="nights" type="number" min="1" max="14" value="4"></label>
      <label>ימי אוכל <input name="days" type="number" min="1" max="14" value="4"></label>
      <label>טיסה לאדם, $ <input name="flight" type="number" min="0" value="310"></label>
      <label>מלון לחדר ללילה, $ <input name="hotel" type="number" min="0" value="115"></label>
      <label>אוכל לאדם ליום, $ <input name="food" type="number" min="0" value="45"></label>
      <label>נסיעות לאדם, $ <input name="transit" type="number" min="0" value="35"></label>
      <label>קניות לאדם, $ <input name="shop" type="number" min="0" value="150"></label>
    </form>
    <div id="b-out"></div>
    <p class="fine">מלון מחושב לחדר, ומתחלק בין האנשים. כרטיסי וינר ליניאן והרכבת לשדה משתנים. <a href="https://www.wienerlinien.at/" target="_blank" rel="noopener noreferrer">wienerlinien.at</a>, <a href="https://www.cityairporttrain.com/" target="_blank" rel="noopener noreferrer">CAT</a>.</p>`;
}

function readBudget(form) {
  const data = new FormData(form);
  const num = (key) => Math.max(0, Number(data.get(key)) || 0);
  return {
    people: Math.max(1, num("people")),
    nights: num("nights"),
    days: num("days"),
    flight: num("flight"),
    hotel: num("hotel"),
    food: num("food"),
    transit: num("transit"),
    shop: num("shop"),
  };
}

function budgetHtml(input) {
  const room = input.hotel * input.nights;
  const person = input.flight + room / input.people + input.food * input.days + input.transit + input.shop;
  const group = person * input.people;
  const row = (label, usd) => `<tr><td>${label}</td><td>${latin("$" + Math.round(usd))}</td><td>₪${Math.round(usd * RATE)}</td></tr>`;
  return `<table class="grid">
    <thead><tr><th></th><th>דולר</th><th>שקל</th></tr></thead>
    <tbody>
      ${row("לאדם", person)}
      ${row("כולם יחד", group)}
      ${row("מזה המלון, כל החדר", room)}
    </tbody>
  </table>`;
}

function routesHtml() {
  return `
    <h2>מסלולים לארבעה ימים</h2>
    <p class="lead">בוחרים יום, והמפה מדגישה את העצירות ומושכת קו. יום 1 הליכה. השאר כוללים מטרו, והקו מקווקו.</p>
    <div class="day-list">
      ${days.map((day) => `<article>
        <h3>${esc(day.title)}</h3>
        <p>${esc(day.blurb)}</p>
        <ol>${day.ids.map((id) => `<li>${esc(byId.get(id).heb)}</li>`).join("")}</ol>
        <button type="button" data-day="${day.id}">${state.day === day.id ? "המסלול על המפה" : "הצג על המפה"}</button>
      </article>`).join("")}
    </div>`;
}

function creditsHtml() {
  return `
    <h2>קרדיט לתמונות</h2>
    <p class="lead">15 תמונות שמורות באתר. תמונות המלון מהגלריה הציבורית שלו. השאר מוויקימדיה.</p>
    <ul class="credits">${credits.map((item) => `<li>
      <img src="${base}images/${item.file}" alt="" width="320" height="200">
      <a href="${esc(item.href)}" target="_blank" rel="noopener noreferrer">${esc(item.text)}</a>
    </li>`).join("")}</ul>`;
}

function paintTileButton() {
  const night = state.tiles === "night";
  document.getElementById("map").classList.toggle("is-night", night);
  ui["tile-toggle"].textContent = night ? "מפת לילה" : "מפת רחובות";
  ui["tile-toggle"].setAttribute("aria-pressed", night ? "true" : "false");
}

function paintZone() {
  const poi = state.selected ? byId.get(state.selected) : null;
  ui.zone.textContent = poi ? poi.district : "וינה · ינואר 2027";
}

function updateHandle() {
  const poi = state.selected ? byId.get(state.selected) : null;
  ui["dock-handle"].textContent = poi ? poi.heb : `רשימה · ${listed().length}`;
}

function pads() {
  const hud = document.querySelector(".top")?.offsetHeight || 120;
  const wide = window.innerWidth >= 900;
  return {
    paddingTopLeft: L.point(16, hud + 12),
    paddingBottomRight: L.point(wide ? 430 : 16, wide ? 28 : 88),
  };
}

function syncHud() {
  const height = document.querySelector(".top").offsetHeight;
  document.documentElement.style.setProperty("--hud", `${height}px`);
  map.invalidateSize();
}

function loadSaved() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => byId.has(id)) : []);
  } catch {
    return new Set();
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function latin(value) {
  return `<bdi class="ltr">${esc(value)}</bdi>`;
}

function embedUrl(query) {
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&hl=iw&z=16&output=embed`;
}

function mapsUrl(query) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
