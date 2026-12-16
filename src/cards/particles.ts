"use client";
/** Gerbe d'éclats sur un canvas : la forme signature du jeu, en pluie. */
interface P {
  x: number; y: number; vx: number; vy: number;
  size: number; rot: number; vr: number; life: number; ttl: number; color: string;
}

function star(c: CanvasRenderingContext2D, r: number) {
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0);
  c.quadraticCurveTo(r * 0.14, r * 0.14, 0, r);
  c.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0);
  c.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r);
  c.fill();
}

export function burst(canvas: HTMLCanvasElement, colors: string[], count: number, power = 1): () => void {
  const c = canvas.getContext("2d");
  if (!c) return () => {};
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  c.scale(dpr, dpr);
  const parts: P[] = Array.from({ length: count }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = (2.5 + Math.random() * 9) * power;
    return {
      x: w / 2 + Math.cos(a) * 30,
      y: h / 2 + Math.sin(a) * 50,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 2.5,
      size: 3 + Math.random() * 9 * Math.min(1.6, power),
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      life: 0,
      ttl: 50 + Math.random() * 70,
      color: colors[Math.floor(Math.random() * colors.length)],
    };
  });
  let raf = 0;
  const tick = () => {
    c.clearRect(0, 0, w, h);
    c.globalCompositeOperation = "lighter";
    let alive = 0;
    for (const p of parts) {
      if (p.life > p.ttl) continue;
      alive++;
      p.life++;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.955;
      p.vy = p.vy * 0.955 + 0.16;
      p.rot += p.vr;
      const k = 1 - p.life / p.ttl;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.globalAlpha = Math.min(1, k * 1.6);
      c.fillStyle = p.color;
      // scintillement : l'éclat pulse en retombant
      star(c, p.size * (0.55 + 0.45 * Math.abs(Math.sin(p.life * 0.35))) * (0.4 + k * 0.6));
      c.restore();
    }
    if (alive) raf = requestAnimationFrame(tick);
    else c.clearRect(0, 0, w, h);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
