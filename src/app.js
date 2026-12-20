import L from "leaflet";
import { groups, RATE, cats, credits, lines, pois, presets, shekels } from "./data.js";
import {
  STAYS,
  WEEKDAYS,
  blankDay,
  classicTemplate,
  closedOnSunday,
  dayDirectionsUrl,
  dayTimeline,
  defaultMinutes,
  defaultPlan,
  formatClock,
  formatDistance,
  sanitizePlan,
  shopTemplate,
  weekdayById,
  whatsappText,
} from "./plan.js";

const base = import.meta.env.BASE_URL;
const byId = new Map(pois.map((poi) => [poi.id, poi]));
const stations = pois.filter((poi) => poi.cat === "metro");
const SAVED_KEY = "vienna-trip-saved";
const TILE_KEY = "vienna-trip-tiles";
const PLAN_KEY = "vienna-trip-plan";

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
  plan: loadPlan(),
  routeDay: null,
  selected: null,
  tiles: localStorage.getItem(TILE_KEY) === "streets" ? "streets" : "night",
};

let map;
let markers;
let routeLine;
let routeShade;
let legMarkers = [];
let dossierFor = null;
let labelsOn = false;
let toastTimer = 0;

const ui = {};

export function init() {
  cacheUi();
  buildMap();
  renderFilter();
  bindShell();
  sync();
  map.fitBounds(L.latLngBounds(frameList(pois).map((poi) => [poi.lat, poi.lng])), pads());
  syncHud();
  window.addEventListener("resize", syncHud);
}

function cacheUi() {
  for (const id of ["q", "dock", "dock-handle", "list-view", "list-meta", "list", "dossier", "overlay", "overlay-body", "overlay-close", "route-banner", "zone", "tile-toggle", "saved-toggle", "saved-count", "filter-toggle", "filter-panel", "filter-quick", "filter-scroll", "filter-done", "filter-badges", "plan-toggle", "toast"]) {
    ui[id] = document.getElementById(id);
  }
}

function buildMap() {
  map = L.map(document.getElementById("map"), {
    zoomControl: true,
    scrollWheelZoom: true,
    minZoom: 10,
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
  ui["filter-toggle"].addEventListener("click", () => {
    toggleFilter();
  });
  ui["filter-done"].addEventListener("click", () => toggleFilter(false));
  ui["plan-toggle"].addEventListener("click", openPlanner);
  document.addEventListener("click", (event) => {
    if (ui["filter-panel"].hidden) return;
    if (event.target.closest(".filter-wrap")) return;
    toggleFilter(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!ui["filter-panel"].hidden) {
      toggleFilter(false);
      return;
    }
    if (!ui.overlay.hidden) {
      closeOverlay();
      return;
    }
    if (state.selected || ui.dock.classList.contains("is-open")) backToMap();
  });
  paintTileButton();
}

function renderFilter() {
  const quick = [
    ["all", "הצג הכל"],
    ["none", "נקה הכל"],
    ["food", "אוכל ושתייה"],
    ["shop", "שופינג"],
    ["hotelmetro", "מלונות + מטרו"],
  ];
  ui["filter-quick"].innerHTML = quick.map(([id, label]) => (
    `<button type="button" data-filter="${id}">${label}</button>`
  )).join("");
  ui["filter-scroll"].innerHTML = groups.map((group) => `
    <section class="filter-group">
      <h3>${esc(group.heb)}</h3>
      ${group.cats.map((id) => {
        const cat = cats[id];
        const count = pois.filter((poi) => poi.cat === id).length;
        return `<div class="filter-row">
          <label>
            <input type="checkbox" data-cat="${id}" checked>
            <span class="tick" aria-hidden="true"></span>
            <svg viewBox="0 0 24 24" aria-hidden="true" style="color:${cat.color}">${ICONS[id]}</svg>
            <span class="filter-name">${esc(cat.heb)}</span>
            <b>${count}</b>
          </label>
          <button type="button" class="solo" data-solo="${id}">רק זה</button>
        </div>`;
      }).join("")}
    </section>`).join("") + `
    <label class="filter-row sunday-row">
      <input type="checkbox" data-sunday>
      <span class="tick" aria-hidden="true"></span>
      <span class="filter-name">רק מקומות שפתוחים בראשון</span>
    </label>`;
  ui["filter-quick"].addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    const act = button.dataset.filter;
    if (act === "all") {
      for (const id of Object.keys(state.cats)) state.cats[id] = true;
      state.sunday = false;
    } else if (act === "none") {
      for (const id of Object.keys(state.cats)) state.cats[id] = false;
    } else if (act === "food") setOnly(presets.food);
    else if (act === "shop") setOnly(presets.shop);
    else if (act === "hotelmetro") setOnly(presets.hotelMetro);
    sync({ refit: true });
  });
  ui["filter-scroll"].addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.dataset.cat) state.cats[input.dataset.cat] = input.checked;
    else if (input.hasAttribute("data-sunday")) state.sunday = input.checked;
    sync({ refit: true });
  });
  ui["filter-scroll"].addEventListener("click", (event) => {
    const button = event.target.closest("[data-solo]");
    if (!button) return;
    setOnly([button.dataset.solo]);
    sync({ refit: true });
  });
}

