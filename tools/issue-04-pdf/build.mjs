#!/usr/bin/env node
// Builds the A5 PDF edition of Synthesis issue 04 from the published HTML of the issue.
//
//   node tools/issue-04-pdf/build.mjs
//
// The site pages are the only source of content: the script serves the repository locally, reads
// issue-04.html and the six articles in Chromium, lays them out with print.css and writes
// issues/synthesis-issue-04.pdf. It needs Node 18+, Playwright with Chromium, and pdftotext
// (poppler-utils) for the page numbers of the table of contents. See README.md.

import { createServer } from 'node:http';
import { execFileSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const OUTPUT = join(ROOT, 'issues', 'synthesis-issue-04.pdf');
const PRINT_PATH = '/__issue-04-print.html';

// Edition details printed on the colophon and the closing page.
const EDITION = {
  issue: '04',
  editor: 'Χρήστος Νιδέλκος',
  title: 'Τι είναι το «τίποτα»;',
  version: '1.2',
  date: '27.12.2026',
  place: 'Λάρισα, Δεκέμβριος 2026',
  site: 'synthesisjournal.gr',
};

// One line per PDF version, newest first. Add a line whenever the PDF is rebuilt with changed content.
const CHANGELOG = `1.2 · ${EDITION.date}: νέα διεύθυνση της web έκδοσης, synthesisjournal.gr. `
  + '1.1 · 21.12.2026: διορθώσεις μετά από στοχευμένο έλεγχο ακρίβειας. Olbers και ακτινοβολία υποβάθρου, '
  + 'Torricelli και Guericke, πείραμα Lamoreaux και ενέργεια του κενού, Φλωρεντία 1299 και χειρόγραφο Bakhshālī, '
  + 'διάρκειες του έργου του Cage, νέες πηγές. Νέο εξώφυλλο. 1.0 · 20.12.2026: πρώτη έκδοση.';

// Update this note once the final article illustrations are in assets/issue-04/ (then rebuild the PDF).
const ILLUSTRATION_NOTE = 'Το εξώφυλλο είναι η τελική εικόνα του τεύχους. Οι εικόνες των άρθρων είναι ακόμη προσωρινές '
  + 'και θα αντικατασταθούν από την τελική εικονογράφηση. '
  + 'Οι εικόνες είναι εικαστικές αποδόσεις, όχι επιστημονικές απεικονίσεις.';

const SLUGS = ['night-sky', 'horror-vacui', 'quantum-vacuum', 'zero', 'silence', 'something-rather-than-nothing'];
const OLBERS_DEPTHS = [0, 13, 14];
const SOLSTICES = [[355, '21 Δεκεμβρίου'], [172, '21 Ιουνίου']];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml',
};

const escapeHtml = value => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Greek capitals in running heads and labels drop their accents.
const caps = value => value.normalize('NFD').replace(/[\u0301\u0313\u0314\u0342]/g, '').normalize('NFC').toLocaleUpperCase('el');

const pad = n => String(n).padStart(2, '0');

async function loadPlaywright() {
  try {
    const module = await import('playwright');
    return module.default ?? module;
  } catch {
    const globalRoot = execSync('npm root -g').toString().trim();
    return createRequire(join(globalRoot, '/'))('playwright');
  }
}

