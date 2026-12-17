// Ornament library for the interface: gilt-iron frames, dividers, crests, orb and slot settings, the title sigil.
// Everything is original vector art written here as SVG and handed to CSS as data URIs (no image files).
// installArt() publishes each piece as a CSS custom property (--a-*) and bakes two runtime textures (--t-*).
import { makeNoise, mulberry32 } from './util.js';

// ---------- shared paint ----------
const GOLD = [['0', '#f1dfaa'], ['.22', '#c9a564'], ['.48', '#7c5a29'], ['.7', '#b99350'], ['1', '#402b11']];
const lin = (id, stops, x2 = 1, y2 = 1, x1 = 0, y1 = 0) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;
const au = (id = 'au', x2 = 1, y2 = 1) => lin(id, GOLD, x2, y2);
const iron = (id = 'fe') => lin(id, [['0', '#352e29'], ['.45', '#1e1917'], ['1', '#0e0b0a']], 0, 1);
const gemG = (id, c, deep = '#1a0002', hi = '#ffe6da') => `<radialGradient id="${id}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${hi}"/><stop offset=".2" stop-color="${c}"/><stop offset=".62" stop-color="${shade(c, 0.42)}"/><stop offset="1" stop-color="${deep}"/></radialGradient>`;
// metal emboss: light from the upper left, a hard drop shadow underneath
const emb = (id = 'emb', k = 0.45, blur = 0.7, surf = 2) => `<filter id="${id}" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceAlpha" stdDeviation="${blur}" result="b"/>
  <feSpecularLighting in="b" surfaceScale="${surf}" specularConstant=".8" specularExponent="18" lighting-color="#fff1cc" result="s"><feDistantLight azimuth="225" elevation="44"/></feSpecularLighting>
  <feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
  <feComposite in="SourceGraphic" in2="s2" operator="arithmetic" k1="0" k2="1" k3="${k}" k4="0" result="lit"/>
  <feDropShadow in="lit" dx=".5" dy="1.3" stdDeviation="1" flood-color="#000" flood-opacity=".9"/>
</filter>`;
const svg = (w, h, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${extra}>${body}</svg>`;
export const dataUrl = (s) => `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}")`;
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0');
  return '#' + f(r) + f(g) + f(b);
}
// four mirrored copies of a corner group drawn in the top-left
const corners = (id, w, h) => `<use href="#${id}"/><use href="#${id}" transform="translate(${w} 0) scale(-1 1)"/><use href="#${id}" transform="translate(0 ${h}) scale(1 -1)"/><use href="#${id}" transform="translate(${w} ${h}) scale(-1 -1)"/>`;

// ---------- the claw corner: iron plate, three gilt talons pointing inward, a socketed gem ----------
const clawCorner = (gem = 'gm') => `
  <path d="M1 1H52L45 10C33 11 23 13 18 18C13 23 11 33 10 45L1 52Z" fill="url(#fe)" stroke="url(#au)" stroke-width="1.3"/>
  <path d="M45 10C33 11 23 13 18 18C13 23 11 33 10 45" fill="none" stroke="#ecd49a" stroke-opacity=".45" stroke-width=".6" transform="translate(.8 .8)"/>
  <path d="M17 17C24 20 30 25 38 38C25 30 20 24 17 17Z" fill="url(#au)"/>
  <path d="M19 18C27 17 33 19 39 24.5C31 23.5 25 22 19 18Z" fill="url(#au)"/>
  <path d="M18 19C17 27 19 33 24.5 39C23.5 31 22 25 18 19Z" fill="url(#au)"/>
  <path d="M52 1C58 1 62 4 61 8C60 11 56 11 56 8" fill="none" stroke="url(#au)" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M1 52C1 58 4 62 8 61C11 60 11 56 8 56" fill="none" stroke="url(#au)" stroke-width="1.6" stroke-linecap="round"/>
  <circle cx="9.5" cy="9.5" r="7.2" fill="url(#fe)" stroke="url(#au)" stroke-width="1.6"/>
  <circle cx="9.5" cy="9.5" r="4.4" fill="url(#${gem})"/>
  <circle cx="8.1" cy="7.9" r="1.2" fill="#fff" fill-opacity=".8"/>`;

