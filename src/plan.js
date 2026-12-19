export const STAYS = [
  { minutes: 30, label: "30 דק׳" },
  { minutes: 60, label: "1 שעה" },
  { minutes: 90, label: "1.5 שעות" },
  { minutes: 120, label: "2 שעות" },
  { minutes: 180, label: "3 שעות" },
];

export const WEEKDAYS = [
  { id: "thu", short: "ה׳", label: "יום ה׳" },
  { id: "fri", short: "ו׳", label: "יום ו׳" },
  { id: "sat", short: "ש׳", label: "יום ש׳" },
  { id: "sun", short: "א׳", label: "יום א׳ (ראשון)", sunday: true },
  { id: "mon", short: "ב׳", label: "יום ב׳" },
  { id: "tue", short: "ג׳", label: "יום ג׳" },
  { id: "wed", short: "ד׳", label: "יום ד׳" },
];

const STAY_MINUTES = {
  hotel: 30,
  mall: 120,
  shop: 60,
  austrian: 90,
  meat: 90,
  italian: 90,
  dairy: 60,
  bar: 60,
  street: 60,
  metro: 30,
  landmark: 60,
};

const stop = (poiId, minutes) => ({ poiId, minutes, note: "" });

function day(title, weekday, start, stops) {
  return { title, weekday, start, stops };
}

export function defaultPlan() {
  return {
    active: 0,
    days: [
      day("מריהילפר ומוזיאון קוורטייר", "thu", "09:30", [
        stop("admiral", 30),
        stop("mq", 60),
        stop("glacis", 90),
        stop("mariahilfer", 90),
        stop("gerngross", 60),
        stop("sperl", 60),
        stop("stern", 60),
      ]),
      day("מרכז העיר ונאשמרקט", "fri", "09:30", [
        stop("admiral", 30),
        stop("naschmarkt", 60),
        stop("hofburg", 60),
        stop("central", 60),
        stop("stephansdom", 60),
        stop("figl", 90),
      ]),
      day("קניונים, שבת", "sat", "09:00", [
        stop("admiral", 30),
        stop("wienmitte", 90),
        stop("landstrasser", 60),
        stop("donau", 120),
      ]),
      day("ראשון בלי חנויות", "sun", "10:00", [
        stop("admiral", 30),
        stop("belvedere", 90),
        stop("erich", 90),
        stop("ulrich", 60),
      ]),
    ],
  };
}

export function shopTemplate() {
  return [
    day("מריהילפר ברצינות", "thu", "09:30", [
      stop("admiral", 30),
      stop("mariahilfer", 120),
      stop("gerngross", 90),
      stop("neubaugasse", 60),
      stop("tkmaxx", 60),
      stop("spittelberg", 60),
    ]),
    day("גראבן וקרנטנר", "fri", "09:30", [
      stop("admiral", 30),
      stop("kaerntner", 90),
      stop("graben", 90),
      stop("demel", 60),
      stop("spittelberg", 60),
    ]),
    day("קניונים גדולים", "sat", "09:00", [
      stop("admiral", 30),
      stop("wienmitte", 90),
      stop("landstrasser", 60),
      stop("donau", 120),
      stop("scs", 180),
      stop("primark", 60),
    ]),
    day("ראשון, אוכל", "sun", "10:30", [
      stop("admiral", 30),
      stop("glacis", 90),
      stop("sperl", 60),
      stop("stern", 60),
    ]),
  ];
}

export function classicTemplate() {
  return [
    day("שכונה וקפה", "thu", "09:30", [
      stop("admiral", 30),
      stop("mq", 60),
      stop("glacis", 90),
      stop("sperl", 60),
      stop("ulrich", 90),
    ]),
    day("שניצל ועוגה", "fri", "09:30", [
      stop("admiral", 30),
      stop("naschmarkt", 60),
      stop("demel", 60),
      stop("central", 60),
      stop("figl", 90),
      stop("plachutta", 90),
    ]),
    day("ארמונות", "sat", "09:30", [
      stop("admiral", 30),
      stop("hofburg", 60),
      stop("belvedere", 90),
      stop("stephansdom", 60),
    ]),
    day("שנברון", "sun", "10:00", [
      stop("admiral", 30),
      stop("schoenbrunn", 120),
      stop("erich", 90),
    ]),
  ];
}

export function blankDay(afterWeekday) {
  const ids = WEEKDAYS.map((item) => item.id);
  const next = ids[(Math.max(0, ids.indexOf(afterWeekday)) + 1) % ids.length];
  return day("יום נוסף", next, "09:30", []);
}

export function defaultMinutes(poi) {
  return STAY_MINUTES[poi?.cat] || 60;
}

export function weekdayById(id) {
  return WEEKDAYS.find((item) => item.id === id) || WEEKDAYS[0];
}

export function haversineKm(a, b) {
  const r = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export function walkMinutes(km) {
  return Math.max(1, Math.round((km * 1000) / 80));
}

export function formatDistance(km) {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} מ׳`;
  const rounded = Math.round(km * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ק״מ`;
}

export function formatClock(total) {
  const mins = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseClock(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ""));
  if (!match) return 9 * 60 + 30;
  return (Number(match[1]) % 24) * 60 + Math.min(59, Number(match[2]));
}

const STATION_REACH_KM = 1.4;