function startServer(state) {
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === PRINT_PATH) {
      response.writeHead(200, { 'content-type': MIME['.html'] });
      response.end(state.html);
      return;
    }
    const file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (!file.startsWith(ROOT + sep)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const target = statSync(file).isDirectory() ? join(file, 'index.html') : file;
      const body = readFileSync(target);
      response.writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

// ---------------------------------------------------------------------------------------------
// Reading the site

async function readIssue(page, base) {
  await page.goto(`${base}/issue-04.html`, { waitUntil: 'networkidle' });
  return page.evaluate(() => {
    const text = selector => document.querySelector(selector)?.textContent.trim() ?? '';
    const cover = document.querySelector('.void-cover img');
    const signature = document.querySelector('.void-signature');
    return {
      cover: new URL(cover.getAttribute('src'), location.href).pathname,
      coverAlt: cover.getAttribute('alt'),
      heroCopy: text('.void-hero .hero-copy'),
      articlesTitle: document.querySelector('#articles h2').innerHTML,
      articlesIntro: text('#articles .issue-header > p'),
      editorialTitle: text('#editorial h2'),
      editorial: [...document.querySelectorAll('#editorial .void-editorial-copy > p:not(.void-signature)')].map(p => p.innerHTML),
      signature: signature.innerHTML.split(/<br\s*\/?>/i).map(part => part.trim()),
      observationsTitle: text('#observations h2'),
      observationsIntro: text('#observations .observations-heading > p'),
      observations: [...document.querySelectorAll('#observations .observation-grid > article')].map(item => ({
        title: item.querySelector('h3').textContent.trim(),
        text: item.querySelector('p').innerHTML,
      })),
      closingIndex: [...document.querySelectorAll('main > section')].at(-1).querySelector('.section-index').textContent.trim(),
      closingTitle: [...document.querySelectorAll('main > section')].at(-1).querySelector('h2').textContent.trim(),
    };
  });
}

async function readArticle(page, base, slug) {
  await page.goto(`${base}/articles/${slug}.html`, { waitUntil: 'networkidle' });
  return page.evaluate(async ({ depths }) => {
    const text = (root, selector) => root.querySelector(selector)?.textContent.trim() ?? '';
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const byline = [...document.querySelectorAll('.article-byline span')].map(span => span.textContent.trim());
    const body = document.querySelector('.article-body');
    const blocks = [];
    let sources = [];
    for (const element of body.children) {
      if (element.matches('.void-figure, nav')) continue;
      if (element.matches('#sources')) {
        sources = [...element.querySelectorAll('.void-source')].map(source => ({
          number: source.id.replace('ref-', ''),
          text: source.textContent.trim().replace(/^\[\d+\]\s*/, ''),
          href: source.querySelector('a')?.getAttribute('href') ?? '',
        }));
        continue;
      }
      if (element.matches('section.void-lab')) {
        const lab = {
          type: 'lab', kind: element.dataset.void,
          index: text(element, '.section-index'), title: text(element, 'h3'),
          intro: text(element, 'h3 + p'), note: text(element, '.void-note'),
        };
        if (lab.kind === 'olbers') {
          const range = element.querySelector('[data-depth]');
          const canvas = element.querySelector('canvas');
          lab.skies = [];
          for (const depth of depths) {
            range.value = String(depth);
            range.dispatchEvent(new Event('input', { bubbles: true }));
            await frame();
            const strip = document.createElement('canvas');
            strip.width = canvas.width;
            strip.height = Math.round(canvas.height * 0.42);
            strip.getContext('2d').drawImage(canvas, 0, Math.round(canvas.height * 0.29), canvas.width, strip.height,
              0, 0, strip.width, strip.height);
            lab.skies.push({ depth, image: strip.toDataURL('image/jpeg', 0.88) });
          }
        }
        blocks.push(lab);
        continue;
      }
      blocks.push({ type: 'html', html: element.outerHTML });
    }
    const image = document.querySelector('.void-figure img');
    return {
      label: text(document, '.article-label'),
      title: text(document, '#article-title'),
      lead: text(document, '.article-lead'),
      minutes: byline.find(part => part.includes('ΑΝΑΓΝΩΣΗ'))?.replace(/\s*ΑΝΑΓΝΩΣΗ/, '') ?? '',
      image: new URL(image.getAttribute('src'), location.href).pathname,
      blocks, sources,
    };
  }, { depths: OLBERS_DEPTHS });
}

// ---------------------------------------------------------------------------------------------
// Composing the print document

function marker(name, withMarkers) {
  return withMarkers ? `<span class="page-marker">@@${name}@@</span>` : '';
}

function scopeIds(html, prefix) {
  return html
    .replace(/\sid="([^"]+)"/g, ` id="${prefix}-$1"`)
    .replace(/\shref="#([^"]+)"/g, ` href="#${prefix}-$1"`)
    .replace(/\saria-label="Πηγή (\d+)"/g, '');
}

// Unicode superscripts (10¹⁴) become <sup>: Manrope has only ¹ ² ³.
const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻';
const withSup = html => html.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g,
  run => `<sup>${[...run].map(c => '0123456789-'[SUPERSCRIPTS.indexOf(c)]).join('')}</sup>`);