// Major panel: 200x200, slice 60. Thick iron band between gilt rules, an ember hairline, claw corners.
export const frameMajor = (gem = '#d8281c') => svg(200, 200, `<defs>${au()}${au('auv', 0, 1)}${iron()}${gemG('gm', gem)}${emb()}<g id="c">${clawCorner()}</g></defs>
  <path fill-rule="evenodd" fill="url(#fe)" d="M1 1H199V199H1Z M10 10V190H190V10Z"/>
  <path fill="none" stroke="url(#au)" stroke-width="1.4" d="M1.2 1.2H198.8V198.8H1.2Z"/>
  <path fill="none" stroke="url(#auv)" stroke-width="1.4" d="M10 10H190V190H10Z"/>
  <path fill="none" stroke="#9a2216" stroke-opacity=".55" stroke-width=".8" d="M12.6 12.6H187.4V187.4H12.6Z"/>
  <path fill="none" stroke="#7a5a30" stroke-opacity=".55" stroke-width=".7" d="M15 15H185V185H15Z"/>
  <path fill="none" stroke="#6a5a4c" stroke-opacity=".5" stroke-width=".7" d="M3 197V3H197"/>
  <g filter="url(#emb)">${corners('c', 200, 200)}</g>`);

// Slim frame for cards and dialogs inside dialogs: 160x160, slice 44.
export const frameSlim = (gem = '#d8281c', bright = false) => svg(160, 160, `<defs>${au()}${au('auv', 0, 1)}${iron()}${gemG('gm', gem)}${emb('emb', bright ? 0.7 : 0.45)}<g id="c"><g transform="scale(.74)">${clawCorner()}</g></g></defs>
  <path fill-rule="evenodd" fill="url(#fe)" d="M1 1H159V159H1Z M7 7V153H153V7Z"/>
  <path fill="none" stroke="url(#au)" stroke-width="1.3" d="M1.1 1.1H158.9V158.9H1.1Z"/>
  <path fill="none" stroke="url(#auv)" stroke-width="1.2" d="M7 7H153V153H7Z"/>
  <path fill="none" stroke="${bright ? '#f0d69a' : '#6e5230'}" stroke-opacity=".6" stroke-width=".7" d="M10 10H150V150H10Z"/>
  <g filter="url(#emb)">${corners('c', 160, 160)}</g>`);

// Plate for list rows and tablets: 96x96, slice 18. Dim gilt rules with diamond corners.
export const plate = (on = false) => svg(96, 96, `<defs>${au()}${au('auv', 0, 1)}</defs>
  <rect x=".75" y=".75" width="94.5" height="94.5" fill="none" stroke="${on ? '#b8924f' : '#4f3b22'}" stroke-width="1.5"/>
  <rect x="3.6" y="3.6" width="88.8" height="88.8" fill="none" stroke="url(#auv)" stroke-width=".9" stroke-opacity="${on ? 1 : 0.55}"/>
  ${[[6, 6], [90, 6], [6, 90], [90, 90]].map(([x, y]) => `<path d="M${x} ${y - 5}L${x + 5} ${y}L${x} ${y + 5}L${x - 5} ${y}Z" fill="url(#au)" stroke="#1a1208" stroke-width=".6"/>`).join('')}
  ${on ? '<rect x="6.5" y="6.5" width="83" height="83" fill="none" stroke="#f3d79a" stroke-opacity=".25" stroke-width="2"/>' : ''}`);

// Button frame: 100x40, slice 12. Double gilt rule with corner diamonds.
export const btnFrame = (tone = 'gold') => {
  const o = tone === 'gold' ? '#c9a35e' : tone === 'iron' ? '#6b5434' : '#b2402c';
  return svg(100, 40, `<defs>${au()}${au('auv', 0, 1)}</defs>
  <rect x=".8" y=".8" width="98.4" height="38.4" fill="none" stroke="url(#au)" stroke-width="1.6"/>
  <rect x="4.2" y="4.2" width="91.6" height="31.6" fill="none" stroke="${o}" stroke-opacity=".7" stroke-width=".8"/>
  ${[[4.2, 4.2], [95.8, 4.2], [4.2, 35.8], [95.8, 35.8]].map(([x, y]) => `<path d="M${x} ${y - 3.4}L${x + 3.4} ${y}L${x} ${y + 3.4}L${x - 3.4} ${y}Z" fill="url(#au)" stroke="#120c06" stroke-width=".5"/>`).join('')}`);
};