function toggleFilter(force) {
  const open = force == null ? ui["filter-panel"].hidden : Boolean(force);
  ui["filter-panel"].hidden = !open;
  ui["filter-toggle"].setAttribute("aria-expanded", open ? "true" : "false");
}

function setOnly(ids) {
  for (const id of Object.keys(state.cats)) state.cats[id] = ids.includes(id);
  state.sunday = false;
}

function sync(options = {}) {
  updateFilter();
  updatePlanButton();
  updateList();
  updateMarkers();
  drawRoute(Boolean(options.fitDay));
  if (options.refit && state.routeDay == null) maybeFit();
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
  const route = routeStops();
  if (route) return route;
  const order = Object.keys(cats);
  return pois.filter((poi) => matches(poi)).slice().sort((a, b) => {
    const byCat = order.indexOf(a.cat) - order.indexOf(b.cat);
    if (byCat) return byCat;
    if (a.cat === "hotel") return a.priceBadge - b.priceBadge;
    return a.heb.localeCompare(b.heb, "he");
  });
}

function routeStops() {
  if (state.routeDay == null) return null;
  const day = state.plan.days[state.routeDay];
  if (!day) return null;
  return day.stops.map((stop) => byId.get(stop.poiId)).filter(Boolean);
}

function updateFilter() {
  const visible = pois.filter((poi) => matches(poi)).length;
  ui["filter-toggle"].textContent = `סינון מפה (${visible}/${pois.length}) ▾`;
  ui["filter-toggle"].setAttribute("aria-expanded", ui["filter-panel"].hidden ? "false" : "true");
  for (const input of ui["filter-scroll"].querySelectorAll("[data-cat]")) {
    input.checked = Boolean(state.cats[input.dataset.cat]);
  }
  const sunday = ui["filter-scroll"].querySelector("[data-sunday]");
  if (sunday) sunday.checked = state.sunday;
  const allOn = Object.values(state.cats).every(Boolean) && !state.sunday;
  const noneOn = Object.values(state.cats).every((on) => !on);
  const badges = [];
  if (noneOn) badges.push(`<span class="fbadge">המפה ריקה</span>`);
  else if (!allOn || state.sunday) {
    for (const [id, on] of Object.entries(state.cats)) {
      if (!on) continue;
      badges.push(`<span class="fbadge" style="--c:${cats[id].color}">${esc(cats[id].chip || cats[id].heb)}</span>`);
    }
    if (state.sunday) badges.push(`<span class="fbadge">פתוח בראשון</span>`);
  }
  ui["filter-badges"].innerHTML = badges.join("");
  for (const button of ui["filter-quick"].querySelectorAll("[data-filter]")) {
    const act = button.dataset.filter;
    const pressed = act === "all" ? allOn
      : act === "none" ? noneOn
        : act === "food" ? exactCats(presets.food)
          : act === "shop" ? exactCats(presets.shop)
            : act === "hotelmetro" ? exactCats(presets.hotelMetro)
              : false;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
  }
}

function exactCats(ids) {
  return Object.keys(state.cats).every((id) => state.cats[id] === ids.includes(id));
}