function olbersLab(lab, model) {
  const skies = lab.skies.map(sky => {
    const label = sky.depth === 0 ? 'ΒΑΘΟΣ ×1' : `ΒΑΘΟΣ ×10<sup>${sky.depth}</sup>`;
    const caption = withSup(escapeHtml(model.olbersMessage(sky.depth)));
    return `<figure class="sky"><img src="${sky.image}" alt=""><figcaption><b>${label}</b> ${caption}</figcaption></figure>`;
  }).join('');
  return `<p class="lab-intro">Στη web έκδοση ο ουρανός αλλάζει με έναν ολισθητή. Εδώ, τρία στιγμιότυπα του ίδιου νοητικού πειράματος:</p>${skies}`
    + `<p class="lab-extra">${escapeHtml(model.olbersMessage(0, 'microwave'))}</p>`;
}

function nightLab(model) {
  const time = minutes => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
  const cell = (latitude, day) => {
    const { minutes, polar } = model.dayLength(latitude, day);
    if (polar === 'night') return '<td colspan="2" class="polar">πολική νύχτα</td>';
    if (polar === 'day') return '<td colspan="2" class="polar">μεσονύχτιος ήλιος</td>';
    return `<td>${time(minutes)}</td><td>${time(1440 - minutes)}</td>`;
  };
  const rows = Object.values(model.PLACES).map(([name, latitude]) =>
    `<tr><th scope="row">${escapeHtml(name)} <span>${String(latitude).replace('.', ',')}°</span></th>`
    + SOLSTICES.map(([day]) => cell(latitude, day)).join('') + '</tr>').join('');
  const head = SOLSTICES.map(([, label]) => `<th colspan="2" scope="colgroup">${label}</th>`).join('');
  return '<p class="lab-intro">Η διάρκεια της ημέρας και της νύχτας στις δύο ακραίες ημερομηνίες του χρόνου, σε ώρες και λεπτά.</p>'
    + `<table class="night-table"><thead><tr><th scope="col">Τόπος</th>${head}</tr>`
    + `<tr class="sub"><td></td>${SOLSTICES.map(() => '<td>ημέρα</td><td>νύχτα</td>').join('')}</tr></thead>`
    + `<tbody>${rows}</tbody></table>`;
}

function silenceLab(model) {
  const names = ['I', 'II', 'III'];
  const clock = seconds => model.formatClock(seconds).replace(/^0:/, '').replace(/^(\d+):(\d+)$/, '$1′$2″').replace(/^(\d+)$/, '$1″');
  const bars = model.MOVEMENTS.map((seconds, i) =>
    `<span style="flex:${seconds}"><i></i><b>ΜΕΡΟΣ ${names[i]}</b> ${clock(seconds)}</span>`).join('');
  return '<p class="lab-intro">Βάλε ένα χρονόμετρο, άφησε το περιοδικό και άκουσε. Τα τρία μέρη, όπως στην παρτιτούρα '
    + 'του Woodstock στην ανασύνθεση του David Tudor:</p>'
    + `<div class="movements">${bars}</div>`
    + `<p class="lab-extra">Σύνολο ${clock(model.TOTAL)}: ${model.TOTAL} δευτερόλεπτα. Στο τέλος, ρώτησε τον εαυτό σου: τι άκουσες;</p>`;
}

function labBlock(lab, model) {
  const content = lab.kind === 'olbers' ? olbersLab(lab, model)
    : lab.kind === 'night' ? nightLab(model)
      : silenceLab(model);
  const note = lab.kind === 'silence' ? '' : `<p class="lab-note">${escapeHtml(lab.note)}</p>`;
  return `<aside class="lab lab-${lab.kind}"><p class="lab-index">${escapeHtml(lab.index)}</p>`
    + `<h3>${escapeHtml(lab.title)}</h3>${content}${note}</aside>`;
}

function sourcesBlock(article, prefix) {
  const items = article.sources.map(source => {
    const link = source.href
      ? `<a class="url" href="${escapeHtml(source.href)}">${escapeHtml(source.href.replace(/^https?:\/\//, ''))}</a>` : '';
    return `<li id="${prefix}-ref-${source.number}"><span class="n">${source.number}</span>`
      + `<span>${escapeHtml(source.text)}${link}</span></li>`;
  }).join('');
  return `<section class="sources"><h4>ΠΗΓΕΣ ΚΑΙ ΔΙΑΔΡΟΜΕΣ ΑΝΑΓΝΩΣΗΣ</h4><ol>${items}</ol></section>`;
}