// End cap for buttons: a gilt spearhead with two thorns, pointing left. Mirrored in CSS for the right side.
export const btnCap = () => svg(30, 40, `<defs>${au()}${emb('emb', 0.5, 0.6, 1.6)}</defs><g filter="url(#emb)">
  <path d="M2 20L14 13L22 20L14 27Z" fill="url(#au)"/>
  <path d="M14 13C18 9 23 8 28 9C24 11 21 13 19 16Z" fill="url(#au)"/>
  <path d="M14 27C18 31 23 32 28 31C24 29 21 27 19 24Z" fill="url(#au)"/>
  <path d="M8 20L14 16.5L18 20L14 23.5Z" fill="#7a0c0c"/><path d="M10 19.4L14 17.3L15.2 18.6Z" fill="#ff9a80" fill-opacity=".7"/></g>`);

// Horizontal divider with a central socketed gem: 400x24.
export const divider = (gem = '#d8281c') => svg(400, 24, `<defs>${au()}${gemG('gm', gem)}
  ${lin('fl', [['0', '#c9a35e', 0], ['.35', '#c9a35e', 0.9], ['1', '#e9d29a', 1]], 1, 0)}${lin('fr', [['0', '#e9d29a', 1], ['.65', '#c9a35e', 0.9], ['1', '#c9a35e', 0]], 1, 0)}${emb('emb', 0.5, 0.6, 1.5)}</defs>
  <path d="M8 12H176" stroke="url(#fl)" stroke-width="1.3"/><path d="M60 9.2H172M60 14.8H172" stroke="url(#fl)" stroke-width=".6" opacity=".8"/>
  <path d="M224 12H392" stroke="url(#fr)" stroke-width="1.3"/><path d="M228 9.2H340M228 14.8H340" stroke="url(#fr)" stroke-width=".6" opacity=".8"/>
  <g filter="url(#emb)">
   <path d="M176 12C180 6 186 5 189 8C186 8 184 10 184 12C184 14 186 16 189 16C186 19 180 18 176 12Z" fill="url(#au)"/>
   <path d="M224 12C220 6 214 5 211 8C214 8 216 10 216 12C216 14 214 16 211 16C214 19 220 18 224 12Z" fill="url(#au)"/>
   <path d="M200 1.5L210.5 12L200 22.5L189.5 12Z" fill="url(#au)"/>
   <path d="M200 5.5L206.5 12L200 18.5L193.5 12Z" fill="url(#gm)"/>
   <path d="M168 12L172 9L176 12L172 15Z M232 12L228 9L224 12L228 15Z" fill="url(#au)"/>
  </g><path d="M198 8.5L201.2 9.8L198.6 11.2Z" fill="#fff" fill-opacity=".75"/>`);

// Heading flourish, drawn to the LEFT of a title (mirrored for the right): 150x30.
export const flourish = () => svg(150, 30, `<defs>${au()}${lin('fl', [['0', '#c9a35e', 0], ['.45', '#c9a35e', 0.8], ['1', '#efd9a0', 1]], 1, 0)}${emb('emb', 0.5, 0.55, 1.4)}</defs>
  <path d="M2 15H100" stroke="url(#fl)" stroke-width="1.1"/>
  <g filter="url(#emb)">
   <path d="M134 15C122 5 104 4 88 10C102 8.5 118 9.5 134 15Z" fill="url(#au)"/>
   <path d="M134 15C122 25 104 26 88 20C102 21.5 118 20.5 134 15Z" fill="url(#au)"/>
   <path d="M98 15C104 12.5 112 12.5 120 15C112 17.5 104 17.5 98 15Z" fill="url(#au)"/>
   <path d="M136 15L141.5 10L147 15L141.5 20Z" fill="url(#au)"/>
   <path d="M80 15L84 12L88 15L84 18Z" fill="url(#au)"/>
  </g>`);

