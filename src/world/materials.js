// Shared PBR materials. Materials are cached by key so identical surfaces share
// one shader program and texture.
import * as THREE from 'three';
import * as T from './textures.js';

const cache = new Map();

function get(key, build) {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key);
}

const std = (opts) => new THREE.MeshStandardMaterial(opts);

export const M = {
  floor(kind) {
    return get(`floor-${kind}`, () => {
      switch (kind) {
        case 'oak': return std({ map: T.woodPlanks('oak'), roughness: 0.42, color: 0xffffff });
        case 'walnut': return std({ map: T.woodPlanks('walnut', { hue: 24, sat: 38, light: 30, seed: 8 }), roughness: 0.38 });
        case 'carpet': return std({ map: T.carpet(), color: 0xc8c0b4, roughness: 1 });
        case 'kitchenTile': return std({
          map: T.tiles('kitchen', { count: 4, metres: 2.4, base: [35, 10, 78], vary: 5, grout: '#8d877c', marble: true }),
          bumpMap: T.tileBump('kitchen', { count: 4, metres: 2.4 }), bumpScale: 1.2, roughness: 0.28,
        });
        case 'bathTile': return std({
          map: T.tiles('bath', { count: 8, metres: 1.2, base: [200, 12, 88], vary: 4, grout: '#b9bcbc', groutPx: 8 }),
          bumpMap: T.tileBump('bath', { count: 8, metres: 1.2, groutPx: 6 }), bumpScale: 1.2, roughness: 0.22,
        });
        default: return std({ color: 0x888888 });
      }
    });
  },
  wall(spec) {
    if (spec === 'bathWall') {
      return get('wall-bath', () => std({
        map: T.tiles('bathwall', { count: 8, metres: 1.2, base: [180, 22, 82], vary: 6, grout: '#e6e6e0', groutPx: 6, seed: 14 }),
        bumpMap: T.tileBump('bathwall', { count: 8, metres: 1.2, groutPx: 5 }), bumpScale: 1.0, roughness: 0.18,
      }));
    }
    return get(`wall-${spec}`, () => std({ map: T.plaster(), color: spec, roughness: 0.92 }));
  },
  exterior: () => get('exterior', () => std({ map: T.siding(), roughness: 0.85 })),
  foundation: () => get('foundation', () => std({ map: T.brick(), roughness: 0.95 })),
  ceiling: () => get('ceiling', () => std({ map: T.plaster(), color: 0xf8f6f2, roughness: 0.95 })),
  roof: () => get('roof', () => std({ map: T.roofTiles(), roughness: 0.8 })),
  trim: () => get('trim', () => std({ color: 0xf4f1ea, roughness: 0.45 })),
  doorWood: () => get('doorWood', () => std({ map: T.plaster(), color: 0xece6da, roughness: 0.5 })),
  frontDoor: () => get('frontDoor', () => std({ color: 0x2f4f5f, roughness: 0.45 })),
  metal: () => get('metal', () => std({ color: 0xc9c9c9, metalness: 1, roughness: 0.25 })),
  brass: () => get('brass', () => std({ color: 0xc8a25a, metalness: 1, roughness: 0.3 })),
  blackMetal: () => get('blackMetal', () => std({ color: 0x222222, metalness: 0.7, roughness: 0.4 })),
  glass: () => get('glass', () => new THREE.MeshPhysicalMaterial({
    color: 0xddeeff, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.18,
    envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
  })),
  frostedGlass: () => get('frosted', () => std({ color: 0xeef3f5, roughness: 0.6, transparent: true, opacity: 0.75 })),
  mirror: () => get('mirror', () => std({ color: 0xeeeeee, metalness: 1, roughness: 0.02, envMapIntensity: 1.5 })),
  wood: (name = 'oakFurniture', hue = 32, light = 55) => get(`fwood-${name}`, () => std({
    map: T.woodPlanks(`f-${name}`, { hue, sat: 40, light, metres: 1.2, plankPx: 512, seed: name.length }), roughness: 0.5,
  })),
  fabric: (color) => get(`fabric-${color}`, () => std({ map: T.fabric(), color, roughness: 0.95 })),
  matte: (color, roughness = 0.7) => get(`matte-${color}-${roughness}`, () => std({ color, roughness })),
  gloss: (color) => get(`gloss-${color}`, () => std({ color, roughness: 0.15 })),
  ceramic: () => get('ceramic', () => std({ color: 0xf7f7f5, roughness: 0.12 })),
  marble: () => get('marble', () => std({ map: T.marble(), roughness: 0.2 })),
  rug: (style) => get(`rug-${style}`, () => std({ map: T.rugPattern(style), roughness: 1 })),
  leaf: (color = 0x3f7a3a) => get(`leaf-${color}`, () => std({ color, roughness: 0.7, side: THREE.DoubleSide })),
  emissive: (color, intensity = 3) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }),
  shade: (color = 0xf3e6cc) => new THREE.MeshStandardMaterial({
    color, emissive: 0xffd9a0, emissiveIntensity: 0.6, roughness: 0.8, side: THREE.DoubleSide,
  }),
  grass: () => get('grass', () => std({ map: T.grass(), roughness: 1 })),
  pavers: () => get('pavers', () => std({ map: T.pavers(), roughness: 0.9 })),
};

// Rewrites a geometry's UVs from world-space positions (metres), choosing the
// projection plane from each vertex normal. Gives continuous textures across walls.
export function worldUV(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = geo.attributes.uv || new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny > 0.5) uv.setXY(i, x, -z);
    else if (nx > 0.5) uv.setXY(i, z, y);
    else uv.setXY(i, x, y);
  }
  geo.setAttribute('uv', uv);
  uv.needsUpdate = true;
  return geo;
}

// Scales a BoxGeometry's per-face 0..1 UVs to metres so tiling textures keep their size.
export function boxUV(geo, w, h, d) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  }
  return geo;
}
