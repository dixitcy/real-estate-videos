import 'server-only';

import sharp from 'sharp';

function escapeXml(value = '') {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildRealEstateOverlaySvg({
  width = 1080,
  height = 1920,
  title = '',
  lines = [],
  badge = null,
  position = 'bottom_left',
} = {}) {
  const cardWidth = Math.round(width * 0.56);
  const cardHeight = Math.round(height * 0.24);
  const marginX = Math.round(width * 0.06);
  const marginY = Math.round(height * 0.06);
  const x = position === 'top_right' ? (width - cardWidth - marginX) : marginX;
  const y = position === 'top_right' ? marginY : (height - cardHeight - marginY);
  const titleText = escapeXml(title);
  const bodyLines = (Array.isArray(lines) ? lines : []).slice(0, 3).map((line) => escapeXml(line));
  const badgeText = badge ? escapeXml(badge) : null;

  return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="cardFill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="rgba(18,24,32,0.92)" />
          <stop offset="100%" stop-color="rgba(44,58,77,0.88)" />
        </linearGradient>
        <linearGradient id="accentFill" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#f2e4bf" />
          <stop offset="100%" stop-color="#d7b46a" />
        </linearGradient>
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="28" stdDeviation="28" flood-color="rgba(9,13,18,0.35)" />
        </filter>
      </defs>
      <rect x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="${Math.round(width * 0.028)}" fill="url(#cardFill)" filter="url(#shadow)" />
      <rect x="${x + Math.round(cardWidth * 0.06)}" y="${y + Math.round(cardHeight * 0.14)}" width="${Math.round(cardWidth * 0.12)}" height="${Math.round(height * 0.0048)}" rx="${Math.round(height * 0.0024)}" fill="url(#accentFill)" />
      ${badgeText ? `
        <rect x="${x + cardWidth - Math.round(cardWidth * 0.28)}" y="${y + Math.round(cardHeight * 0.12)}" width="${Math.round(cardWidth * 0.2)}" height="${Math.round(cardHeight * 0.18)}" rx="${Math.round(height * 0.012)}" fill="rgba(255,255,255,0.12)" />
        <text x="${x + cardWidth - Math.round(cardWidth * 0.18)}" y="${y + Math.round(cardHeight * 0.245)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${Math.round(width * 0.018)}" font-weight="700" fill="#f3e7c9">${badgeText}</text>
      ` : ''}
      <text x="${x + Math.round(cardWidth * 0.06)}" y="${y + Math.round(cardHeight * 0.34)}" font-family="Arial, sans-serif" font-size="${Math.round(width * 0.032)}" font-weight="800" fill="#ffffff">${titleText}</text>
      ${bodyLines.map((line, index) => `
        <text x="${x + Math.round(cardWidth * 0.08)}" y="${y + Math.round(cardHeight * (0.52 + index * 0.16))}" font-family="Arial, sans-serif" font-size="${Math.round(width * 0.021)}" font-weight="500" fill="rgba(255,255,255,0.88)">• ${line}</text>
      `).join('')}
    </svg>
  `;
}

export async function renderRealEstateHyperframesPng(options = {}) {
  const svg = buildRealEstateOverlaySvg(options);
  return sharp(Buffer.from(svg)).png().toBuffer();
}