// Crest for the top edge of a dialog: twin wing scrolls around a pointed shield with a dragon's eye. 200x64.
export const crest = (gem = '#e0301c') => svg(200, 64, `<defs>${au()}${iron()}${gemG('gm', gem, '#200000', '#fff0c0')}${emb('emb', 0.5, 0.8, 2)}</defs><g filter="url(#emb)">
  <path d="M100 40C80 40 66 30 44 31C30 32 18 38 6 46C16 34 30 24 46 22C66 20 82 28 100 28Z" fill="url(#au)"/>
  <path d="M100 40C120 40 134 30 156 31C170 32 182 38 194 46C184 34 170 24 154 22C134 20 118 28 100 28Z" fill="url(#au)"/>
  <path d="M60 30C52 27 44 27 36 30C42 25 52 23 60 26Z M140 30C148 27 156 27 164 30C158 25 148 23 140 26Z" fill="#1a1310" opacity=".55"/>
  <path d="M100 4L118 18L114 44L100 60L86 44L82 18Z" fill="url(#fe)" stroke="url(#au)" stroke-width="2"/>
  <path d="M100 11L111 20L108.5 41L100 51L91.5 41L89 20Z" fill="none" stroke="#e6c98a" stroke-opacity=".5" stroke-width=".8"/>
  <path d="M100 18C108 24 108 36 100 42C92 36 92 24 100 18Z" fill="url(#gm)"/>
  <path d="M100 21C102 26 102 34 100 39C98 34 98 26 100 21Z" fill="#1a0400"/>
  </g><circle cx="97.5" cy="24" r="1.3" fill="#fff" fill-opacity=".8"/>`);

// Heart orb setting: 240x240, glass opening r=86 centred at (120,116).
// orbRing draws under the XP channel (r=104), orbClaws over it: talons grip the glass from both sides.
const OC = 120, OCY = 116;
export const orbRing = (gem = '#d8281c') => {
  const studs = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2 + Math.PI / 16; return `<circle cx="${(OC + Math.cos(a) * 93).toFixed(1)}" cy="${(OCY + Math.sin(a) * 93).toFixed(1)}" r="1.7" fill="url(#au)"/>`; }).join('');
  return svg(240, 240, `<defs>${au()}${au('auv', 0, 1)}${iron()}${emb('emb', 0.5, 0.9, 2.4)}</defs>
  <path fill-rule="evenodd" fill="url(#fe)" d="M${OC - 111} ${OCY}a111 111 0 1 0 222 0a111 111 0 1 0 -222 0Z M${OC - 86} ${OCY}a86 86 0 1 1 172 0a86 86 0 1 1 -172 0Z"/>
  <path fill-rule="evenodd" fill="#050303" d="M${OC - 108} ${OCY}a108 108 0 1 0 216 0a108 108 0 1 0 -216 0Z M${OC - 100} ${OCY}a100 100 0 1 1 200 0a100 100 0 1 1 -200 0Z"/>
  <g filter="url(#emb)">
   <circle cx="${OC}" cy="${OCY}" r="110" fill="none" stroke="url(#au)" stroke-width="1.6"/>
   <circle cx="${OC}" cy="${OCY}" r="99.5" fill="none" stroke="url(#au)" stroke-width="1.8"/>
   <circle cx="${OC}" cy="${OCY}" r="87" fill="none" stroke="url(#auv)" stroke-width="3"/>
   ${studs}
  </g>`);
};
export const orbClaws = (gem = '#d8281c') => {
  const talon = `<path d="M${OC + 104} ${OCY - 16}C${OC + 122} ${OCY - 6} ${OC + 120} ${OCY + 14} ${OC + 100} ${OCY + 21}C${OC + 88} ${OCY + 25} ${OC + 78} ${OCY + 20} ${OC + 70} ${OCY + 8}C${OC + 80} ${OCY + 12} ${OC + 90} ${OCY + 10} ${OC + 95} ${OCY + 2}C${OC + 99} ${OCY - 4} ${OC + 100} ${OCY - 10} ${OC + 104} ${OCY - 16}Z" fill="url(#au)"/>
    <path d="M${OC + 106} ${OCY - 10}C${OC + 113} ${OCY - 3} ${OC + 110} ${OCY + 9} ${OC + 100} ${OCY + 14}" fill="none" stroke="#2a1a08" stroke-width="1.1" stroke-opacity=".55"/>
    <path d="M${OC + 109} ${OCY - 14}L${OC + 116} ${OCY - 20}L${OC + 112} ${OCY - 8}Z" fill="url(#au)"/>`;
  const side = (deg) => `<g transform="rotate(${deg} ${OC} ${OCY})">${talon}</g>`;
  return svg(240, 240, `<defs>${au()}${iron()}${gemG('gm', gem)}${emb('emb', 0.55, 0.9, 2.4)}</defs>
  <g filter="url(#emb)">
   ${side(28)}<g transform="translate(240 0) scale(-1 1)">${side(28)}</g>
   <path d="M${OC - 16} ${OCY - 104}L${OC} ${OCY - 122}L${OC + 16} ${OCY - 104}L${OC} ${OCY - 96}Z" fill="url(#fe)" stroke="url(#au)" stroke-width="1.8"/>
   <path d="M${OC} ${OCY - 116}L${OC + 6} ${OCY - 106}L${OC} ${OCY - 100}L${OC - 6} ${OCY - 106}Z" fill="url(#gm)"/>
   <path d="M${OC - 18} ${OCY - 103}C${OC - 30} ${OCY - 112} ${OC - 40} ${OCY - 112} ${OC - 50} ${OCY - 106}C${OC - 40} ${OCY - 108} ${OC - 30} ${OCY - 106} ${OC - 22} ${OCY - 99}Z M${OC + 18} ${OCY - 103}C${OC + 30} ${OCY - 112} ${OC + 40} ${OCY - 112} ${OC + 50} ${OCY - 106}C${OC + 40} ${OCY - 108} ${OC + 30} ${OCY - 106} ${OC + 22} ${OCY - 99}Z" fill="url(#au)"/>
   <path d="M${OC - 32} ${OCY + 100}C${OC - 18} ${OCY + 110} ${OC - 10} ${OCY + 112} ${OC} ${OCY + 108}C${OC + 10} ${OCY + 112} ${OC + 18} ${OCY + 110} ${OC + 32} ${OCY + 100}L${OC + 22} ${OCY + 120}L${OC} ${OCY + 124}L${OC - 22} ${OCY + 120}Z" fill="url(#fe)" stroke="url(#au)" stroke-width="2"/>
  </g>`);
};

