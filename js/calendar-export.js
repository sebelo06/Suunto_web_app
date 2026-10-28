// js/calendar-export.js
//
// Exporter une séance planifiée vers un agenda externe : fichier .ics (Apple
// Calendrier, Google Agenda, Outlook…) ou lien « ajouter » Google Agenda.
// Fonctions pures, sans accès au DOM.

import { getLang } from "./i18n.js";

const pad = (n) => String(n).padStart(2, "0");

// "2026-10-20" + "07:30" → "20261020T073000" (heure locale « flottante », sans fuseau :
// l'agenda l'affiche à l'heure saisie, où que se trouve l'utilisateur).
function stamp(date, time, addSeconds = 0) {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const dt = new Date(y, mo - 1, d, h, mi, addSeconds);
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}${pad(dt.getSeconds())}`;
}

function utcNow() {
  const n = new Date();
  return `${n.getUTCFullYear()}${pad(n.getUTCMonth() + 1)}${pad(n.getUTCDate())}T${pad(n.getUTCHours())}${pad(n.getUTCMinutes())}${pad(n.getUTCSeconds())}Z`;
}

const escapeIcs = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Repli des lignes à 75 octets (RFC 5545), en comptant en caractères par prudence.
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}`; }
  out.push(rest);
  return out.join("\r\n");
}

export function isValidSlot(date, time) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || "") && /^\d{2}:\d{2}$/.test(time || "");
}

// event : { title, description, date, time, durationSec, uid }
export function buildIcs({ title, description, date, time, durationSec, uid }) {
  const dur = Math.max(300, Math.round(durationSec || 3600));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//Suivi Suunto//Planificateur//${getLang().toUpperCase()}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid || `${stamp(date, time)}-${Math.random().toString(36).slice(2, 10)}`}@suivi-suunto`,
    `DTSTAMP:${utcNow()}`,
    `DTSTART:${stamp(date, time)}`,
    `DTEND:${stamp(date, time, dur)}`,
    `SUMMARY:${escapeIcs(title)}`,
    `DESCRIPTION:${escapeIcs(description || "")}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export function googleCalendarUrl({ title, description, date, time, durationSec }) {
  const dur = Math.max(300, Math.round(durationSec || 3600));
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    details: description || "",
    dates: `${stamp(date, time)}/${stamp(date, time, dur)}`,
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}
