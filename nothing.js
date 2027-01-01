// Issue 04 interactions. Everything runs in the browser: nothing is recorded, stored or sent.

// Ratio between the light-travel depth of our observable universe and the mean distance a line of
// sight travels before it meets a star's surface (Harrison's order of magnitude, about 10^-13).
export const DEPTH_RATIO = 1e-13;
const SUPERSCRIPT = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
const superscript = value => String(value).split('').map(c => SUPERSCRIPT[c] ?? c).join('');
const decimal = (value, digits) => value.toFixed(digits).replace('.', ',');
const grouped = value => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// Fraction of the sky covered by stellar surfaces in a static universe k orders of magnitude deeper than ours.
export function skyCoverage(k) {
  return -Math.expm1(-DEPTH_RATIO * 10 ** k);
}

function powerParts(k) {
  const exponent = Math.floor(k + 1e-9);
  const mantissa = Math.round(10 ** (k - exponent));
  return { exponent, mantissa };
}

export function depthLabel(k) {
  if (k <= 0) return 'Αφετηρία του στατικού μοντέλου: βάθος ίσο με το ορατό σύμπαν, όσο διανύει το φως σε 13,8 δισεκατομμύρια χρόνια.';
  const { exponent, mantissa } = powerParts(k);
  const size = exponent < 4 ? grouped(10 ** k) : `${mantissa === 1 ? '' : mantissa + ' × '}10${superscript(exponent)}`;
  return `Ένα σύμπαν ${size} φορές βαθύτερο, με άστρα που λάμπουν για πάντα.`;
}

export function depthValueText(k) {
  if (k <= 0) return 'Αφετηρία: βάθος ίσο με το ορατό σύμπαν';
  const { exponent, mantissa } = powerParts(k);
  const size = exponent < 4 ? grouped(10 ** k) : `${mantissa === 1 ? '' : mantissa + ' επί '}10 στην ${exponent}η`;
  return `${size} φορές βαθύτερο`;
}

export function olbersMessage(k, band = 'visible') {
  if (band === 'microwave') {
    return 'Στα μικροκύματα ο ουρανός λάμπει παντού, σχεδόν ομοιόμορφα: είναι η κοσμική ακτινοβολία υποβάθρου, φως από την εποχή που το σύμπαν ήταν περίπου 380.000 ετών, σήμερα ψυχρό, στους 2,7 βαθμούς πάνω από το απόλυτο μηδέν.';
  }
  const f = skyCoverage(k);
  let sky;
  if (f < 1e-3) sky = `Μόνο περίπου 1 στα 10${superscript(Math.round(-Math.log10(f)))} σημεία του ουρανού πέφτει πάνω σε επιφάνεια άστρου. Ο ουρανός μένει σκοτεινός.`;
  else if (f < 0.9) sky = `Περίπου ${decimal(f * 100, f < 0.01 ? 1 : 0)}% του ουρανού καλύπτεται από επιφάνειες άστρων. Το φόντο αρχίζει να φωτίζεται.`;
  else sky = 'Σχεδόν κάθε σημείο του ουρανού πέφτει πάνω σε ένα άστρο: η νύχτα θα έλαμπε όσο η επιφάνεια του ήλιου.';
  return `${depthLabel(k)} ${sky}`;
}

export const PLACES = {
  larisa: ['Λάρισα', 39.64], athens: ['Αθήνα', 37.98], thessaloniki: ['Θεσσαλονίκη', 40.64],
  equator: ['Ισημερινός', 0], reykjavik: ['Ρέικιαβικ', 64.15], tromso: ['Τρόμσο', 69.65],
};
const MONTHS = ['Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου', 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου'];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function dateLabel(dayOfYear) {
  let day = Math.max(1, Math.min(365, Math.round(dayOfYear)));
  for (let month = 0; month < 12; month++) {
    if (day <= MONTH_DAYS[month]) return `${day} ${MONTHS[month]}`;
    day -= MONTH_DAYS[month];
  }
  return `31 ${MONTHS[11]}`;
}

// Sunrise-to-sunset length in minutes, with the usual -0.833° correction for refraction and the solar disc.
export function dayLength(latitude, dayOfYear) {
  const rad = Math.PI / 180;
  const declination = -23.44 * rad * Math.cos((2 * Math.PI / 365) * (dayOfYear + 10));
  const phi = latitude * rad;
  const cosOmega = (Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination));
  if (cosOmega >= 1) return { minutes: 0, polar: 'night' };
  if (cosOmega <= -1) return { minutes: 1440, polar: 'day' };
  return { minutes: Math.round((2 * Math.acos(cosOmega)) / rad / 15 * 60), polar: null };
}