// Desktop ability slot: 80x80 chamfered square with gilt rules and corner gems.
export const slotFrame = (gem = '#d8281c') => svg(80, 80, `<defs>${au()}${au('auv', 0, 1)}${iron()}${gemG('gm', gem)}${emb('emb', 0.5, 0.6, 1.6)}</defs>
  <path fill-rule="evenodd" fill="url(#fe)" d="M11 1H69L79 11V69L69 79H11L1 69V11Z M13.5 7H66.5L73 13.5V66.5L66.5 73H13.5L7 66.5V13.5Z"/>
  <g filter="url(#emb)">
   <path d="M11 1H69L79 11V69L69 79H11L1 69V11Z" fill="none" stroke="url(#au)" stroke-width="1.8"/>
   <path d="M13.5 7H66.5L73 13.5V66.5L66.5 73H13.5L7 66.5V13.5Z" fill="none" stroke="url(#auv)" stroke-width="1.2"/>
   ${[[6, 6], [74, 6], [6, 74], [74, 74]].map(([x, y]) => `<path d="M${x} ${y - 4.5}L${x + 4.5} ${y}L${x} ${y + 4.5}L${x - 4.5} ${y}Z" fill="url(#au)"/><circle cx="${x}" cy="${y}" r="2" fill="url(#gm)"/>`).join('')}
   <path d="M34 1.5L40 5.5L46 1.5M34 78.5L40 74.5L46 78.5M1.5 34L5.5 40L1.5 46M78.5 34L74.5 40L78.5 46" fill="none" stroke="url(#au)" stroke-width="1.4"/>
  </g>`);