function nearestStation(poi, stations) {
  if (poi.cat === "metro") return { poi, km: 0 };
  if (poi.metro) {
    const linked = stations.find((station) => station.id === poi.metro);
    if (linked) {
      const km = haversineKm(poi, linked);
      if (km <= STATION_REACH_KM) return { poi: linked, km };
    }
  }
  let best = null;
  for (const station of stations) {
    const km = haversineKm(poi, station);
    if (!best || km < best.km) best = { poi: station, km };
  }
  return best;
}

export function buildLeg(from, to, stations) {
  const km = haversineKm(from, to) * 1.25;
  const walkMin = walkMinutes(km);
  let metro = null;
  if (km > 1.2) {
    const start = nearestStation(from, stations);
    const end = nearestStation(to, stations);
    if (start && end && start.poi.id !== end.poi.id && start.km <= STATION_REACH_KM && end.km <= STATION_REACH_KM) {
      const rideMin = Math.max(4, Math.round((haversineKm(start.poi, end.poi) * 1.15 * 1000) / 500));
      const access = Math.round((start.km * 1000) / 80) + Math.round((end.km * 1000) / 80);
      const minutes = Math.max(8, rideMin + access + 4);
      if (minutes + 1 < walkMin) {
        metro = { minutes, from: start.poi, to: end.poi };
      }
    }
  }
  return {
    km,
    walkMin,
    distLabel: formatDistance(km),
    travelMin: metro ? metro.minutes : walkMin,
    metro,
    longWalk: walkMin >= 45 && !metro,
    mapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=walking`,
  };
}

export function dayTimeline(dayPlan, byId, stations) {
  const rows = [];
  let cursor = parseClock(dayPlan.start);
  let walkMin = 0;
  let walkKm = 0;
  for (const [index, item] of dayPlan.stops.entries()) {
    const poi = byId.get(item.poiId);
    if (!poi) continue;
    let leg = null;
    if (rows.length) {
      leg = buildLeg(rows[rows.length - 1].poi, poi, stations);
      cursor += leg.travelMin;
      walkMin += leg.walkMin;
      walkKm += leg.km;
    }
    const start = cursor;
    const end = cursor + Number(item.minutes || 60);
    rows.push({ stop: item, poi, index, leg, start, end });
    cursor = end;
  }
  return {
    rows,
    walkMin,
    walkKm,
    start: parseClock(dayPlan.start),
    finish: rows.length ? rows[rows.length - 1].end : parseClock(dayPlan.start),
  };
}

export function dayDirectionsUrl(rows) {
  if (rows.length < 2) return "";
  const points = rows.map((row) => `${row.poi.lat},${row.poi.lng}`);
  const origin = points[0];
  const destination = points[points.length - 1];
  const waypoints = points.slice(1, -1).join("|");
  const url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=walking`;
  return waypoints ? `${url}&waypoints=${encodeURIComponent(waypoints)}` : url;
}

export function closedOnSunday(poi) {
  return poi.cat === "mall" || poi.cat === "shop";
}

export function whatsappText(plan, byId, stations) {
  const blocks = [];
  plan.days.forEach((item, index) => {
    const timeline = dayTimeline(item, byId, stations);
    if (!timeline.rows.length) return;
    const lines = [`יום ${index + 1} · ${item.title} · ${weekdayById(item.weekday).label}`];
    lines.push(`יציאה ${formatClock(timeline.start)}`);
    for (const row of timeline.rows) {
      if (row.leg) {
        const ride = row.leg.metro ? `, או מטרו כ-${row.leg.metro.minutes} דק׳` : "";
        lines.push(`הליכה כ-${row.leg.walkMin} דק׳, ${row.leg.distLabel}${ride}`);
      }
      const note = row.stop.note ? ` (${row.stop.note})` : "";
      lines.push(`${row.index + 1}. ${row.poi.heb} · ${formatClock(row.start)}–${formatClock(row.end)}${note}`);
      lines.push(row.poi.address);
    }
    lines.push(`סיום משוער ${formatClock(timeline.finish)}`);
    lines.push(`הליכה ביום: ${formatDistance(timeline.walkKm)}, כ-${timeline.walkMin} דק׳`);
    blocks.push(lines.join("\n"));
  });
  return blocks.join("\n\n");
}

export function sanitizePlan(raw, validIds) {
  const fallback = defaultPlan();
  if (!raw || !Array.isArray(raw.days) || !raw.days.length) return fallback;
  const days = raw.days.slice(0, 6).map((item, index) => {
    const base = fallback.days[index] || blankDay("sun");
    const stops = Array.isArray(item.stops) ? item.stops.flatMap((stopItem) => {
      if (!stopItem || !validIds.has(stopItem.poiId)) return [];
      const minutes = STAYS.some((stay) => stay.minutes === Number(stopItem.minutes))
        ? Number(stopItem.minutes)
        : 60;
      return [{ poiId: stopItem.poiId, minutes, note: String(stopItem.note || "").slice(0, 80) }];
    }) : [];
    return {
      title: String(item.title || base.title).slice(0, 48),
      weekday: WEEKDAYS.some((dayName) => dayName.id === item.weekday) ? item.weekday : base.weekday,
      start: /^\d{2}:\d{2}$/.test(item.start) ? item.start : "09:30",
      stops,
    };
  });
  return {
    active: Math.min(Math.max(0, Number(raw.active) || 0), days.length - 1),
    days,
  };
}
