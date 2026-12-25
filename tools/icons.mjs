// Draws the app icons. Run `npm run icons` after changing the artwork below.
import sharp from 'sharp';

const SIZE = 512;
const OUT = 'public/icons';

const art = `
  <g stroke="#f2b84b" fill="none" stroke-linecap="round">
    <path d="M214 270H378" stroke-width="30"/>
    <circle cx="420" cy="270" r="38" stroke-width="24"/>
  </g>
  <circle cx="262" cy="203" r="52" fill="#57c7e3"/>
  <circle cx="366" cy="203" r="52" fill="#7ed08a"/>
  <circle cx="314" cy="113" r="52" fill="#ff6b5e"/>
  <g stroke="#2f5a66" stroke-width="18" stroke-linecap="round">
    <path d="M98 172V262"/><path d="M134 132V252"/><path d="M170 172V262"/>
  </g>
  <circle cx="134" cy="330" r="52" fill="#ff6b5e"/>
  <path d="M66 408L84 462H184L202 408" stroke="#fff4e0" stroke-width="24" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

/** `artScale` shrinks the artwork towards the middle; `radius` rounds the corners. */
function svg({ artScale, radius }) {
  const shift = (SIZE * (1 - artScale)) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
    <rect width="${SIZE}" height="${SIZE}" rx="${radius}" fill="#17343d"/>
    <g transform="translate(${shift} ${shift}) scale(${artScale})">${art}</g>
  </svg>`);
}

const rounded = svg({ artScale: 0.92, radius: 112 });
// Android crops maskable icons to its own shape; only the middle 80% is sure to show.
const maskable = svg({ artScale: 0.68, radius: 0 });
// iOS rounds the corners itself.
const square = svg({ artScale: 0.88, radius: 0 });

await Promise.all([
  sharp(rounded).resize(192).png().toFile(`${OUT}/icon-192.png`),
  sharp(rounded).png().toFile(`${OUT}/icon-512.png`),
  sharp(maskable).png().toFile(`${OUT}/maskable-512.png`),
  sharp(square).resize(180).png().toFile(`${OUT}/apple-touch-180.png`),
]);