// Touch medallion ring: 140x140, opening r=56.
export const medal = () => {
  const c = 70, studs = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<circle cx="${(c + Math.cos(a) * 62).toFixed(1)}" cy="${(c + Math.sin(a) * 62).toFixed(1)}" r="1.9" fill="url(#au)"/>`; }).join('');
  const pts = [0, 90, 180, 270].map((d) => `<g transform="rotate(${d} ${c} ${c})"><path d="M${c} 1L${c + 5} 7L${c} 11L${c - 5} 7Z" fill="url(#au)"/></g>`).join('');
  return svg(140, 140, `<defs>${au()}${au('auv', 0, 1)}${iron()}${emb('emb', 0.55, 0.7, 2)}</defs>
  <path fill-rule="evenodd" fill="url(#fe)" d="M2 70a68 68 0 1 0 136 0a68 68 0 1 0 -136 0Z M14 70a56 56 0 1 1 112 0a56 56 0 1 1 -112 0Z"/>
  <g filter="url(#emb)"><circle cx="${c}" cy="${c}" r="67.5" fill="none" stroke="url(#au)" stroke-width="1.8"/><circle cx="${c}" cy="${c}" r="56.5" fill="none" stroke="url(#auv)" stroke-width="2.4"/>${studs}${pts}</g>`);
};

// Boss bar frame: 9-slice 400x44 (slice 14 top/bottom, 64 sides). Horned end caps; the channel is open.
export const bossFrame = () => {
  const capL = `<path d="M62 8H40C30 8 22 4 12 0C16 6 18 10 18 14C10 14 4 18 0 22C4 26 10 30 18 30C18 34 16 38 12 44C22 40 30 36 40 36H62Z" fill="url(#fe)" stroke="url(#au)" stroke-width="1.4"/>
   <circle cx="46" cy="22" r="8.5" fill="url(#fe)" stroke="url(#au)" stroke-width="1.6"/><circle cx="46" cy="22" r="5" fill="url(#gm)"/><circle cx="44.4" cy="20.3" r="1.3" fill="#fff" fill-opacity=".8"/>
   <path d="M30 22L35 18L38 22L35 26Z" fill="url(#au)"/>`;
  return svg(400, 44, `<defs>${au()}${au('auv', 0, 1)}${iron()}${gemG('gm', '#ffb030', '#2a1000', '#fff6d0')}${emb('emb', 0.5, 0.7, 2)}<g id="cap">${capL}</g></defs>
  <path fill-rule="evenodd" fill="url(#fe)" d="M56 6H344V38H56Z M60 12V32H340V12Z"/>
  <path d="M56 6.6H344M56 37.4H344" stroke="url(#auv)" stroke-width="1.3"/><path d="M60 11.6H340M60 32.4H340" stroke="#c9a35e" stroke-opacity=".75" stroke-width=".9"/>
  <g filter="url(#emb)"><use href="#cap"/><use href="#cap" transform="translate(400 0) scale(-1 1)"/></g>`);
};

// A small horned skull for the boss bar's centre crest: 120x56.
export const bossCrest = () => svg(120, 56, `<defs>${au()}${iron()}${gemG('gm', '#ffb030', '#2a1000', '#fff6d0')}${emb('emb', 0.55, 0.8, 2.2)}</defs><g filter="url(#emb)">
  <path d="M60 50C44 50 30 44 26 36C34 38 42 38 48 34C40 32 34 24 34 16C38 22 44 26 50 26L60 4L70 26C76 26 82 22 86 16C86 24 80 32 72 34C78 38 86 38 94 36C90 44 76 50 60 50Z" fill="url(#fe)" stroke="url(#au)" stroke-width="1.8"/>
  <path d="M26 36C14 34 6 24 2 10C10 20 18 26 30 28Z M94 36C106 34 114 24 118 10C110 20 102 26 90 28Z" fill="url(#au)"/>
  <path d="M60 18L66 30L60 42L54 30Z" fill="url(#gm)"/></g><path d="M58.6 24L61 26.6L58.8 28Z" fill="#fff" fill-opacity=".8"/>`);

// Title sigil: a blood moon behind spread dragon wings, a slit-pupilled eye at its heart. 320x260.
export const sigil = () => {
  const wing = `<path d="M160 118C140 104 112 84 84 70C70 63 52 58 30 60C46 64 58 70 66 78C48 76 30 80 12 92C30 90 46 92 58 98C42 102 28 112 18 128C32 120 48 116 62 118C50 126 42 138 38 154C50 142 64 134 78 132C72 142 70 152 72 166C80 152 92 142 106 138C108 150 114 160 124 168C124 154 128 142 138 132C144 142 152 148 160 150Z" fill="url(#fw)" stroke="url(#au)" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M160 118L66 78M160 122L58 98M160 126L62 118M160 132L78 132M160 138L106 138" stroke="url(#au)" stroke-width="1.3" stroke-opacity=".75" fill="none"/>`;
  const thorns = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, r0 = 70, r1 = i % 2 ? 78 : 84, w = 0.07; const p = (r, aa) => `${(160 + Math.cos(aa) * r).toFixed(1)} ${(122 + Math.sin(aa) * r).toFixed(1)}`; return `<path d="M${p(r0, a - w)}L${p(r1, a)}L${p(r0, a + w)}Z" fill="url(#au)"/>`; }).join('');
  return svg(320, 260, `<defs>${au()}${au('auv', 0, 1)}${iron()}
    ${lin('fw', [['0', '#2a1f1c'], ['.6', '#140e0d'], ['1', '#0a0606']], 0, 1)}
    <radialGradient id="moon" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#ff7a4a"/><stop offset=".35" stop-color="#c41c18"/><stop offset=".75" stop-color="#5a0608"/><stop offset="1" stop-color="#1a0002"/></radialGradient>
    <radialGradient id="iris" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#fff2b0"/><stop offset=".35" stop-color="#ffb030"/><stop offset=".75" stop-color="#d0500c"/><stop offset="1" stop-color="#4a0c00"/></radialGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
    ${emb('emb', 0.5, 1, 2.6)}</defs>
   <circle cx="160" cy="122" r="80" fill="#ff3a1a" opacity=".45" filter="url(#glow)"/>
   <g filter="url(#emb)">${wing}<g transform="translate(320 0) scale(-1 1)">${wing}</g></g>
   <circle cx="160" cy="122" r="68" fill="url(#moon)"/>
   <g opacity=".1" fill="#000"><circle cx="138" cy="104" r="9"/><circle cx="182" cy="140" r="12"/><circle cx="176" cy="96" r="5"/><circle cx="140" cy="150" r="6"/></g>
   <g filter="url(#emb)">${thorns}<circle cx="160" cy="122" r="70" fill="none" stroke="url(#au)" stroke-width="3"/>
    <path d="M110 122C126 98 194 98 210 122C194 146 126 146 110 122Z" fill="url(#iris)" stroke="url(#au)" stroke-width="2.4"/>
    <path d="M160 100C167 110 167 134 160 144C153 134 153 110 160 100Z" fill="#120200"/>
    <path d="M138 38L148 60L160 46L172 60L182 38L176 66H144Z" fill="url(#au)"/>
   </g>
   <path d="M150 112C152 108 156 106 158 106" stroke="#fff" stroke-opacity=".7" stroke-width="2" fill="none" stroke-linecap="round"/>`);
};

