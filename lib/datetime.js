'use strict';

const { split } = require('./strings.js');

const DURATION_UNITS = {
  d: 86400,
  h: 3600,
  m: 60,
  s: 1,
};

const duration = (s) => {
  if (typeof s === 'number') return s;
  if (typeof s !== 'string') return 0;
  let result = 0;
  const parts = s.split(' ');
  for (const part of parts) {
    const unit = part.slice(-1);
    const digits = part.slice(0, -1);
    const value = parseInt(digits, 10);
    const mult = DURATION_UNITS[unit];
    if (!Number.isNaN(value) && mult !== undefined) result += value * mult;
  }
  return result * 1000;
};

const HOUR_MS = DURATION_UNITS.h * 1000;

const twoDigit = (n) => n.toString().padStart(2, '0');

const nowDate = (date = new Date()) => {
  const yyyy = date.getUTCFullYear().toString();
  const mm = twoDigit(date.getUTCMonth() + 1);
  const dd = twoDigit(date.getUTCDate());
  return `${yyyy}-${mm}-${dd}`;
};

const nowDateTimeUTC = (date = new Date(), timeSep = ':') => {
  const hh = twoDigit(date.getUTCHours());
  const min = twoDigit(date.getUTCMinutes());
  const ss = twoDigit(date.getUTCSeconds());
  return `${nowDate(date)}T${hh}${timeSep}${min}${timeSep}${ss}`;
};

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const NAME_LEN = 3;

const parseName = (names) => (s) => {
  const name = s.substring(0, NAME_LEN);
  const i = names.indexOf(name);
  return i >= 0 ? i + 1 : -1;
};

const parseMonth = parseName(MONTHS);

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parseDay = parseName(DAYS);

const ORDINAL = /^\d+(?:st|nd|rd|th)$/;
const YEAR = /^\d{4}$/;

const parseEvery = (s = '') => {
  let YY = -1;
  let MM = -1;
  let DD = -1;
  let wd = -1;
  let hh = -1;
  let mm = -1;
  let ms = 0;
  const parts = s.split(' ');
  for (const part of parts) {
    if (part.includes(':')) {
      const hm = split(part, ':');
      const h = hm[0];
      const m = hm[1];
      if (h !== '') hh = parseInt(h, 10);
      mm = m === '' ? 0 : parseInt(m, 10);
      continue;
    }
    if (ORDINAL.test(part)) {
      DD = parseInt(part, 10);
      continue;
    }
    if (YEAR.test(part)) {
      YY = parseInt(part, 10);
      continue;
    }
    if (MM === -1) {
      MM = parseMonth(part);
      if (MM > -1) continue;
    }
    if (wd === -1) {
      wd = parseDay(part);
      if (wd > -1) continue;
    }
    const unit = part.slice(-1);
    const mult = DURATION_UNITS[unit];
    if (typeof mult === 'number') {
      const value = parseInt(part, 10);
      if (!Number.isNaN(value)) ms += value * mult;
    }
  }
  return { YY, MM, DD, wd, hh, mm, ms: ms > 0 ? ms * 1000 : -1 };
};

// 1 on the day of the event, -1 when that day has passed, 0 on any other
const matchDay = (ev, d) => {
  const Y = d.getUTCFullYear();
  const M = d.getUTCMonth() + 1;
  const D = d.getUTCDate();
  const w = d.getUTCDay() + 1;
  if (ev.YY > -1 && ev.YY !== Y) return ev.YY < Y ? -1 : 0;
  if (ev.MM > -1 && ev.MM !== M) return ev.MM < M ? -1 : 0;
  if (ev.DD > -1 && ev.DD !== D) return ev.DD < D ? -1 : 0;
  return ev.wd > -1 && ev.wd !== w ? 0 : 1;
};

const isEventDay = (every, date = new Date()) => matchDay(every, date) === 1;

const nextEvent = (ev, d = new Date()) => {
  const day = matchDay(ev, d);
  if (day !== 1) return day;

  let ms = 0;
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ih = ev.hh > -1;
  const im = ev.mm > -1;
  const ims = ev.ms > -1;

  const hourPassed = ev.hh < h;
  const minutePassed = ev.hh === h && im && ev.mm < m;
  if (ih && (hourPassed || minutePassed)) return -1;

  if (ih) ms += (ev.hh - h) * DURATION_UNITS.h;
  if (im) ms += (ev.mm - m) * DURATION_UNITS.m;

  ms *= 1000;
  if (ms !== 0) ms -= d.getUTCSeconds() * 1000 + d.getUTCMilliseconds();
  if (ims) ms += ev.ms;
  if (ms >= 0) return ms;
  // Only minutes without an hour are behind here: they come again in the next
  // hour, unless the day of the event ends before it
  const nextHour = new Date(d.getTime() + HOUR_MS);
  return isEventDay(ev, nextHour) ? ms + HOUR_MS : -1;
};

module.exports = {
  duration,
  nowDate,
  nowDateTimeUTC,
  parseMonth,
  parseDay,
  parseEvery,
  isEventDay,
  nextEvent,
};