export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h === 1 ? '1 ώρα' : `${h} ώρες`;
  const mins = m === 1 ? '1 λεπτό' : `${m} λεπτά`;
  if (!m) return hours;
  return h ? `${hours} ${mins}` : mins;
}

export function nightMessage(placeKey, dayOfYear) {
  const [name, latitude] = PLACES[placeKey] ?? PLACES.larisa;
  const date = dateLabel(dayOfYear);
  const { minutes, polar } = dayLength(latitude, dayOfYear);
  if (polar === 'night') return `${name}, ${date}: πολική νύχτα. Ο ήλιος δεν ανατέλλει καθόλου.`;
  if (polar === 'day') return `${name}, ${date}: ο ήλιος δεν δύει. Είναι η εποχή του μεσονύχτιου ήλιου.`;
  return `${name}, ${date}: ημέρα ${formatDuration(minutes)}, νύχτα ${formatDuration(1440 - minutes)}.`;
}

// Movement lengths of the Woodstock score as reconstructed by David Tudor (30″, 2′23″, 1′40″).
export const MOVEMENTS = [30, 143, 100];
export const TOTAL = MOVEMENTS.reduce((a, b) => a + b, 0);
const ROMAN = ['I', 'II', 'III'];
const MOVEMENT_TEXT = ['30 δευτερόλεπτα', '2 λεπτά και 23 δευτερόλεπτα', '1 λεπτό και 40 δευτερόλεπτα'];