// Pointer for menus on desktop: a gilt talon. 32x32, hotspot (3,2).
export const cursor = () => svg(32, 32, `<defs>${au()}</defs><path d="M3 2L25 14L16 16.5L22 27L18 29L12.5 18.5L6 24Z" fill="url(#au)" stroke="#120a04" stroke-width="1.4" stroke-linejoin="round"/><path d="M5.5 5.5L19 13" stroke="#fff3c8" stroke-opacity=".7" stroke-width="1"/>`);

// Card back for the level-up deal: 9-slice is not needed; drawn at card ratio 200x290.
export const cardBack = () => {
  const lat = Array.from({ length: 12 }, (_, i) => `<path d="M${-60 + i * 30} 0L${60 + i * 30} 290M${260 - i * 30} 0L${140 - i * 30} 290" stroke="#c9a35e" stroke-opacity=".07" stroke-width="1"/>`).join('');
  return svg(200, 290, `<defs>${au()}${iron()}${gemG('gm', '#d8281c')}<radialGradient id="bg" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#2a1210"/><stop offset="1" stop-color="#0a0606"/></radialGradient>${emb('emb', 0.5, 0.8, 2)}</defs>
  <rect width="200" height="290" fill="url(#bg)"/>${lat}
  <g filter="url(#emb)"><path d="M100 98L126 145L100 192L74 145Z" fill="url(#fe)" stroke="url(#au)" stroke-width="2"/><path d="M100 118L114 145L100 172L86 145Z" fill="url(#gm)"/>
  <circle cx="100" cy="145" r="44" fill="none" stroke="url(#au)" stroke-width="1.4" stroke-dasharray="2 5"/></g>`);
};

