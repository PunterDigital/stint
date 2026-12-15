// Draws every app icon from the mark in AppLogoIcon.vue: `node scripts/icons.mjs`.
// Needs Playwright's Chromium (npx playwright install chromium). The results are
// committed, so this only runs again when the mark or its colour changes.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const COBALT = '#2b48e0';

/** @param {{ radius: number, scale: number }} shape radius of the tile and size of the mark in it */
function icon({ radius, scale }) {
    const offset = (32 - 32 * scale) / 2;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="${radius}" fill="${COBALT}" />
    <g fill="#fff" transform="translate(${offset} ${offset}) scale(${scale})">
        <rect x="2" y="14.5" width="28" height="3" rx="1.5" opacity=".5" />
        <rect x="9" y="9" width="13" height="14" rx="4" />
    </g>
</svg>
`;
}

const tile = icon({ radius: 7.5, scale: 0.8 });
// Phones cut their own shape out of these, so the colour runs to the edge. A maskable
// icon may lose everything outside the middle 80%.
const square = icon({ radius: 0, scale: 0.75 });
const maskable = icon({ radius: 0, scale: 0.62 });

const browser = await chromium.launch();
const page = await browser.newPage();

async function png(svg, size) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
        `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );

    return page.screenshot({ omitBackground: true });
}

/** An .ico file is a small header per size followed by the PNGs. */
function ico(images) {
    const header = Buffer.alloc(6 + images.length * 16);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    let offset = header.length;

    images.forEach(({ size, data }, i) => {
        const at = 6 + i * 16;
        header.writeUInt8(size, at);
        header.writeUInt8(size, at + 1);
        header.writeUInt16LE(1, at + 4);
        header.writeUInt16LE(32, at + 6);
        header.writeUInt32LE(data.length, at + 8);
        header.writeUInt32LE(offset, at + 12);
        offset += data.length;
    });

    return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

writeFileSync(join(out, 'favicon.svg'), tile);
writeFileSync(join(out, 'icon-192.png'), await png(tile, 192));
writeFileSync(join(out, 'icon-512.png'), await png(tile, 512));
writeFileSync(join(out, 'icon-maskable-512.png'), await png(maskable, 512));
writeFileSync(join(out, 'apple-touch-icon.png'), await png(square, 180));

const sizes = [];

for (const size of [16, 32, 48]) {
    sizes.push({ size, data: await png(tile, size) });
}

writeFileSync(join(out, 'favicon.ico'), ico(sizes));

await browser.close();