function updateList() {
  const items = listed();
  const day = state.routeDay == null ? null : state.plan.days[state.routeDay];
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
  const routeIds = routeStops()?.map((poi) => poi.id) || [];
  const onRoute = new Set(routeIds);
  for (const poi of pois) {
    const marker = markers.get(poi.id);
    const visible = matches(poi) || onRoute.has(poi.id);
    const shown = map.hasLayer(marker);
    if (visible && !shown) marker.addTo(map);
    if (!visible && shown) map.removeLayer(marker);
    marker.setIcon(iconFor(poi, routeIds));
    marker.setZIndexOffset(state.selected === poi.id ? 1400 : poi.cat === "hotel" ? 900 : onRoute.has(poi.id) ? 600 : 220);
  }
}

function iconFor(poi, routeIds = []) {
  const cat = cats[poi.cat];
  const onRoute = routeIds.includes(poi.id);
  const dim = state.routeDay != null && !onRoute;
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
  clearRoute();
  const day = state.routeDay == null ? null : state.plan.days[state.routeDay];
  ui["route-banner"].hidden = !day;
  if (!day) return;
  const timeline = dayTimeline(day, byId, stations);
  const latlngs = timeline.rows.map((row) => [row.poi.lat, row.poi.lng]);
  if (latlngs.length >= 2) {
    routeShade = L.polyline(latlngs, {
      className: "day-route-shade",
      color: "#07080c",
      weight: 9,
      opacity: 0.72,
      interactive: false,
    }).addTo(map);
    routeLine = L.polyline(latlngs, {
      className: "day-route",
      color: "#e8c45c",
      weight: 4,
      opacity: 0.95,
      dashArray: "12 8",
      interactive: false,
    }).addTo(map);
    for (let index = 1; index < timeline.rows.length; index += 1) {
      const row = timeline.rows[index];
      const prev = timeline.rows[index - 1];
      const marker = L.marker([(prev.poi.lat + row.poi.lat) / 2, (prev.poi.lng + row.poi.lng) / 2], {
        interactive: false,
        keyboard: false,
        zIndexOffset: 700,
        icon: L.divIcon({
          className: "leg-label-wrap",
          html: `<span class="leg-label">🚶 ${row.leg.walkMin} דק׳</span>`,
          iconSize: [84, 26],
          iconAnchor: [42, 13],
        }),
      }).addTo(map);
      legMarkers.push(marker);
    }
  }
  const dayNo = state.routeDay + 1;
  ui["route-banner"].innerHTML = `<strong>יום ${dayNo} · ${esc(day.title)}</strong><span>הליכה ${esc(formatDistance(timeline.walkKm))} · ${timeline.walkMin} דק׳ · סיום ${latin(formatClock(timeline.finish))}</span><button type="button" id="route-clear">סגור מסלול</button>`;
  ui["route-banner"].querySelector("#route-clear").addEventListener("click", () => {
    state.routeDay = null;
    sync();
  });
  if (!fit) return;
  if (routeLine) map.fitBounds(routeLine.getBounds(), pads());
  else if (latlngs.length === 1) map.flyTo(latlngs[0], 15, { duration: 0.5 });
}

function clearRoute() {
  if (routeLine) map.removeLayer(routeLine);
  if (routeShade) map.removeLayer(routeShade);
  routeLine = null;
  routeShade = null;
  for (const marker of legMarkers) map.removeLayer(marker);
  legMarkers = [];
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
  if (!ui.overlay.hidden && ui.overlay.dataset.which === "plan") closeOverlay();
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
  const route = routeStops() || [];
  const routeIndex = route.findIndex((item) => item.id === poi.id);
  const station = poi.metro ? byId.get(poi.metro) : null;
  const near = poi.cat === "metro" ? nearby(poi) : [];
  const steps = [
    routeIndex > 0 ? `<button type="button" data-step="-1">הקודם</button>` : "",
    routeIndex >= 0 && routeIndex < route.length - 1 ? `<button type="button" data-step="1">הבא</button>` : "",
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
      ${dayPicksHtml(poi)}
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
      const next = route[routeIndex + Number(button.dataset.step)];
      if (next) select(next.id);
    });
  });
  bindDayPicks();
  bindGallery(poi);
  ui.dossier.scrollTop = 0;
  ui.dossier.querySelector("[data-back]").focus({ preventScroll: true });
}

function dayPicksHtml(poi) {
  const buttons = state.plan.days.map((day, index) => {
    const on = day.stops.some((stop) => stop.poiId === poi.id);
    return `<button type="button" data-add-day="${index}" aria-pressed="${on ? "true" : "false"}">${on ? `✓ ביום ${index + 1}` : `יום ${index + 1}`}</button>`;
  }).join("");
  return `<div class="day-picks" id="day-picks">
    <p>➕ הוסף ליום...</p>
    <div class="day-picks-row">${buttons}</div>
  </div>`;
}

