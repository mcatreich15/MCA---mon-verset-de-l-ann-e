import { MCA_MOTTO, OFFICIAL_MCA_LOGO_URL } from '../constants/mca';
import { PosterTemplate, PosterZoneConfig } from '../types';

export interface PosterRenderData {
  editionTitle: string;
  year: string;
  participantName: string;
  annualTheme: string;
  individualVerse: string;
  verseReference: string;
  verseTranslation: string;
  baseVerseReference: string;
  baseVerseText?: string;
  motto?: string;
  logoUrl?: string;
}

const imageCache = new Map<string, HTMLImageElement>();

function loadImage(src: string): Promise<HTMLImageElement> {
  if (!src) {
    return Promise.reject(new Error('Image source vide'));
  }
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => {
      reject(new Error(`Impossible de charger l'image : ${src}`));
    };
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
      const testLine = `${currentLine} ${words[i]}`;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }
  return lines;
}

function drawFittedTextZone(
  ctx: CanvasRenderingContext2D,
  text: string,
  zone: PosterZoneConfig,
  canvasWidth: number,
  canvasHeight: number,
  maxLines: number,
  lineHeightMultiplier = 1.38
) {
  if (!zone.visible || !text.trim()) return;

  const x = (zone.x / 100) * canvasWidth;
  const y = (zone.y / 100) * canvasHeight;
  const maxWidth = (zone.maxWidth / 100) * canvasWidth;

  let fontSize = zone.fontSize;
  const minFontSize = Math.max(14, Math.round(zone.fontSize * 0.48));
  let lines: string[] = [];

  const italicPrefix = zone.italic ? 'italic ' : '';

  while (fontSize >= minFontSize) {
    ctx.font = `${italicPrefix}${zone.fontWeight} ${fontSize}px "${zone.fontFamily}", Georgia, serif`;
    lines = wrapTextLines(ctx, text, maxWidth);
    const widestLine = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (lines.length <= maxLines && widestLine <= maxWidth * 1.02) {
      break;
    }
    fontSize -= 2;
  }

  ctx.save();
  ctx.font = `${italicPrefix}${zone.fontWeight} ${fontSize}px "${zone.fontFamily}", Georgia, serif`;
  ctx.fillStyle = zone.color;
  ctx.textAlign = zone.align;
  ctx.textBaseline = 'middle';

  const lineHeight = fontSize * lineHeightMultiplier;
  const totalHeight = (lines.length - 1) * lineHeight;
  const startY = y - totalHeight / 2;

  lines.forEach((line, idx) => {
    ctx.fillText(line, x, startY + idx * lineHeight);
  });
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawPresetBackdrop(
  ctx: CanvasRenderingContext2D,
  template: PosterTemplate
) {
  const { width: W, height: H, presetStyle, backgroundColor, accentColor, secondaryColor } = template;
  const navy = secondaryColor || '#0B1B3B';
  const gold = accentColor || '#B88A1E';

  if (presetStyle === 'mca_ribbon_classic') {
    // Inspired by MCA's official white + gold ribbon + bottom dark bar poster
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Subtle ivory radial warmth
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.05, W * 0.5, H * 0.45, W * 0.65);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(1, '#F8F5EE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Top gold ribbon banner behind Title
    const ribW = W * 0.54;
    const ribH = H * 0.115;
    const ribX = (W - ribW) / 2;
    const ribY = H * 0.052;
    const ribGrad = ctx.createLinearGradient(ribX, ribY, ribX + ribW, ribY + ribH);
    ribGrad.addColorStop(0, '#D4AF37');
    ribGrad.addColorStop(0.5, '#F5DC87');
    ribGrad.addColorStop(1, '#C19320');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ribX, ribY);
    ctx.lineTo(ribX + ribW, ribY);
    ctx.lineTo(ribX + ribW - 36, ribY + ribH / 2);
    ctx.lineTo(ribX + ribW, ribY + ribH);
    ctx.lineTo(ribX, ribY + ribH);
    ctx.lineTo(ribX + 36, ribY + ribH / 2);
    ctx.closePath();
    ctx.fillStyle = ribGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#9E7413';
    ctx.stroke();
    ctx.restore();

    // Central white card with crisp gold border
    const cardX = W * 0.075;
    const cardY = H * 0.21;
    const cardW = W * 0.85;
    const cardH = H * 0.625;
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(11, 27, 59, 0.08)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 5;
    ctx.strokeStyle = gold;
    ctx.stroke();
    ctx.restore();

    // Fine inner accent rule under participant name
    ctx.save();
    ctx.strokeStyle = 'rgba(184, 138, 30, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.36, H * 0.345);
    ctx.lineTo(W * 0.64, H * 0.345);
    ctx.stroke();
    ctx.restore();

    // Bottom dark institutional band (Theme + Base verse)
    const bandY = H * 0.835;
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, bandY, W, H - bandY);
    ctx.fillStyle = gold;
    ctx.fillRect(0, bandY, W, 6);
    return;
  }

  if (presetStyle === 'mca_navy_royal') {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#071229');
    bgGrad.addColorStop(0.5, '#0B1B3B');
    bgGrad.addColorStop(1, '#060E21');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Double gold institutional frame
    const pad = Math.round(Math.min(W, H) * 0.04);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 4;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

    ctx.strokeStyle = 'rgba(217, 180, 90, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad + 14, pad + 14, W - (pad + 14) * 2, H - (pad + 14) * 2);

    // Clean circular white medallion behind official MCA logo so original logo stays untouched & vivid
    const logoCenterX = (template.zones.logo.x / 100) * W;
    const logoCenterY = (template.zones.logo.y / 100) * H;
    const medallionR = (template.zones.logo.size / 100) * Math.min(W, H) * 0.62;
    ctx.save();
    ctx.beginPath();
    ctx.arc(logoCenterX, logoCenterY, medallionR, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = gold;
    ctx.stroke();
    ctx.restore();

    // Subtle verse chamber frame
    const boxX = W * 0.09;
    const boxY = H * 0.43;
    const boxW = W * 0.82;
    const boxH = H * 0.36;
    ctx.save();
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217, 180, 90, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Horizontal gold rule above footer theme
    ctx.fillStyle = 'rgba(217, 180, 90, 0.4)';
    ctx.fillRect(W * 0.18, H * 0.805, W * 0.64, 2);
    return;
  }

  // Default: mca_ivory_gold & mca_archival_a4 (White dominant, Gold institutional frames, Deep Navy footer)
  ctx.fillStyle = backgroundColor || '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Subtle parchment gradient
  const lightGrad = ctx.createLinearGradient(0, 0, 0, H);
  lightGrad.addColorStop(0, '#FFFFFF');
  lightGrad.addColorStop(0.75, '#FCFAF5');
  lightGrad.addColorStop(1, '#F7F1E2');
  ctx.fillStyle = lightGrad;
  ctx.fillRect(0, 0, W, H);

  // Outer gold border
  const margin = Math.round(Math.min(W, H) * 0.035);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 5;
  ctx.strokeRect(margin, margin, W - margin * 2, H - margin * 2);

  // Inner fine navy hairline
  ctx.strokeStyle = 'rgba(11, 27, 59, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(margin + 14, margin + 14, W - (margin + 14) * 2, H - (margin + 14) * 2);

  // Decorative gold corner accents
  const cornerLen = 36;
  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;
  const inner = margin + 14;
  const corners = [
    [inner, inner, 1, 1],
    [W - inner, inner, -1, 1],
    [inner, H - inner, 1, -1],
    [W - inner, H - inner, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * cornerLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * cornerLen, cy);
    ctx.stroke();
  }

  // Central scripture sanctuary card
  const cardX = W * 0.095;
  const cardY = H * 0.415;
  const cardW = W * 0.81;
  const cardH = H * 0.37;
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(11, 27, 59, 0.06)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(184, 138, 30, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Deep Navy institutional theme band
  const themeBandY = H * 0.805;
  const themeBandH = H * 0.115;
  ctx.fillStyle = navy;
  ctx.fillRect(margin + 14, themeBandY, W - (margin + 14) * 2, themeBandH);
  ctx.fillStyle = gold;
  ctx.fillRect(margin + 14, themeBandY, W - (margin + 14) * 2, 4);
  ctx.fillRect(margin + 14, themeBandY + themeBandH - 4, W - (margin + 14) * 2, 4);
}

export async function renderPosterToCanvas(
  canvas: HTMLCanvasElement,
  template: PosterTemplate,
  data: PosterRenderData
): Promise<void> {
  // Wait for custom web fonts before drawing
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = template.width;
  const H = template.height;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossible d’initialiser le contexte graphique Canvas 2D.');
  }

  // 1. Background layer
  if (template.backgroundType === 'image' && template.backgroundImageUrl) {
    try {
      const bgImg = await loadImage(template.backgroundImageUrl);
      // Cover fit without distortion
      const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
      const drawW = bgImg.naturalWidth * scale;
      const drawH = bgImg.naturalHeight * scale;
      const dx = (W - drawW) / 2;
      const dy = (H - drawH) / 2;
      ctx.drawImage(bgImg, dx, dy, drawW, drawH);
    } catch {
      ctx.fillStyle = template.backgroundColor || '#FFFFFF';
      ctx.fillRect(0, 0, W, H);
    }
  } else if (template.backgroundType === 'solid') {
    ctx.fillStyle = template.backgroundColor || '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    const pad = Math.round(Math.min(W, H) * 0.035);
    ctx.strokeStyle = template.accentColor || '#B88A1E';
    ctx.lineWidth = 4;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
  } else {
    drawPresetBackdrop(ctx, template);
  }

  // 2. Official MCA Logo (STRICT aspect ratio preservation — NEVER distorted or altered!)
  const logoZone = template.zones.logo;
  if (logoZone?.visible) {
    const logoSrc = data.logoUrl || template.logoUrl || OFFICIAL_MCA_LOGO_URL;
    try {
      const logoImg = await loadImage(logoSrc);
      const maxBox = (logoZone.size / 100) * Math.min(W, H);
      const ratio = logoImg.naturalWidth / logoImg.naturalHeight;
      let drawW = maxBox;
      let drawH = maxBox;
      if (ratio > 1) {
        drawH = maxBox / ratio;
      } else {
        drawW = maxBox * ratio;
      }
      const centerX = (logoZone.x / 100) * W;
      const centerY = (logoZone.y / 100) * H;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logoImg, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
      ctx.restore();
    } catch {
      // Do not crash poster rendering if custom URL fails; attempt official fallback
      if (logoSrc !== OFFICIAL_MCA_LOGO_URL) {
        try {
          const fallbackLogo = await loadImage(OFFICIAL_MCA_LOGO_URL);
          const maxBox = (logoZone.size / 100) * Math.min(W, H);
          const ratio = fallbackLogo.naturalWidth / fallbackLogo.naturalHeight;
          const drawW = ratio > 1 ? maxBox : maxBox * ratio;
          const drawH = ratio > 1 ? maxBox / ratio : maxBox;
          const centerX = (logoZone.x / 100) * W;
          const centerY = (logoZone.y / 100) * H;
          ctx.drawImage(fallbackLogo, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
        } catch {
          // Ignore if completely unavailable
        }
      }
    }
  }

  // 3. Independent Dynamic Text Zones
  const cleanTitle = data.editionTitle?.trim() || "MON VERSET DE L'ANNÉE";
  const displayTitle = cleanTitle.replace(new RegExp(`\\s*${data.year}\\s*$`), '').trim() || "MON VERSET DE L'ANNÉE";

  drawFittedTextZone(ctx, displayTitle.toUpperCase(), template.zones.title, W, H, 2, 1.2);
  drawFittedTextZone(ctx, `ÉDITION ${data.year}`, template.zones.year, W, H, 1, 1.1);
  drawFittedTextZone(ctx, data.participantName, template.zones.participantName, W, H, 2, 1.2);
  drawFittedTextZone(
    ctx,
    `« ${data.individualVerse.replace(/^«\s*|\s*»$/g, '')} »`,
    template.zones.individualVerse,
    W,
    H,
    7,
    1.42
  );

  const refLabel = data.verseTranslation
    ? `${data.verseReference} — ${data.verseTranslation}`
    : data.verseReference;
  drawFittedTextZone(ctx, refLabel, template.zones.verseReference, W, H, 2, 1.25);

  drawFittedTextZone(
    ctx,
    `${data.year} • ${data.annualTheme}`,
    template.zones.annualTheme,
    W,
    H,
    2,
    1.25
  );

  if (data.baseVerseReference) {
    drawFittedTextZone(
      ctx,
      `Verset de base de l'année : ${data.baseVerseReference}`,
      template.zones.baseVerse,
      W,
      H,
      2,
      1.25
    );
  }

  drawFittedTextZone(
    ctx,
    data.motto || MCA_MOTTO,
    template.zones.motto,
    W,
    H,
    1,
    1.2
  );
}

export async function exportPosterBlob(
  template: PosterTemplate,
  data: PosterRenderData,
  format: 'png' | 'jpeg'
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await renderPosterToCanvas(canvas, template, data);
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'jpeg' ? 0.95 : undefined;

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Échec de l'exportation de l'image depuis Canvas."));
          return;
        }
        resolve(blob);
      },
      mime,
      quality
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
