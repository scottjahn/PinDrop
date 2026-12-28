// Draws the app icons and the picture on the home screen. Run `npm run icons` after changing the
// artwork below. The colours and the light are those of src/render/art.ts.
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const SIZE = 512;
const OUT = 'public/icons';

const BALLS = {
  red: ['#ffab9e', '#ff6b5e', '#cf3f3a'],
  blue: ['#b4effc', '#57c7e3', '#2a8cab'],
  green: ['#c0f0c4', '#7ed08a', '#459a58'],
};

const gradients = Object.entries(BALLS)
  .map(
    ([name, [light, base, dark]]) => `<radialGradient id="${name}" cx=".44" cy=".43" r=".56" fx=".33" fy=".3">
    <stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${base}"/><stop offset="1" stop-color="${dark}"/>
  </radialGradient>`,
  )
  .join('');

const ball = (x, y, colour, r = 52) => `
  <circle cx="${x}" cy="${y}" r="${r}" fill="url(#${colour})"/>
  <ellipse cx="${x - r * 0.42}" cy="${y - r * 0.5}" rx="${r * 0.27}" ry="${r * 0.15}" fill="#fff" fill-opacity=".85" transform="rotate(-45 ${x - r * 0.42} ${y - r * 0.5})"/>`;

const CUP = 'M52 396L74 462H194L216 396';

const art = `
  <g fill="none" stroke="#000" stroke-opacity=".25" stroke-linecap="round" stroke-linejoin="round" transform="translate(8 14)">
    <path d="M208 270H376" stroke-width="32"/><circle cx="420" cy="270" r="40" stroke-width="25"/>
    <path d="${CUP}" stroke-width="26"/>
  </g>
  ${ball(262, 202, 'blue')}${ball(366, 202, 'green')}${ball(314, 112, 'red')}
  <g fill="none" stroke-linecap="round">
    <path d="M208 270H376" stroke="#f2b84b" stroke-width="32"/>
    <path d="M206 264H372" stroke="#ffe2a0" stroke-width="7"/>
    <circle cx="420" cy="270" r="40" stroke="#f2b84b" stroke-width="25"/>
    <path d="M377 270A43 43 0 0 1 404 230" stroke="#ffe2a0" stroke-width="7"/>
  </g>
  <g stroke="#6097a5" stroke-width="16" stroke-linecap="round">
    <path d="M98 178V250"/><path d="M134 138V240"/><path d="M170 178V250"/>
  </g>
  <path d="${CUP}Z" fill="#f0dfc3" fill-opacity=".14"/>
  ${ball(134, 336, 'red', 56)}
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="${CUP}" stroke="#f0dfc3" stroke-width="26"/>
    <path d="${CUP}" stroke="#fffaf0" stroke-width="6" transform="translate(-4 -6)"/>
  </g>`;

const holes = Array.from({ length: 81 }, (_, i) => {
  const [x, y] = [(i % 9) * 64, Math.floor(i / 9) * 64];
  return `<circle cx="${x}" cy="${y + 2}" r="5" fill="#fff" fill-opacity=".07"/><circle cx="${x}" cy="${y}" r="5" fill="#0b1a1f" fill-opacity=".45"/>`;
}).join('');

/** `artScale` shrinks the artwork towards the middle; `radius` rounds the corners. */
function svg({ artScale, radius }) {
  const shift = (SIZE * (1 - artScale)) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
    <defs>${gradients}
      <linearGradient id="board" x2="0" y2="1"><stop stop-color="#235060"/><stop offset="1" stop-color="#132f38"/></linearGradient>
      <clipPath id="edge"><rect width="${SIZE}" height="${SIZE}" rx="${radius}"/></clipPath>
    </defs>
    <g clip-path="url(#edge)"><rect width="${SIZE}" height="${SIZE}" fill="url(#board)"/>${holes}</g>
    <g transform="translate(${shift} ${shift}) scale(${artScale})">${art}</g>
  </svg>`);
}

const rounded = svg({ artScale: 0.92, radius: 112 });
// Android crops maskable icons to its own shape; only the middle 80% is sure to show.
const maskable = svg({ artScale: 0.68, radius: 0 });
// iOS rounds the corners itself.
const square = svg({ artScale: 0.88, radius: 0 });
const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="30 50 460 440"><defs>${gradients}</defs>${art}</svg>`;

await Promise.all([
  sharp(rounded).resize(192).png().toFile(`${OUT}/icon-192.png`),
  sharp(rounded).png().toFile(`${OUT}/icon-512.png`),
  sharp(maskable).png().toFile(`${OUT}/maskable-512.png`),
  sharp(square).resize(180).png().toFile(`${OUT}/apple-touch-180.png`),
  writeFile(`${OUT}/picture.svg`, `${picture.replaceAll(/\s*\n\s*/g, '')}\n`),
]);