function bindDayPicks() {
  ui.dossier.querySelectorAll("[data-add-day]").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.addDay);
      const day = state.plan.days[index];
      if (!day || !state.selected) return;
      const at = day.stops.findIndex((stop) => stop.poiId === state.selected);
      if (at >= 0) day.stops.splice(at, 1);
      else day.stops.push({ poiId: state.selected, minutes: defaultMinutes(byId.get(state.selected)), note: "" });
      commitPlan();
    });
  });
}

function paintDayPicks() {
  const box = ui.dossier.querySelector("#day-picks");
  if (!box || !state.selected) return;
  const poi = byId.get(state.selected);
  if (!poi) return;
  box.outerHTML = dayPicksHtml(poi);
  bindDayPicks();
}

function photosHtml(poi) {
  if (!poi.photos.length) {
    const cat = cats[poi.cat];
    return `<div class="fallback" style="--c:${cat.color}"><span>${esc(cats[poi.cat].short)}</span><strong>${esc(poi.heb)}</strong></div>`;
  }
  const n = poi.photos.length;
  return `<div class="gallery" data-gallery>
    <div class="gallery-track" tabindex="0" aria-label="תמונות של ${esc(poi.heb)}">${poi.photos.map((item, i) => `
      <figure class="gallery-slide">
        <button type="button" class="gallery-open" data-lb="${i}" aria-label="הגדלת תמונה ${i + 1} מתוך ${n}">
          <img src="${base}images/${item.file}" alt="${esc(item.alt)}" loading="${i === 0 ? "eager" : "lazy"}" decoding="async">
        </button>
        ${item.note ? `<figcaption>${esc(item.note)}</figcaption>` : ""}
      </figure>`).join("")}</div>
    ${n > 1 ? `<div class="gallery-bar">
      <button type="button" class="gallery-arrow" data-gal="1" aria-label="התמונה הקודמת">›</button>
      <span class="gallery-count" dir="ltr" aria-live="polite">1/${n}</span>
      <button type="button" class="gallery-arrow" data-gal="-1" aria-label="התמונה הבאה">‹</button>
      <div class="gallery-thumbs">${poi.photos.map((item, i) => `
        <button type="button" class="gallery-thumb${i === 0 ? " is-active" : ""}" data-thumb="${i}" aria-label="תמונה ${i + 1}">
          <img src="${base}images/${item.file}" alt="" loading="lazy" decoding="async">
        </button>`).join("")}</div>
    </div>` : ""}
  </div>`;
}

let galleryPoi = null;
let galleryIndex = 0;
let lbOpener = null;

function gallerySlides(gallery) {
  return [...gallery.querySelectorAll(".gallery-slide")];
}

function galleryCurrent(gallery) {
  const track = gallery.querySelector(".gallery-track");
  const mid = track.getBoundingClientRect().left + track.clientWidth / 2;
  let best = 0;
  let bestDist = Infinity;
  gallerySlides(gallery).forEach((slide, i) => {
    const r = slide.getBoundingClientRect();
    const d = Math.abs(r.left + r.width / 2 - mid);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  return best;
}

function galleryGo(gallery, index, smooth = true) {
  const slides = gallerySlides(gallery);
  if (!slides.length) return;
  const i = Math.max(0, Math.min(slides.length - 1, index));
  slides[i].scrollIntoView({ behavior: smooth ? "smooth" : "auto", inline: "center", block: "nearest" });
  galleryPaint(gallery, i);
}

function galleryPaint(gallery, i) {
  const n = gallerySlides(gallery).length;
  const count = gallery.querySelector(".gallery-count");
  if (count) count.textContent = (i + 1) + "/" + n;
  gallery.querySelectorAll("[data-thumb]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.thumb) === i));
  const active = gallery.querySelector(".gallery-thumb.is-active");
  if (active) active.scrollIntoView({ inline: "nearest", block: "nearest" });
}

function bindGallery(poi) {
  galleryPoi = poi;
  const gallery = ui.dossier.querySelector("[data-gallery]");
  if (!gallery) return;
  const track = gallery.querySelector(".gallery-track");
  let ticking = false;
  track.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; galleryPaint(gallery, galleryCurrent(gallery)); });
  }, { passive: true });
  gallery.addEventListener("click", (event) => {
    const arrow = event.target.closest("[data-gal]");
    if (arrow) { galleryGo(gallery, galleryCurrent(gallery) + Number(arrow.dataset.gal)); return; }
    const thumb = event.target.closest("[data-thumb]");
    if (thumb) { galleryGo(gallery, Number(thumb.dataset.thumb)); return; }
    const open = event.target.closest("[data-lb]");
    if (open) openLightbox(poi, Number(open.dataset.lb), open);
  });
}

