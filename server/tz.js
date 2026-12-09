// The time zone in which the site shows dates and times. Each program sets its
// own in programme.json ("timeZone"); ASE at HIT runs in Israel time and the
// Plaksha course in India time (decision of 9 December 2026). The server sets
// the zone at the start of each request from the program in view, before the
// page is rendered, which runs without pausing.
import { programme } from './content.js';

export const DEFAULT_ZONE = 'Asia/Jerusalem';
const NAMES = { 'Asia/Jerusalem': 'Israel time', 'Asia/Kolkata': 'India time' };
let zone = DEFAULT_ZONE;
export const currentZone = () => zone;
export const zoneName = (z = zone) => NAMES[z] || z;
export const zoneOfProgramme = id => (id && programme(id) && programme(id).timeZone) || DEFAULT_ZONE;
export function useZone(z) { zone = z || DEFAULT_ZONE; }