function articlePages(article, index, model, withMarkers) {
  const number = pad(index + 1);
  const prefix = `a${number}`;
  const body = article.blocks.map(block => block.type === 'lab' ? labBlock(block, model) : scopeIds(block.html, prefix)).join('');
  return `<section class="opener" id="${prefix}">${marker(prefix, withMarkers)}`
    + `<img class="opener-image" src="${article.image}" alt="">`
    + `<div class="opener-shade"></div><p class="opener-number">${number}</p>`
    + `<div class="opener-text"><p class="opener-label">${escapeHtml(article.label)}</p>`
    + `<h2>${escapeHtml(article.title)}</h2><p class="opener-lead">${escapeHtml(article.lead)}</p></div>`
    + `<div class="opener-foot"><span>${caps(EDITION.editor)} · ${EDITION.date}</span>`
    + `<span>ΤΕΥΧΟΣ ${EDITION.issue} / ΑΡΘΡΟ ${number} · ${escapeHtml(article.minutes)}</span></div></section>`
    + `<article class="article article-${number}">${body}${sourcesBlock(article, prefix)}</article>`;
}

function contentsPage(issue, articles, pages) {
  const entry = (number, title, meta, target) => `<li><a href="#${target}"><span class="toc-number">${number}</span>`
    + `<span class="toc-title">${title}<small>${meta}</small></span><span class="toc-page">${pages[target] ?? ''}</span></a></li>`;
  const items = [
    entry('—', escapeHtml(issue.editorialTitle), 'EDITORIAL', 'editorial'),
    ...articles.map((article, i) => entry(pad(i + 1), escapeHtml(article.title),
      `${escapeHtml(article.label)} · ${escapeHtml(article.minutes)}`, `a${pad(i + 1)}`)),
    entry('—', escapeHtml(issue.observationsTitle), 'ΠΑΡΑΤΗΡΗΣΕΙΣ / ΣΥΝΤΟΜΑ ΚΕΙΜΕΝΑ', 'observations'),
  ].join('');
  return `<section class="contents"><p class="kicker">ΤΕΥΧΟΣ ${EDITION.issue}</p><h1>Περιεχόμενα</h1><ol>${items}</ol></section>`;
}

function colophonPage() {
  const rows = [
    ['ΕΚΔΟΣΗ', `Ψηφιακό περιοδικό επιστήμης, φιλοσοφίας και τέχνης. ${EDITION.place}. Έκδοση PDF ${EDITION.version} · ${EDITION.date}.`],
    ['ΔΗΜΙΟΥΡΓΟΣ ΚΑΙ ΕΚΔΟΤΗΣ ΤΗΣ ΣΕΙΡΑΣ', EDITION.editor],
    ['ΔΗΜΙΟΥΡΓΙΑ', `Ιδέα, πλαίσιο και εκδοτική κατεύθυνση: ${EDITION.editor}. Έρευνα, προσχέδια και σελιδοποίηση με εργαλεία `
      + 'τεχνητής νοημοσύνης. Οι πηγές ελέγχθηκαν online στις 20.12.2026. Ακολούθησε στοχευμένος εξωτερικός έλεγχος ακρίβειας. '
      + 'Πλήρης ανεξάρτητη επιστημονική επιμέλεια δεν έχει γίνει ακόμη.'],
    ['ΙΣΤΟΡΙΚΟ ΑΛΛΑΓΩΝ', CHANGELOG],
    ['ΕΠΙΣΗΜΗ ΕΚΔΟΣΗ', `Το παρόν είναι η έκδοση PDF ${EDITION.version} του τεύχους. Η web έκδοση, με τις διαδραστικές στάσεις, `
      + `βρίσκεται στο ${EDITION.site}. Διορθώσεις και αναθεωρήσεις δημοσιεύονται εκεί.`],
    ['ΕΞΩΦΥΛΛΟ ΚΑΙ ΕΙΚΟΝΟΓΡΑΦΗΣΗ', ILLUSTRATION_NOTE],
    ['ΕΠΙΣΤΗΜΗ ΚΑΙ ΕΡΜΗΝΕΙΑ', 'Σε κάθε άρθρο, τα επιστημονικά δεδομένα διαχωρίζονται από τη φιλοσοφική ανάγνωση και τις ελεύθερες '
      + 'υποθέσεις. Οι αριθμοί σε αγκύλες παραπέμπουν στις πηγές στο τέλος κάθε άρθρου.'],
    ['ΔΙΑΔΡΑΣΤΙΚΕΣ ΣΤΑΣΕΙΣ', 'Οι τρεις διαδραστικές στάσεις της web έκδοσης εμφανίζονται εδώ ως στιγμιότυπα και πίνακες.'],
    ['ΔΙΚΑΙΩΜΑΤΑ', `© 2026 ${EDITION.editor} / Synthesis. ` + 'Επιτρέπεται η προσωπική, μη εμπορική ανάγνωση και η παράθεση σύντομων '
      + 'αποσπασμάτων με σαφή αναφορά στο Synthesis και ενεργό σύνδεσμο προς την αρχική δημοσίευση. Δεν επιτρέπεται χωρίς '
      + 'προηγούμενη άδεια η πλήρης αναδημοσίευση, η εμπορική εκμετάλλευση, η μαζική αντιγραφή, η πώληση, η παραποίηση ή η '
      + 'παρουσίαση του υλικού ως έργου τρίτου.'],
    ['ΓΡΑΜΜΑΤΟΣΕΙΡΕΣ', 'EB Garamond και Manrope, με άδεια SIL Open Font License.'],
  ];
  return `<section class="colophon"><p class="wordmark">SYNTHESIS</p>`
    + `<p class="colophon-title">Τεύχος ${EDITION.issue} — ${escapeHtml(EDITION.title)}</p>`
    + rows.map(([label, value]) => `<h3>${label}</h3><p>${escapeHtml(value)}</p>`).join('') + '</section>';
}

