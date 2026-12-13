'use client';

// Builds the final Instagram 4:5 image in the browser:
// the template fills 1080x1350 and the client's footer covers the bottom FOOTER_H px.
// No server work and no image library: just a <canvas>.

export const FLYER_W = 1080;
export const FLYER_H = 1350;
export const FOOTER_H = 340; // ~25% of the flyer
export const FOOTER_RATIO = FOOTER_H / FLYER_H;

export interface ClientFooterForm {
  businessName: string;
  tagline: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  bg: string;
  fg: string;
  accent: string;
  logoKey: string | null;
}

export interface ClientFooter {
  mode: 'image' | 'form';
  imageKey: string | null;
  form: ClientFooterForm;
  updatedAt: string;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

// object-fit: cover
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = (img.naturalHeight - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

// object-fit: contain
function drawContain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t + '…';
}

const FONT = "'Rubik', system-ui, -apple-system, 'Segoe UI', sans-serif";

function drawFormFooter(
  ctx: CanvasRenderingContext2D,
  form: ClientFooterForm,
  logo: HTMLImageElement | null,
  top: number,
) {
  ctx.fillStyle = form.bg;
  ctx.fillRect(0, top, FLYER_W, FOOTER_H);
  ctx.fillStyle = form.accent;
  ctx.fillRect(0, top, FLYER_W, 10);

  const pad = 56;
  let textX = pad;
  if (logo) {
    const box = 220;
    drawContain(ctx, logo, pad, top + 10 + (FOOTER_H - 10 - box) / 2, box, box);
    textX = pad + box + 48;
  }
  const maxW = FLYER_W - textX - pad;

  const lines: { text: string; font: string; color: string; gap: number }[] = [];
  if (form.businessName) lines.push({ text: form.businessName, font: `700 54px ${FONT}`, color: form.fg, gap: 64 });
  if (form.tagline) lines.push({ text: form.tagline, font: `400 30px ${FONT}`, color: form.accent, gap: 46 });
  const contact = [form.phone, form.email].filter(Boolean).join('   •   ');
  if (contact) lines.push({ text: contact, font: `500 30px ${FONT}`, color: form.fg, gap: 42 });
  if (form.website) lines.push({ text: form.website, font: `500 30px ${FONT}`, color: form.fg, gap: 42 });
  if (form.address) lines.push({ text: form.address, font: `400 26px ${FONT}`, color: form.fg, gap: 38 });

  const total = lines.reduce((s, l) => s + l.gap, 0);
  let y = top + 10 + (FOOTER_H - 10 - total) / 2;
  ctx.textBaseline = 'top';
  for (const l of lines) {
    ctx.font = l.font;
    ctx.fillStyle = l.color;
    ctx.fillText(fitText(ctx, l.text, maxW), textX, y);
    y += l.gap;
  }
}

export interface FooterAssets {
  strip: HTMLImageElement | null;
  logo: HTMLImageElement | null;
}

export async function loadFooterAssets(footer: ClientFooter): Promise<FooterAssets> {
  const v = encodeURIComponent(footer.updatedAt || '0');
  const [strip, logo] = await Promise.all([
    footer.mode === 'image' && footer.imageKey ? loadImage(`/api/portal/footer/image?kind=image&v=${v}`) : null,
    footer.mode === 'form' && footer.form.logoKey ? loadImage(`/api/portal/footer/image?kind=logo&v=${v}`) : null,
  ]);
  return { strip, logo };
}

export function drawFooter(ctx: CanvasRenderingContext2D, footer: ClientFooter, assets: FooterAssets, top: number) {
  if (footer.mode === 'image' && assets.strip) {
    drawCover(ctx, assets.strip, 0, top, FLYER_W, FOOTER_H);
  } else {
    drawFormFooter(ctx, footer.form, assets.logo, top);
  }
}

export function renderFooterCanvas(footer: ClientFooter, assets: FooterAssets) {
  const c = document.createElement('canvas');
  c.width = FLYER_W;
  c.height = FOOTER_H;
  drawFooter(c.getContext('2d')!, footer, assets, 0);
  return c;
}

export async function composeFlyer(templateUrl: string, footer: ClientFooter, assets: FooterAssets) {
  if (document.fonts?.ready) await document.fonts.ready;
  const template = await loadImage(templateUrl);
  const c = document.createElement('canvas');
  c.width = FLYER_W;
  c.height = FLYER_H;
  const ctx = c.getContext('2d')!;
  drawCover(ctx, template, 0, 0, FLYER_W, FLYER_H);
  drawFooter(ctx, footer, assets, FLYER_H - FOOTER_H);
  return c;
}

export function hasFooterContent(footer: ClientFooter) {
  if (footer.mode === 'image') return Boolean(footer.imageKey);
  const f = footer.form;
  return Boolean(f.businessName || f.phone || f.website || f.logoKey);
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  return new Promise<void>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Could not create the image'));
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        resolve();
      },
      'image/png',
    );
  });
}