function openLightbox(poi, index, opener) {
  lbOpener = opener || null;
  galleryIndex = index;
  lb.hidden = false;
  document.body.classList.add("lb-open");
  paintLightbox();
  uiLb.close.focus({ preventScroll: true });
}

function closeLightbox() {
  if (lb.hidden) return;
  lb.hidden = true;
  document.body.classList.remove("lb-open");
  const gallery = ui.dossier.querySelector("[data-gallery]");
  if (gallery) galleryGo(gallery, galleryIndex, false);
  if (lbOpener && document.contains(lbOpener)) lbOpener.focus({ preventScroll: true });
}

function paintLightbox() {
  if (!galleryPoi) return;
  const photos = galleryPoi.photos;
  const item = photos[galleryIndex];
  if (!item) return;
  uiLb.img.src = base + "images/" + item.file;
  uiLb.img.alt = item.alt || "";
  uiLb.caption.textContent = item.note || "";
  uiLb.count.textContent = (galleryIndex + 1) + "/" + photos.length;
  const many = photos.length > 1;
  uiLb.prev.hidden = !many;
  uiLb.next.hidden = !many;
  [-1, 1].forEach((d) => {
    const nx = photos[(galleryIndex + d + photos.length) % photos.length];
    if (nx) { const pre = new Image(); pre.src = base + "images/" + nx.file; }
  });
}

function stepLightbox(delta) {
  if (!galleryPoi || lb.hidden) return;
  const n = galleryPoi.photos.length;
  galleryIndex = (galleryIndex + delta + n) % n;
  paintLightbox();
}

const lb = document.getElementById("lightbox");
const uiLb = {
  img: document.getElementById("lb-img"),
  caption: document.getElementById("lb-caption"),
  count: document.getElementById("lb-count"),
  close: document.getElementById("lb-close"),
  prev: document.getElementById("lb-prev"),
  next: document.getElementById("lb-next"),
};
uiLb.close.addEventListener("click", closeLightbox);
uiLb.prev.addEventListener("click", () => stepLightbox(-1));
uiLb.next.addEventListener("click", () => stepLightbox(1));
lb.addEventListener("click", (event) => { if (event.target === lb || event.target.classList.contains("lb-stage")) closeLightbox(); });
let lbTouchX = null;
lb.addEventListener("touchstart", (event) => { lbTouchX = event.changedTouches[0].clientX; }, { passive: true });
lb.addEventListener("touchend", (event) => {
  if (lbTouchX === null) return;
  const dx = event.changedTouches[0].clientX - lbTouchX;
  lbTouchX = null;
  if (Math.abs(dx) < 40) return;
  stepLightbox(dx > 0 ? 1 : -1);
}, { passive: true });
document.addEventListener("keydown", (event) => {
  if (lb.hidden) return;
  if (event.key === "Escape") { event.stopImmediatePropagation(); closeLightbox(); }
  else if (event.key === "ArrowLeft") stepLightbox(1);
  else if (event.key === "ArrowRight") stepLightbox(-1);
}, true);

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
  toggleFilter(false);
  document.body.classList.remove("plan-open");
  ui.overlay.hidden = false;
  ui.overlay.dataset.which = which;
  if (which === "deals") ui["overlay-body"].innerHTML = dealsHtml();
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
}

function closeOverlay() {
  ui.overlay.hidden = true;
  delete ui.overlay.dataset.which;
  document.body.classList.remove("plan-open");
}