function editorialPages(issue, withMarkers) {
  const [name, place] = issue.signature;
  return `<section class="editorial" id="editorial">${marker('editorial', withMarkers)}`
    + `<p class="kicker">EDITORIAL / ΤΕΥΧΟΣ ${EDITION.issue}</p><h1>${escapeHtml(issue.editorialTitle)}</h1>`
    + issue.editorial.map(p => `<p>${p}</p>`).join('')
    + `<p class="signature"><b>— ${escapeHtml(name)}</b><span>${escapeHtml(place ?? '')}</span></p></section>`;
}

function observationsPages(issue, withMarkers) {
  const items = issue.observations.map((item, i) =>
    `<li><span class="obs-number">${pad(i + 1)}</span><div><h3>${escapeHtml(item.title)}</h3><p>${item.text}</p></div></li>`).join('');
  return `<section class="observations" id="observations">${marker('observations', withMarkers)}`
    + `<p class="kicker">ΠΑΡΑΤΗΡΗΣΕΙΣ / ΣΥΝΤΟΜΑ ΚΕΙΜΕΝΑ</p><h1>${escapeHtml(issue.observationsTitle)}</h1>`
    + `<p class="obs-intro">${escapeHtml(issue.observationsIntro)}</p><ol>${items}</ol></section>`;
}

function closingPage(issue) {
  const words = issue.closingTitle.split(/(?<=\.)\s+/);
  const last = words.pop();
  return `<section class="closing"><p class="kicker">ΤΕΛΟΣ ΤΕΥΧΟΥΣ ${EDITION.issue}</p>`
    + `<h2>${escapeHtml(words.join(' '))} <em>${escapeHtml(last)}</em></h2>`
    + '<p>Κάθε κείμενο ξεκίνησε από κάτι που έμοιαζε άδειο και βρήκε μέσα του κάτι. '
    + 'Η συζήτηση και τα επόμενα τεύχη συνεχίζονται στο site του Synthesis.</p>'
    + `<p class="closing-foot">© 2026 ${caps(EDITION.editor)} / SYNTHESIS · ΕΚΔΟΣΗ PDF ${EDITION.version}<br>`
    + `Η ΕΠΙΣΗΜΗ ΕΚΔΟΣΗ ΒΡΙΣΚΕΤΑΙ ΣΤΟ ${caps(EDITION.site)}</p></section>`;
}

function pageRules(articles) {
  const head = (name, text) => `@page ${name} { @top-right { content: "${text.replace(/"/g, '\\"')}"; } }`;
  return [
    head('contents', 'ΠΕΡΙΕΧΟΜΕΝΑ'),
    head('editorial', `EDITORIAL · ΤΕΥΧΟΣ ${EDITION.issue}`),
    head('observations', 'ΠΑΡΑΤΗΡΗΣΕΙΣ'),
    ...articles.map((article, i) => head(`article-${pad(i + 1)}`, caps(article.title))),
    articles.map((_, i) => `.article-${pad(i + 1)} { page: article-${pad(i + 1)}; }`).join('\n'),
  ].join('\n');
}