export function movementAt(seconds) {
  let end = 0;
  for (let i = 0; i < MOVEMENTS.length; i++) {
    end += MOVEMENTS[i];
    if (seconds < end) return i;
  }
  return MOVEMENTS.length;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function debounce(fn, wait = 250) {
  let timer;
  return () => { clearTimeout(timer); timer = setTimeout(fn, wait); };
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STARS = (() => { const r = seeded(4); return Array.from({ length: 260 }, () => [r(), r(), r()]); })();

function drawSky(ctx, w, h, k, band) {
  if (band === 'microwave') {
    ctx.fillStyle = '#1c0b06';
    ctx.fillRect(0, 0, w, h);
    const r = seeded(11);
    for (let i = 0; i < 70; i++) {
      const x = r() * w, y = r() * h, radius = 60 + r() * 160;
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, i % 2 ? 'rgba(122,46,18,.35)' : 'rgba(42,18,8,.45)');
      g.addColorStop(1, 'rgba(42,18,8,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    return;
  }
  const f = skyCoverage(k);
  const mix = (a, b) => Math.round(a + (b - a) * f);
  ctx.fillStyle = `rgb(${mix(5, 255)},${mix(7, 241)},${mix(11, 208)})`;
  ctx.fillRect(0, 0, w, h);
  const grain = Math.round(Math.min(1, Math.log10(1 + f * 1e4) / 4) * 2600);
  const r = seeded(9);
  ctx.fillStyle = `rgba(255,241,208,${0.2 + 0.6 * (1 - f)})`;
  for (let i = 0; i < grain; i++) ctx.fillRect(r() * w, r() * h, 1.6, 1.6);
  for (const [x, y, m] of STARS) {
    ctx.globalAlpha = (0.35 + m * 0.65) * (1 - f);
    ctx.fillStyle = m > 0.85 ? '#fff1d0' : '#eef2ed';
    ctx.beginPath();
    ctx.arc(x * w, y * h, 0.7 + m * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function initOlbers(box) {
  const canvas = box.querySelector('canvas');
  const range = box.querySelector('[data-depth]');
  const out = box.querySelector('[data-result]');
  const buttons = [...box.querySelectorAll('button[data-band]')];
  const ctx = canvas?.getContext?.('2d');
  let band = 'visible';
  const render = () => {
    const k = Number(range.value);
    if (ctx) drawSky(ctx, canvas.width, canvas.height, k, band);
    range.setAttribute('aria-valuetext', depthValueText(k));
  };
  const describe = () => { out.textContent = olbersMessage(Number(range.value), band); };
  const describeLater = debounce(describe);
  range.addEventListener('input', () => { render(); describeLater(); });
  range.addEventListener('change', () => { render(); describe(); });
  buttons.forEach(button => button.addEventListener('click', () => {
    band = button.dataset.band;
    buttons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    range.disabled = band === 'microwave';
    render();
    describe();
  }));
  render();
}

function initNight(box) {
  const place = box.querySelector('[data-place]');
  const day = box.querySelector('[data-day]');
  const label = box.querySelector('[data-day-label]');
  const bar = box.querySelector('[data-daybar]');
  const out = box.querySelector('[data-result]');
  const render = () => {
    const n = Number(day.value);
    const date = dateLabel(n);
    label.textContent = date;
    day.setAttribute('aria-valuetext', date);
    const { minutes } = dayLength((PLACES[place.value] ?? PLACES.larisa)[1], n);
    bar.style.setProperty('--day', `${(minutes / 1440 * 100).toFixed(2)}%`);
  };
  const describe = () => { out.textContent = nightMessage(place.value, Number(day.value)); };
  const describeLater = debounce(describe);
  day.addEventListener('input', () => { render(); describeLater(); });
  day.addEventListener('change', () => { render(); describe(); });
  place.addEventListener('change', () => { render(); describe(); });
  render();
}

function initSilence(box) {
  const startButton = box.querySelector('[data-start]');
  const resetButton = box.querySelector('[data-reset]');
  const clock = box.querySelector('[data-clock]');
  const movementLabel = box.querySelector('[data-movement]');
  const fills = [...box.querySelectorAll('[data-fill]')];
  const out = box.querySelector('[data-result]');
  let elapsed = 0, startedAt = 0, timer = 0, lastMovement = 0;
  const now = () => (timer ? elapsed + (performance.now() - startedAt) / 1000 : elapsed);
  const paint = seconds => {
    const index = movementAt(seconds);
    clock.textContent = formatClock(Math.min(seconds, TOTAL));
    movementLabel.textContent = index < MOVEMENTS.length ? `ΜΕΡΟΣ ${ROMAN[index]}` : 'ΤΕΛΟΣ';
    let start = 0;
    fills.forEach((fill, i) => {
      const part = Math.max(0, Math.min(1, (seconds - start) / MOVEMENTS[i]));
      fill.style.transform = `scaleX(${part})`;
      start += MOVEMENTS[i];
    });
    return index;
  };
  const stop = () => { elapsed = now(); clearInterval(timer); timer = 0; startButton.textContent = 'Έναρξη'; };
  const tick = () => {
    const seconds = now();
    const index = paint(seconds);
    if (index !== lastMovement) {
      lastMovement = index;
      if (index < MOVEMENTS.length) out.textContent = `Μέρος ${ROMAN[index]}: ${MOVEMENT_TEXT[index]}.`;
    }
    if (seconds >= TOTAL) {
      stop();
      elapsed = TOTAL;
      paint(TOTAL);
      out.textContent = 'Τέλος: 4′33″. Τι άκουσες;';
    }
  };
  startButton.addEventListener('click', () => {
    if (timer) {
      stop();
      out.textContent = `Παύση στο ${formatClock(elapsed)}, μέρος ${ROMAN[Math.min(movementAt(elapsed), 2)]}.`;
      return;
    }
    if (elapsed >= TOTAL) elapsed = 0;
    lastMovement = movementAt(elapsed);
    out.textContent = elapsed ? `Συνέχεια, μέρος ${ROMAN[lastMovement]}.` : `Ξεκίνησε. Μέρος I: ${MOVEMENT_TEXT[0]}.`;
    startedAt = performance.now();
    timer = setInterval(tick, 250);
    startButton.textContent = 'Παύση';
  });
  resetButton.addEventListener('click', () => {
    clearInterval(timer);
    timer = 0;
    elapsed = 0;
    lastMovement = 0;
    startButton.textContent = 'Έναρξη';
    paint(0);
    out.textContent = 'Ο χρονομετρητής μηδενίστηκε.';
  });
  paint(0);
}

export function initVoid(root = document) {
  root.querySelectorAll('[data-void="olbers"]').forEach(initOlbers);
  root.querySelectorAll('[data-void="night"]').forEach(initNight);
  root.querySelectorAll('[data-void="silence"]').forEach(initSilence);
}

if (typeof document !== 'undefined') initVoid();