function dealsHtml() {
  const hotels = pois.filter((poi) => poi.cat === "hotel").sort((a, b) => a.priceBadge - b.priceBadge);
  return `
    <h2 id="overlay-title">דילים, טיסות ומלונות</h2>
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

function creditsHtml() {
  return `
    <h2 id="overlay-title">קרדיט לתמונות</h2>
    <p class="lead">התמונות שמורות באתר. תמונות מלון אדמירל מהגלריה הציבורית שלו. השאר מוויקימדיה קומונס, עם שם הצלם והרישיון.</p>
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

function loadPlan() {
  try {
    return sanitizePlan(JSON.parse(localStorage.getItem(PLAN_KEY) || "null"), new Set(byId.keys()));
  } catch {
    return defaultPlan();
  }
}

function savePlan() {
  localStorage.setItem(PLAN_KEY, JSON.stringify(state.plan));
}

function updatePlanButton() {
  const count = state.plan.days.reduce((sum, day) => sum + day.stops.length, 0);
  ui["plan-toggle"].textContent = `🗓️ תכנון לפי ימים (${count})`;
}

function commitPlan() {
  savePlan();
  if (!ui.overlay.hidden && ui.overlay.dataset.which === "plan") renderPlanner();
  paintDayPicks();
  sync();
}

function openPlanner() {
  toggleFilter(false);
  ui.overlay.hidden = false;
  ui.overlay.dataset.which = "plan";
  document.body.classList.add("plan-open");
  renderPlanner({ focus: true });
}

function renderPlanner(options = {}) {
  const sheet = ui.overlay.querySelector(".sheet");
  const keep = sheet ? sheet.scrollTop : 0;
  const active = state.plan.days[state.plan.active];
  const timeline = dayTimeline(active, byId, stations);
  const weekday = weekdayById(active.weekday);
  const shops = weekday.sunday && active.stops.some((stop) => {
    const poi = byId.get(stop.poiId);
    return poi && closedOnSunday(poi);
  });
  const directions = dayDirectionsUrl(timeline.rows);
  ui["overlay-body"].innerHTML = `
    <div class="dossier-back">
      <button type="button" class="back-map" data-plan-back>→ חזרה למפה</button>
    </div>
    <div class="plan-body">
      <h2 id="overlay-title">תכנון לפי ימים</h2>
      <div class="plan-tools">
        <label class="plan-template">טען תבנית
          <select id="plan-template">
            <option value="">בחירה</option>
            <option value="shop">שופינג אינטנסיבי</option>
            <option value="classic">קלאסי + אוכל טוב</option>
            <option value="clear">נקה יום / התחל מאפס</option>
          </select>
        </label>
        <button type="button" id="plan-copy">📋 העתק תכנון לווטסאפ</button>
      </div>
      <div class="day-tabs" role="tablist">
        ${state.plan.days.map((day, index) => `<button type="button" data-day-tab="${index}" aria-pressed="${index === state.plan.active ? "true" : "false"}">יום ${index + 1}</button>`).join("")}
        ${state.plan.days.length < 6 ? `<button type="button" id="add-day">+ יום</button>` : ""}
      </div>
      <div class="day-meta">
        <strong>${esc(active.title)}</strong>
        <label>שעת יציאה
          <select id="day-start" dir="ltr">
            ${startChoices(active.start).map((time) => `<option value="${time}" ${time === active.start ? "selected" : ""}>${time}</option>`).join("")}
          </select>
        </label>
        <label>יום בשבוע
          <select id="day-weekday">
            ${WEEKDAYS.map((item) => `<option value="${item.id}" ${item.id === active.weekday ? "selected" : ""}>${esc(item.label)}</option>`).join("")}
          </select>
        </label>
      </div>
      ${shops ? `<p class="sun-warn">⚠️ חנויות סגורות ביום ראשון בווינה — מומלץ להעביר שופינג ליום אחר ולהשאיר מסעדות/אטרקציות</p>` : ""}
      <div class="day-summary">
        <span>${timeline.rows.length} עצירות</span>
        <span>הליכה ${latin(formatDistance(timeline.walkKm))} · ${timeline.walkMin} דק׳</span>
        <span>${latin(`${formatClock(timeline.start)} → ${formatClock(timeline.finish)}`)}</span>
      </div>
      <div class="plan-actions">
        <button type="button" id="show-route">🗺️ הצג מסלול היום על המפה</button>
        ${directions ? `<a class="text-btn" href="${directions}" target="_blank" rel="noopener noreferrer">🧭 פתח את כל המסלול ב־${latin("Google Maps")}</a>` : ""}
      </div>
      <p class="fine">השעות כוללות את השהייה. בין מקום למקום נלקחת ההליכה, או המטרו אם הוא קצר יותר.</p>
      <div class="stops">
        ${timeline.rows.length ? timeline.rows.map((row) => stopCardHtml(row, active.stops.length)).join("") : `<p class="empty">אין עצירות ביום הזה. מוסיפים מקום למטה, או טוענים תבנית.</p>`}
      </div>
      <div class="add-stop">
        <label>➕ הוסף מקום ליום
          <input id="plan-search" type="search" placeholder="שם מקום, למשל דמל או שנברון" autocomplete="off">
        </label>
        <div id="plan-results"></div>
      </div>
    </div>`;
  if (sheet) sheet.scrollTop = options.focus ? 0 : keep;
  bindPlanner();
  updatePlanButton();
  if (options.focus) ui["overlay-body"].querySelector("[data-plan-back]")?.focus({ preventScroll: true });
}

function stopCardHtml(row, total) {
  const { poi, stop } = row;
  const cat = cats[poi.cat];
  const photo = poi.photos[0];
  const thumb = photo
    ? `<img class="stop-thumb" src="${base}images/${photo.file}" alt="">`
    : `<span class="stop-thumb thumb-fallback" style="--c:${cat.color}"></span>`;
  const stays = STAYS.map((stay) => (
    `<option value="${stay.minutes}" ${stay.minutes === stop.minutes ? "selected" : ""}>${stay.label}</option>`
  )).join("");
  return `${legHtml(row.leg)}
    <article class="stop-card">
      <b class="stop-no">${row.index + 1}</b>
      ${thumb}
      <div class="stop-main">
        <strong>${esc(poi.heb)}</strong>
        <span class="badge" style="--c:${cat.color}">${esc(cat.short)}</span>
        <span class="stop-clock">${latin(`${formatClock(row.start)}–${formatClock(row.end)}`)}</span>
        <label class="stay-label">כמה נשארים
          <select data-stay="${row.index}">${stays}</select>
        </label>
        <input data-note="${row.index}" type="text" maxlength="80" value="${esc(stop.note)}" placeholder="הערה אישית">
        <div class="stop-actions">
          <button type="button" data-move="up" data-index="${row.index}" ${row.index === 0 ? "disabled" : ""}>↑</button>
          <button type="button" data-move="down" data-index="${row.index}" ${row.index === total - 1 ? "disabled" : ""}>↓</button>
          <button type="button" data-show-poi="${poi.id}">הצג במפה</button>
          <button type="button" data-remove="${row.index}">✕</button>
        </div>
      </div>
    </article>`;
}

function legHtml(leg) {
  if (!leg) return "";
  const metro = leg.metro
    ? `<span class="leg-metro">🚇 ~${leg.metro.minutes} דק׳ במטרו (מ־${latin(leg.metro.from.name)} ל־${latin(leg.metro.to.name)})</span>`
    : "";
  const far = leg.longWalk ? `<span class="leg-long">ההליכה ארוכה מדי, ואין תחנת מטרו ליד שני הקצוות.</span>` : "";
  return `<div class="leg">
    <span class="leg-walk">🚶 ~${leg.walkMin} דק׳ הליכה · ${latin(leg.distLabel)}</span>
    ${metro}
    ${far}
    <a href="${leg.mapsUrl}" target="_blank" rel="noopener noreferrer">מסלול הליכה בגוגל מפות</a>
  </div>`;
}

function startChoices(current) {
  const choices = [];
  for (let minute = 8 * 60; minute <= 12 * 60 + 30; minute += 30) choices.push(formatClock(minute));
  if (current && !choices.includes(current)) choices.unshift(current);
  return choices;
}

function bindPlanner() {
  const root = ui["overlay-body"];
  root.querySelector("[data-plan-back]").addEventListener("click", backFromPlanner);
  root.querySelectorAll("[data-day-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      state.plan.active = Number(button.dataset.dayTab);
      savePlan();
      renderPlanner();
    });
  });
  root.querySelector("#add-day")?.addEventListener("click", () => {
    if (state.plan.days.length >= 6) return;
    const last = state.plan.days[state.plan.days.length - 1];
    state.plan.days.push(blankDay(last.weekday));
    state.plan.active = state.plan.days.length - 1;
    commitPlan();
  });
  root.querySelector("#plan-template").addEventListener("change", (event) => {
    const value = event.target.value;
    event.target.value = "";
    if (value) applyTemplate(value);
  });
  root.querySelector("#day-start").addEventListener("change", (event) => {
    state.plan.days[state.plan.active].start = event.target.value.slice(0, 5);
    commitPlan();
  });
  root.querySelector("#day-weekday").addEventListener("change", (event) => {
    state.plan.days[state.plan.active].weekday = event.target.value;
    commitPlan();
  });
  root.querySelector("#show-route").addEventListener("click", showDayRoute);
  root.querySelector("#plan-copy").addEventListener("click", copyPlan);
  root.querySelectorAll("[data-stay]").forEach((select) => {
    select.addEventListener("change", () => {
      const stop = state.plan.days[state.plan.active].stops[Number(select.dataset.stay)];
      if (!stop) return;
      stop.minutes = Number(select.value);
      commitPlan();
    });
  });
  root.querySelectorAll("[data-note]").forEach((input) => {
    input.addEventListener("input", () => {
      const stop = state.plan.days[state.plan.active].stops[Number(input.dataset.note)];
      if (stop) stop.note = input.value.slice(0, 80);
      savePlan();
    });
  });
  root.querySelectorAll("[data-move]").forEach((button) => {
    button.addEventListener("click", () => {
      moveStop(Number(button.dataset.index), button.dataset.move === "up" ? -1 : 1);
    });
  });
  root.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      state.plan.days[state.plan.active].stops.splice(Number(button.dataset.remove), 1);
      commitPlan();
    });
  });
  root.querySelectorAll("[data-show-poi]").forEach((button) => {
    button.addEventListener("click", () => {
      closeOverlay();
      select(button.dataset.showPoi);
    });
  });
  const search = root.querySelector("#plan-search");
  const results = root.querySelector("#plan-results");
  search.addEventListener("input", () => paintPlanResults(search.value));
  results.addEventListener("click", (event) => {
    const button = event.target.closest("[data-add-poi]");
    if (button) addStop(button.dataset.addPoi);
  });
}