// ---------- runtime textures ----------
function texCanvas(size, fn) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); const im = g.createImageData(size, size); fn(im.data, size); g.putImageData(im, 0, 0); return c; }
// mottled blackened iron with faint scratches, tileable
function ironTex() {
  const N = makeNoise(31), S = 192, R = mulberry32(5);
  const c = texCanvas(S, (d, s) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const u = x / s, v = y / s, tw = (f) => { // tileable fbm by blending four samples
        const a = N.fbm(u * f, v * f, 4), b = N.fbm((u - 1) * f, v * f, 4), cc = N.fbm(u * f, (v - 1) * f, 4), dd = N.fbm((u - 1) * f, (v - 1) * f, 4);
        return (a * (1 - u) + b * u) * (1 - v) + (cc * (1 - u) + dd * u) * v; };
      const n = tw(5) * 0.7 + tw(17) * 0.3, k = (x + y * s) * 4, l = 14 + n * 30;
      d[k] = l * 1.06; d[k + 1] = l * 0.92; d[k + 2] = l * 0.86; d[k + 3] = 255;
    }
  });
  const g = c.getContext('2d'); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) { const x = R() * S, y = R() * S, a = R() * Math.PI, l = 6 + R() * 26; g.strokeStyle = `rgba(150,130,110,${0.025 + R() * 0.05})`; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  return c.toDataURL('image/png');
}
// fine film grain for panels, mostly transparent
function grainTex() {
  const R = mulberry32(9);
  const c = texCanvas(128, (d, s) => { for (let i = 0; i < s * s; i++) { const v = R(); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v > 0.5 ? 255 : 0; d[i * 4 + 3] = Math.abs(v - 0.5) * 34; } });
  return c.toDataURL('image/png');
}
// overlapping dragon scales, dark, tileable: 48x40 cell
function scaleTex() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 80; const g = c.getContext('2d');
  for (let row = -1; row < 3; row++) for (let col = -1; col < 3; col++) {
    const x = col * 48 + (row % 2 ? 24 : 0), y = row * 40;
    const gr = g.createRadialGradient(x + 24, y + 10, 2, x + 24, y + 18, 30); gr.addColorStop(0, 'rgba(70,50,40,.55)'); gr.addColorStop(1, 'rgba(0,0,0,.0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x, y + 20); g.quadraticCurveTo(x + 24, y + 62, x + 48, y + 20); g.quadraticCurveTo(x + 24, y + 30, x, y + 20); g.fill();
    g.strokeStyle = 'rgba(201,163,94,.10)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + 20); g.quadraticCurveTo(x + 24, y + 62, x + 48, y + 20); g.stroke();
  }
  return c.toDataURL('image/png');
}

// liquid surface for the orbs: one period per tile, the fill matches the top of the liquid
export const wave = (fill, rim) => svg(120, 24, `<path d="M0 12C15 6 45 6 60 12S105 18 120 12V24H0Z" fill="${fill}"/><path d="M0 12C15 6 45 6 60 12S105 18 120 12" fill="none" stroke="${rim}" stroke-opacity=".75" stroke-width="1.6"/>`, ' preserveAspectRatio="none"');

const CAT_GEMS = { body: '#e02a24', power: '#ffb428', weapon: '#a46cff', rare: '#ff6a1c' };
export function installArt() {
  const r = document.documentElement.style, set = (k, v) => r.setProperty(k, v);
  try {
    set('--a-frame', dataUrl(frameMajor()));
    set('--a-slim', dataUrl(frameSlim()));
    for (const [k, c] of Object.entries(CAT_GEMS)) { set(`--a-card-${k}`, dataUrl(frameSlim(c))); set(`--a-cardh-${k}`, dataUrl(frameSlim(c, true))); }
    set('--a-plate', dataUrl(plate())); set('--a-plate-on', dataUrl(plate(true)));
    set('--a-btn', dataUrl(btnFrame('gold'))); set('--a-btn2', dataUrl(btnFrame('iron'))); set('--a-btn3', dataUrl(btnFrame('blood')));
    set('--a-cap', dataUrl(btnCap()));
    set('--a-div', dataUrl(divider())); set('--a-div-gold', dataUrl(divider('#ffb428'))); set('--a-div-ame', dataUrl(divider('#a46cff')));
    set('--a-flour', dataUrl(flourish()));
    set('--a-crest', dataUrl(crest())); set('--a-crest-gold', dataUrl(crest('#ffb428')));
    set('--a-orb-ring', dataUrl(orbRing())); set('--a-orb-claws', dataUrl(orbClaws())); set('--a-orb-claws-st', dataUrl(orbClaws('#ffb428')));
    set('--a-slot', dataUrl(slotFrame()));
    set('--a-medal', dataUrl(medal()));
    set('--a-boss', dataUrl(bossFrame())); set('--a-boss-crest', dataUrl(bossCrest()));
    set('--a-sigil', dataUrl(sigil()));
    set('--a-cardback', dataUrl(cardBack()));
    set('--a-cursor', dataUrl(cursor()));
    set('--a-wave', dataUrl(wave('#d82a22', '#ff9a80'))); set('--a-wave-st', dataUrl(wave('#ffd27a', '#fff6d8')));
    set('--t-iron', `url(${ironTex()})`); set('--t-grain', `url(${grainTex()})`); set('--t-scale', `url(${scaleTex()})`);
  } catch (e) { console.warn('ui art', e); }
}
