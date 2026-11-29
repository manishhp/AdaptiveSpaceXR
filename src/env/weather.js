// Weather presets and the smoothly blended current weather. Every parameter
// eases towards the preset of the active kind; wetness accumulates with rain
// and dries slowly afterwards.
export const WEATHER_KINDS = ['sunny', 'cloudy', 'rain', 'heavyRain', 'fog', 'storm'];

// cover: cloud cover 0..1   dark: cloud darkness   sun: direct sun multiplier
// fog: FogExp2 density      rain: 0..1             wind: 0..1
// lightning: 0..1           riverFog: 0..1 (low fog banks over the water)
// sat: colour-grade saturation
export const PRESETS = {
  sunny: { cover: 0.22, dark: 0.0, sun: 1.0, fog: 0.0011, rain: 0, wind: 0.22, lightning: 0, riverFog: 0, sat: 1.06 },
  cloudy: { cover: 0.74, dark: 0.32, sun: 0.32, fog: 0.0021, rain: 0, wind: 0.45, lightning: 0, riverFog: 0.1, sat: 0.96 },
  rain: { cover: 0.92, dark: 0.55, sun: 0.1, fog: 0.0048, rain: 0.42, wind: 0.5, lightning: 0, riverFog: 0.25, sat: 0.88 },
  heavyRain: { cover: 1.0, dark: 0.75, sun: 0.04, fog: 0.0085, rain: 1.0, wind: 0.75, lightning: 0, riverFog: 0.35, sat: 0.84 },
  fog: { cover: 0.62, dark: 0.18, sun: 0.28, fog: 0.026, rain: 0, wind: 0.06, lightning: 0, riverFog: 1.0, sat: 0.86 },
  storm: { cover: 1.0, dark: 0.92, sun: 0.02, fog: 0.0075, rain: 0.9, wind: 1.0, lightning: 1, riverFog: 0.3, sat: 0.8 },
};

export class Weather {
  constructor(kind = 'sunny') {
    this.kind = PRESETS[kind] ? kind : 'sunny';
    this.cur = { ...PRESETS[this.kind] };
    this.wetness = this.cur.rain > 0 ? 0.8 : 0;
  }

  set(kind, immediate = false) {
    if (!PRESETS[kind]) return false;
    this.kind = kind;
    if (immediate) {
      Object.assign(this.cur, PRESETS[kind]);
      this.wetness = this.cur.rain > 0 ? 0.85 : 0;
    }
    return true;
  }

  update(dt) {
    const tgt = PRESETS[this.kind];
    const cur = this.cur;
    // ~12 s transitions; rain eases in a little slower than the clouds gather
    const k = 1 - Math.exp(-dt / 4.5);
    const kr = 1 - Math.exp(-dt / 7);
    for (const key in tgt) {
      if (key === 'rain') cur.rain += (tgt.rain - cur.rain) * kr;
      else if (key === 'fog') cur.fog = Math.exp(Math.log(cur.fog) + (Math.log(tgt.fog) - Math.log(cur.fog)) * k);
      else cur[key] += (tgt[key] - cur[key]) * k;
    }
    if (cur.rain < 0.002 && tgt.rain === 0) cur.rain = 0;
    // wetness: soaks in ~25 s with rain, dries in ~2 min (faster in sun)
    if (cur.rain > 0.02) this.wetness = Math.min(1, this.wetness + dt * (0.015 + cur.rain * 0.04));
    else this.wetness = Math.max(0, this.wetness - dt * (0.004 + 0.008 * cur.sun));
  }
}