function paintPlanResults(query) {
  const box = ui["overlay-body"].querySelector("#plan-results");
  if (!box) return;
  const q = query.trim().toLowerCase();
  if (!q) {
    box.innerHTML = "";
    return;
  }
  const hits = pois.filter((poi) => (
    `${poi.heb} ${poi.name} ${cats[poi.cat].heb} ${poi.address}`.toLowerCase().includes(q)
  )).slice(0, 8);
  box.innerHTML = hits.length
    ? hits.map((poi) => `<button type="button" data-add-poi="${poi.id}">${esc(poi.heb)} <em>${esc(cats[poi.cat].short)}</em></button>`).join("")
    : `<p class="fine">אין מקום בשם הזה.</p>`;
}

function addStop(poiId) {
  const poi = byId.get(poiId);
  if (!poi) return;
  state.plan.days[state.plan.active].stops.push({ poiId, minutes: defaultMinutes(poi), note: "" });
  commitPlan();
}

function moveStop(index, dir) {
  const stops = state.plan.days[state.plan.active].stops;
  const next = index + dir;
  if (next < 0 || next >= stops.length) return;
  const [item] = stops.splice(index, 1);
  stops.splice(next, 0, item);
  commitPlan();
}

function applyTemplate(id) {
  if (id === "clear") state.plan.days[state.plan.active].stops = [];
  else if (id === "shop") {
    state.plan.days = shopTemplate();
    state.plan.active = 0;
    state.routeDay = null;
  } else if (id === "classic") {
    state.plan.days = classicTemplate();
    state.plan.active = 0;
    state.routeDay = null;
  }
  commitPlan();
}

function showDayRoute() {
  state.routeDay = state.plan.active;
  savePlan();
  const mobile = window.innerWidth < 900;
  if (mobile) {
    closeOverlay();
    state.selected = null;
    dossierFor = null;
    ui.dossier.hidden = true;
    ui["list-view"].hidden = false;
    ui.dock.classList.remove("is-open");
  }
  sync({ fitDay: true });
}

function backFromPlanner() {
  closeOverlay();
  backToMap();
}

async function copyPlan() {
  const text = whatsappText(state.plan, byId, stations);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-999px";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  showToast("הועתק!");
}

function showToast(text) {
  ui.toast.textContent = text;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.toast.hidden = true;
  }, 1600);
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