function compose(issue, articles, model, { pages = {}, withMarkers = false } = {}) {
  const css = readFileSync(join(HERE, 'print.css'), 'utf8');
  return `<!doctype html><html lang="el"><head><meta charset="utf-8">`
    + `<title>Synthesis — Τεύχος ${EDITION.issue}: ${escapeHtml(EDITION.title)}</title>`
    + `<meta name="author" content="${EDITION.editor}"><meta name="subject" content="${escapeHtml(issue.heroCopy)}">`
    + `<style>${css}\n${pageRules(articles)}</style></head><body>`
    + `<section class="cover"><img src="${issue.cover}" alt="${escapeHtml(issue.coverAlt)}"></section>`
    + colophonPage()
    + contentsPage(issue, articles, pages)
    + editorialPages(issue, withMarkers)
    + articles.map((article, i) => articlePages(article, i, model, withMarkers)).join('')
    + observationsPages(issue, withMarkers)
    + closingPage(issue)
    + '</body></html>';
}

// ---------------------------------------------------------------------------------------------

async function render(page, state, base, html, path) {
  state.html = html;
  await page.goto(`${base}${PRINT_PATH}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'print' });
  const fallbacks = await fallbackFonts(page);
  await page.pdf({ path, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  return fallbacks;
}

// Text that Chromium had to draw with a system font because the issue's fonts lack a glyph.
async function fallbackFonts(page) {
  const allowed = name => /^(EB Garamond|Manrope)\b/.test(name);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const found = new Set();
  const visit = async node => {
    const text = (node.children ?? []).filter(child => child.nodeType === 3).map(child => child.nodeValue).join('').trim();
    if (node.nodeType === 1 && text) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId });
      if (fonts.some(item => !allowed(item.familyName))) {
        for (const char of text.match(/[^\u0000-\u00ff\u0370-\u03ff\u1f00-\u1fff\u2000-\u2031\u2034-\u206f]/gu) ?? []) found.add(char);
      }
    }
    for (const child of node.children ?? []) await visit(child);
  };
  await visit(root);
  await cdp.detach();
  return [...found];
}

function findPages(pdf, names) {
  const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const pages = text.split('\f');
  const found = {};
  for (const name of names) {
    const index = pages.findIndex(content => content.includes(`@@${name}@@`));
    if (index < 0) throw new Error(`Page marker not found: ${name}`);
    found[name] = index + 1;
  }
  return { found, count: pages.filter(content => content.trim()).length, total: pages.length - (pages.at(-1).trim() ? 0 : 1) };
}

async function main() {
  const model = await import(pathToFileURL(join(ROOT, 'nothing.js')).href);
  const { chromium } = await loadPlaywright();
  const state = { html: '' };
  const server = await startServer(state);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const temp = mkdtempSync(join(tmpdir(), 'synthesis-04-'));
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const issue = await readIssue(page, base);
    const articles = [];
    for (const slug of SLUGS) articles.push(await readArticle(page, base, slug));

    const draft = join(temp, 'pass-1.pdf');
    await render(page, state, base, compose(issue, articles, model, { withMarkers: true }), draft);
    const targets = ['editorial', ...SLUGS.map((_, i) => `a${pad(i + 1)}`), 'observations'];
    const first = findPages(draft, targets);

    const fallbacks = await render(page, state, base, compose(issue, articles, model, { pages: first.found }), OUTPUT);
    const final = execFileSync('pdfinfo', [OUTPUT], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1];
    if (Number(final) !== first.total) throw new Error(`Page count changed between passes: ${first.total} → ${final}`);
    console.log(`Wrote ${OUTPUT}`);
    console.log(`${final} pages · ${(statSync(OUTPUT).size / 1024 / 1024).toFixed(2)} MB`);
    console.log('Contents:', Object.entries(first.found).map(([name, number]) => `${name} ${number}`).join(', '));
    if (fallbacks.length) console.log(`Drawn with a system font (not in EB Garamond/Manrope): ${fallbacks.join(' ')}`);
  } finally {
    await browser.close();
    server.close();
    rmSync(temp, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
