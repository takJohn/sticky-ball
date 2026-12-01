import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type ItemTier = 1 | 2 | 3 | 4;

export interface ItemBlueprint {
  kind: string;
  label: string;
  tier: ItemTier;
  effectiveSizeCm: number; // Absorbable when effectiveSizeCm <= ballDiameterCm / 3
  pickupRadius: number; // World units for pickup/obstacle collision
  visualHeight: number;
}

// 1 world unit = 4 cm  (5 cm ball = 1.25 u diameter; 40 cm ball = 10 u diameter; desk = 100 x 70 u)
export const CM_PER_UNIT = 4;

export const ITEM_BLUEPRINTS: Record<string, ItemBlueprint> = {
  // Tier 1: Starter (absorbable at 5–10 cm ball -> effectiveSizeCm ~1.5–3.1)
  staple: {
    kind: 'staple',
    label: 'Staple Strip',
    tier: 1,
    effectiveSizeCm: 1.5,
    pickupRadius: 0.42,
    visualHeight: 0.28,
  },
  thumbtack: {
    kind: 'thumbtack',
    label: 'Thumbtack',
    tier: 1,
    effectiveSizeCm: 1.65,
    pickupRadius: 0.48,
    visualHeight: 0.56,
  },
  paperclip: {
    kind: 'paperclip',
    label: 'Paperclip',
    tier: 1,
    effectiveSizeCm: 2.0,
    pickupRadius: 0.55,
    visualHeight: 0.2,
  },
  microsd: {
    kind: 'microsd',
    label: 'Micro-SD Card',
    tier: 1,
    effectiveSizeCm: 2.55,
    pickupRadius: 0.6,
    visualHeight: 0.16,
  },

  // Tier 2: Small (absorbable at 10–18 cm ball -> effectiveSizeCm ~3.4–5.8)
  dice: {
    kind: 'dice',
    label: 'Toy Die',
    tier: 2,
    effectiveSizeCm: 3.4,
    pickupRadius: 0.8,
    visualHeight: 1.15,
  },
  eraser: {
    kind: 'eraser',
    label: 'Dual Eraser',
    tier: 2,
    effectiveSizeCm: 3.9,
    pickupRadius: 0.92,
    visualHeight: 0.65,
  },
  aa_battery: {
    kind: 'aa_battery',
    label: 'AA Battery',
    tier: 2,
    effectiveSizeCm: 4.4,
    pickupRadius: 0.95,
    visualHeight: 0.85,
  },
  usb_drive: {
    kind: 'usb_drive',
    label: 'USB Flash Drive',
    tier: 2,
    effectiveSizeCm: 4.9,
    pickupRadius: 1.05,
    visualHeight: 0.6,
  },
  sticky_note: {
    kind: 'sticky_note',
    label: 'Sticky Notes',
    tier: 2,
    effectiveSizeCm: 5.5,
    pickupRadius: 1.25,
    visualHeight: 0.78,
  },

  // Tier 3: Medium (absorbable at 18–28 cm ball -> effectiveSizeCm ~6.1–9.1)
  binder_clip: {
    kind: 'binder_clip',
    label: 'Binder Clip',
    tier: 3,
    effectiveSizeCm: 6.1,
    pickupRadius: 1.35,
    visualHeight: 1.65,
  },
  pencil: {
    kind: 'pencil',
    label: 'No. 2 Pencil',
    tier: 3,
    effectiveSizeCm: 6.7,
    pickupRadius: 1.45,
    visualHeight: 0.6,
  },
  pen: {
    kind: 'pen',
    label: 'Gel Pen',
    tier: 3,
    effectiveSizeCm: 7.2,
    pickupRadius: 1.5,
    visualHeight: 0.65,
  },
  succulent: {
    kind: 'succulent',
    label: 'Mini Succulent',
    tier: 3,
    effectiveSizeCm: 8.1,
    pickupRadius: 1.68,
    visualHeight: 2.75,
  },
  mouse: {
    kind: 'mouse',
    label: 'Wireless Mouse',
    tier: 3,
    effectiveSizeCm: 8.9,
    pickupRadius: 1.85,
    visualHeight: 1.35,
  },

  // Tier 4: Large (absorbable at 28–40+ cm ball -> effectiveSizeCm ~9.5–13.8)
  tape_dispenser: {
    kind: 'tape_dispenser',
    label: 'Tape Dispenser',
    tier: 4,
    effectiveSizeCm: 9.6,
    pickupRadius: 2.15,
    visualHeight: 2.4,
  },
  smartphone: {
    kind: 'smartphone',
    label: 'Smartphone',
    tier: 4,
    effectiveSizeCm: 10.4,
    pickupRadius: 2.25,
    visualHeight: 0.52,
  },
  stapler: {
    kind: 'stapler',
    label: 'Desk Stapler',
    tier: 4,
    effectiveSizeCm: 11.4,
    pickupRadius: 2.55,
    visualHeight: 2.05,
  },
  coffee_mug: {
    kind: 'coffee_mug',
    label: 'Coffee Mug',
    tier: 4,
    effectiveSizeCm: 12.2,
    pickupRadius: 2.65,
    visualHeight: 3.3,
  },
  desk_lamp: {
    kind: 'desk_lamp',
    label: 'Desk Lamp',
    tier: 4,
    effectiveSizeCm: 13.4,
    pickupRadius: 2.95,
    visualHeight: 5.2,
  },
};

const PALETTE = {
  coral: 0xef4444,
  tangerine: 0xf97316,
  sunflower: 0xf59e0b,
  mint: 0x10b981,
  teal: 0x0d9488,
  sky: 0x0ea5e9,
  cobalt: 0x2563eb,
  berry: 0xdb2777,
  cream: 0xfef3dc,
  charcoal: 0x1e242d,
  slate: 0x334155,
  silver: 0xcbd5e1,
  copper: 0xc2612b,
  terracotta: 0xc25432,
  leaf: 0x2f855a,
  leafLight: 0x48bb78,
  espresso: 0x2b160c,
};

const ACCENT_COLORS = [
  PALETTE.coral,
  PALETTE.tangerine,
  PALETTE.sunflower,
  PALETTE.mint,
  PALETTE.teal,
  PALETTE.sky,
  PALETTE.cobalt,
  PALETTE.berry,
];

// =========================================================================
// Shared PBR Materials & Cached Merged-Geometry Library (Dramatic Draw-Call Reduction!)
// =========================================================================

export class ItemAssetLibrary {
  public readonly satinMat: THREE.MeshPhysicalMaterial;
  public readonly metalMat: THREE.MeshStandardMaterial;
  private geoCache = new Map<string, { satin?: THREE.BufferGeometry; metal?: THREE.BufferGeometry }>();

  constructor() {
    this.satinMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.34,
      clearcoatRoughness: 0.24,
      side: THREE.FrontSide,
    });
    this.metalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.9,
      side: THREE.FrontSide,
    });
  }

  public createItemGroup(kind: string, seedIndex: number, castShadow: boolean): THREE.Group {
    const variantIdx = seedIndex % ACCENT_COLORS.length;
    const key = `${kind}_${variantIdx}`;
    let cached = this.geoCache.get(key);
    if (!cached) {
      cached = buildMergedItemGeometries(kind, variantIdx);
      this.geoCache.set(key, cached);
    }

    const group = new THREE.Group();
    if (cached.satin) {
      const m = new THREE.Mesh(cached.satin, this.satinMat);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      group.add(m);
    }
    if (cached.metal) {
      const m = new THREE.Mesh(cached.metal, this.metalMat);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }

  public dispose(): void {
    for (const entry of this.geoCache.values()) {
      entry.satin?.dispose();
      entry.metal?.dispose();
    }
    this.geoCache.clear();
    this.satinMat.dispose();
    this.metalMat.dispose();
  }
}

interface PartSpec {
  geo: THREE.BufferGeometry;
  color: number;
  metal?: boolean;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function mergePartBucket(parts: PartSpec[]): THREE.BufferGeometry | undefined {
  if (parts.length === 0) return undefined;
  const normalized: THREE.BufferGeometry[] = [];

  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    p.geo.dispose();

    if (p.pos || p.rot || p.scale) {
      _tmpPos.set(p.pos?.[0] ?? 0, p.pos?.[1] ?? 0, p.pos?.[2] ?? 0);
      _tmpEuler.set(p.rot?.[0] ?? 0, p.rot?.[1] ?? 0, p.rot?.[2] ?? 0);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(p.scale?.[0] ?? 1, p.scale?.[1] ?? 1, p.scale?.[2] ?? 1);
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
      g.applyMatrix4(_tmpMat4);
    }

    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.uv1) g.deleteAttribute('uv1');

    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    _tmpColor.setHex(p.color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = _tmpColor.r;
      colors[i * 3 + 1] = _tmpColor.g;
      colors[i * 3 + 2] = _tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    normalized.push(g);
  }

  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged ?? undefined;
}

function buildMergedItemGeometries(
  kind: string,
  variantIdx: number,
): { satin?: THREE.BufferGeometry; metal?: THREE.BufferGeometry } {
  const accent = ACCENT_COLORS[variantIdx % ACCENT_COLORS.length];
  const satinParts: PartSpec[] = [];
  const metalParts: PartSpec[] = [];

  const add = (spec: PartSpec) => {
    if (spec.metal) metalParts.push(spec);
    else satinParts.push(spec);
  };

  switch (kind) {
    case 'paperclip': {
      const pts = [
        new THREE.Vector3(-0.32, 0.06, -0.06),
        new THREE.Vector3(0.36, 0.06, -0.06),
        new THREE.Vector3(0.46, 0.06, 0.05),
        new THREE.Vector3(0.36, 0.06, 0.17),
        new THREE.Vector3(-0.42, 0.06, 0.17),
        new THREE.Vector3(-0.5, 0.06, 0.02),
        new THREE.Vector3(-0.4, 0.06, -0.15),
        new THREE.Vector3(0.24, 0.06, -0.15),
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.25);
      add({
        geo: new THREE.TubeGeometry(curve, 16, 0.045, 6, false),
        color: variantIdx % 3 === 0 ? PALETTE.silver : accent,
        metal: true,
      });
      add({
        geo: new THREE.SphereGeometry(0.05, 6, 6),
        color: PALETTE.silver,
        metal: true,
        pos: [pts[0].x, pts[0].y, pts[0].z],
      });
      add({
        geo: new THREE.SphereGeometry(0.05, 6, 6),
        color: PALETTE.silver,
        metal: true,
        pos: [pts[pts.length - 1].x, pts[pts.length - 1].y, pts[pts.length - 1].z],
      });
      break;
    }

    case 'thumbtack': {
      add({ geo: new THREE.CylinderGeometry(0.26, 0.3, 0.1, 10), color: accent, pos: [0, 0.05, 0] });
      add({ geo: new THREE.CylinderGeometry(0.11, 0.16, 0.26, 10), color: accent, pos: [0, 0.22, 0] });
      add({ geo: new THREE.CylinderGeometry(0.24, 0.2, 0.12, 10), color: accent, pos: [0, 0.4, 0] });
      add({
        geo: new THREE.ConeGeometry(0.04, 0.24, 6),
        color: PALETTE.silver,
        metal: true,
        pos: [0.16, 0.12, 0],
        rot: [Math.PI, 0, -0.45],
      });
      break;
    }

    case 'staple': {
      add({ geo: new THREE.BoxGeometry(0.68, 0.07, 0.34), color: PALETTE.silver, metal: true, pos: [0, 0.22, 0] });
      add({ geo: new THREE.BoxGeometry(0.07, 0.22, 0.34), color: PALETTE.silver, metal: true, pos: [-0.305, 0.11, 0] });
      add({ geo: new THREE.BoxGeometry(0.07, 0.22, 0.34), color: PALETTE.silver, metal: true, pos: [0.305, 0.11, 0] });
      add({ geo: new THREE.BoxGeometry(0.66, 0.02, 0.1), color: accent, metal: true, pos: [0, 0.26, 0] });
      break;
    }

    case 'microsd': {
      add({ geo: new THREE.BoxGeometry(0.76, 0.12, 0.96), color: PALETTE.charcoal, pos: [0, 0.06, 0] });
      add({ geo: new THREE.BoxGeometry(0.14, 0.13, 0.28), color: PALETTE.slate, pos: [0.36, 0.06, -0.18] });
      add({ geo: new THREE.BoxGeometry(0.64, 0.025, 0.36), color: accent, pos: [0, 0.13, 0.12] });
      add({ geo: new THREE.BoxGeometry(0.54, 0.02, 0.16), color: 0xfbbf24, metal: true, pos: [0, 0.13, -0.32] });
      break;
    }

    case 'dice': {
      const isDark = variantIdx % 3 === 1;
      const dieColor = isDark ? accent : PALETTE.cream;
      const pipColor = isDark ? PALETTE.cream : PALETTE.charcoal;
      add({ geo: new THREE.BoxGeometry(1.1, 1.1, 1.1), color: dieColor, pos: [0, 0.55, 0] });

      const topOffsets: [number, number][] = [
        [0, 0],
        [-0.28, -0.28],
        [0.28, -0.28],
        [-0.28, 0.28],
        [0.28, 0.28],
      ];
      for (const [px, pz] of topOffsets) {
        add({ geo: new THREE.CylinderGeometry(0.11, 0.11, 0.04, 8), color: pipColor, pos: [px, 1.11, pz] });
      }
      const frontOffsets: [number, number][] = [
        [-0.26, 0.82],
        [0, 0.55],
        [0.26, 0.28],
      ];
      for (const [px, py] of frontOffsets) {
        add({
          geo: new THREE.CylinderGeometry(0.11, 0.11, 0.04, 8),
          color: pipColor,
          pos: [px, py, 0.56],
          rot: [Math.PI / 2, 0, 0],
        });
      }
      break;
    }

    case 'eraser': {
      add({ geo: new THREE.BoxGeometry(1.1, 0.56, 0.9), color: 0xf472b6, pos: [-0.35, 0.28, 0] });
      add({ geo: new THREE.BoxGeometry(0.52, 0.56, 0.9), color: 0x38bdf8, pos: [0.46, 0.28, 0] });
      add({ geo: new THREE.BoxGeometry(0.72, 0.6, 0.95), color: PALETTE.cream, pos: [0.02, 0.29, 0] });
      add({ geo: new THREE.BoxGeometry(0.18, 0.61, 0.96), color: PALETTE.cobalt, pos: [0.02, 0.29, 0] });
      break;
    }

    case 'sticky_note': {
      const noteColors = [0xfef08a, 0xfda4af, 0xa7f3d0, 0xbae6fd];
      const padColor = noteColors[variantIdx % noteColors.length];
      add({ geo: new THREE.BoxGeometry(2.0, 0.66, 2.0), color: padColor, pos: [0, 0.33, 0] });
      add({ geo: new THREE.BoxGeometry(2.02, 0.08, 2.02), color: 0xffffff, pos: [0, 0.22, 0] });
      add({
        geo: new THREE.BoxGeometry(1.96, 0.05, 1.96),
        color: padColor,
        pos: [0.02, 0.72, 0.06],
        rot: [-0.09, 0, 0.04],
      });
      break;
    }

    case 'usb_drive': {
      add({ geo: new THREE.BoxGeometry(1.45, 0.46, 0.78), color: accent, pos: [-0.2, 0.23, 0] });
      add({ geo: new THREE.BoxGeometry(0.62, 0.3, 0.56), color: PALETTE.silver, metal: true, pos: [0.8, 0.23, 0] });
      add({ geo: new THREE.BoxGeometry(0.16, 0.32, 0.14), color: PALETTE.charcoal, pos: [0.85, 0.23, -0.14] });
      add({ geo: new THREE.BoxGeometry(0.16, 0.32, 0.14), color: PALETTE.charcoal, pos: [0.85, 0.23, 0.14] });
      add({
        geo: new THREE.TorusGeometry(0.22, 0.04, 6, 12),
        color: PALETTE.silver,
        metal: true,
        pos: [-1.05, 0.23, 0],
        rot: [Math.PI / 2, 0, 0],
      });
      break;
    }

    case 'aa_battery': {
      add({
        geo: new THREE.CylinderGeometry(0.38, 0.38, 1.28, 12),
        color: PALETTE.charcoal,
        pos: [-0.2, 0.38, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.CylinderGeometry(0.385, 0.385, 0.54, 12),
        color: PALETTE.copper,
        metal: true,
        pos: [0.66, 0.38, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.CylinderGeometry(0.16, 0.16, 0.14, 10),
        color: PALETTE.silver,
        metal: true,
        pos: [0.99, 0.38, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.CylinderGeometry(0.39, 0.39, 0.12, 12),
        color: PALETTE.sunflower,
        pos: [0.36, 0.38, 0],
        rot: [0, 0, Math.PI / 2],
      });
      break;
    }

    case 'pencil': {
      add({
        geo: new THREE.CylinderGeometry(0.24, 0.24, 3.0, 6),
        color: PALETTE.sunflower,
        pos: [0, 0.24, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.CylinderGeometry(0.25, 0.25, 0.36, 10),
        color: PALETTE.silver,
        metal: true,
        pos: [-1.66, 0.24, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.CylinderGeometry(0.23, 0.23, 0.34, 10),
        color: 0xf472b6,
        pos: [-1.98, 0.24, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.ConeGeometry(0.24, 0.62, 6),
        color: 0xe8c39e,
        pos: [1.8, 0.24, 0],
        rot: [0, 0, -Math.PI / 2],
      });
      add({
        geo: new THREE.ConeGeometry(0.09, 0.24, 6),
        color: PALETTE.charcoal,
        pos: [2.04, 0.24, 0],
        rot: [0, 0, -Math.PI / 2],
      });
      break;
    }

    case 'pen': {
      add({
        geo: new THREE.CylinderGeometry(0.26, 0.26, 2.8, 10),
        color: accent,
        pos: [0, 0.26, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.CylinderGeometry(0.28, 0.27, 0.85, 10),
        color: PALETTE.charcoal,
        pos: [0.8, 0.26, 0],
        rot: [0, 0, Math.PI / 2],
      });
      add({
        geo: new THREE.ConeGeometry(0.24, 0.65, 10),
        color: PALETTE.silver,
        metal: true,
        pos: [1.72, 0.26, 0],
        rot: [0, 0, -Math.PI / 2],
      });
      add({ geo: new THREE.BoxGeometry(1.1, 0.08, 0.12), color: PALETTE.silver, metal: true, pos: [-0.7, 0.54, 0] });
      add({
        geo: new THREE.CylinderGeometry(0.15, 0.18, 0.34, 8),
        color: PALETTE.silver,
        metal: true,
        pos: [-1.55, 0.26, 0],
        rot: [0, 0, Math.PI / 2],
      });
      break;
    }

    case 'binder_clip': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.68, 0);
      shape.lineTo(0.68, 0);
      shape.lineTo(0.18, 1.05);
      shape.lineTo(-0.18, 1.05);
      shape.closePath();

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: 1.5,
        bevelEnabled: true,
        bevelSize: 0.05,
        bevelThickness: 0.05,
        bevelSegments: 1,
      });
      extrude.center();
      add({
        geo: extrude,
        color: variantIdx % 2 === 0 ? PALETTE.charcoal : accent,
        pos: [0, 0.56, 0],
      });

      for (const side of [-1, 1]) {
        add({
          geo: new THREE.TorusGeometry(0.42, 0.05, 6, 14),
          color: PALETTE.silver,
          metal: true,
          pos: [side * 0.24, 1.32, 0],
          rot: [side * 0.35, Math.PI / 2, 0],
        });
      }
      break;
    }

    case 'succulent': {
      const potPts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.85, 0),
        new THREE.Vector2(1.12, 1.35),
        new THREE.Vector2(1.22, 1.35),
        new THREE.Vector2(1.22, 1.65),
        new THREE.Vector2(0.98, 1.65),
        new THREE.Vector2(0.95, 1.42),
      ];
      add({ geo: new THREE.LatheGeometry(potPts, 12), color: PALETTE.terracotta });
      add({ geo: new THREE.CylinderGeometry(0.98, 0.9, 0.18, 10), color: 0x4a3322, pos: [0, 1.45, 0] });

      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2;
        add({
          geo: new THREE.ConeGeometry(0.36, 0.95, 5),
          color: PALETTE.leaf,
          pos: [Math.cos(angle) * 0.56, 1.85, Math.sin(angle) * 0.56],
          rot: [Math.sin(angle) * 0.65, 0, -Math.cos(angle) * 0.65],
        });
      }
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2 + 0.3;
        add({
          geo: new THREE.ConeGeometry(0.26, 0.78, 5),
          color: PALETTE.leafLight,
          pos: [Math.cos(angle) * 0.25, 2.08, Math.sin(angle) * 0.25],
          rot: [Math.sin(angle) * 0.3, 0, -Math.cos(angle) * 0.3],
        });
      }
      break;
    }

    case 'mouse': {
      add({
        geo: new THREE.SphereGeometry(1.25, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        color: variantIdx % 2 === 0 ? PALETTE.cream : accent,
        pos: [0, 0.08, 0],
        scale: [0.95, 0.85, 1.42],
      });
      add({
        geo: new THREE.CylinderGeometry(1.16, 1.12, 0.16, 14),
        color: PALETTE.slate,
        pos: [0, 0.08, 0],
        scale: [0.95, 1, 1.42],
      });
      add({
        geo: new THREE.CylinderGeometry(0.24, 0.24, 0.22, 10),
        color: PALETTE.charcoal,
        pos: [0, 0.94, 0.78],
        rot: [0, 0, Math.PI / 2],
      });
      add({ geo: new THREE.BoxGeometry(0.06, 0.16, 0.9), color: PALETTE.slate, pos: [0, 0.92, 0.92] });
      break;
    }

    case 'tape_dispenser': {
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-1.8, 0);
      bodyShape.lineTo(1.85, 0);
      bodyShape.lineTo(1.65, 1.05);
      bodyShape.lineTo(0.85, 1.15);
      bodyShape.lineTo(0.15, 2.0);
      bodyShape.lineTo(-1.35, 1.95);
      bodyShape.lineTo(-1.8, 0.85);
      bodyShape.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: 1.4,
        bevelEnabled: true,
        bevelSize: 0.1,
        bevelThickness: 0.1,
        bevelSegments: 1,
      });
      bodyGeo.center();
      add({ geo: bodyGeo, color: accent, pos: [0, 1.05, 0] });
      add({ geo: new THREE.TorusGeometry(0.75, 0.26, 8, 16), color: 0xfef3c7, pos: [-0.55, 1.55, 0] });
      add({
        geo: new THREE.CylinderGeometry(0.48, 0.48, 1.65, 10),
        color: PALETTE.charcoal,
        pos: [-0.55, 1.55, 0],
        rot: [Math.PI / 2, 0, 0],
      });
      add({ geo: new THREE.BoxGeometry(0.24, 0.14, 1.32), color: PALETTE.silver, metal: true, pos: [1.68, 1.12, 0] });
      break;
    }

    case 'smartphone': {
      add({ geo: new THREE.BoxGeometry(2.3, 0.3, 4.3), color: PALETTE.slate, metal: true, pos: [0, 0.15, 0] });
      add({ geo: new THREE.BoxGeometry(2.05, 0.05, 3.95), color: 0x111827, pos: [0, 0.31, 0] });
      const iconColors = [PALETTE.sky, PALETTE.mint, PALETTE.coral, PALETTE.sunflower, PALETTE.berry, PALETTE.tangerine];
      for (let i = 0; i < 6; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        add({
          geo: new THREE.BoxGeometry(0.42, 0.03, 0.42),
          color: iconColors[i],
          pos: [-0.55 + col * 0.55, 0.34, -0.8 + row * 0.65],
        });
      }
      add({ geo: new THREE.BoxGeometry(1.65, 0.03, 0.42), color: 0x334155, pos: [0, 0.34, 1.4] });
      break;
    }

    case 'stapler': {
      add({ geo: new THREE.BoxGeometry(4.4, 0.45, 1.45), color: PALETTE.charcoal, pos: [0, 0.225, 0] });
      add({ geo: new THREE.BoxGeometry(1.1, 0.12, 0.9), color: PALETTE.silver, metal: true, pos: [1.4, 0.48, 0] });
      add({
        geo: new THREE.CylinderGeometry(0.42, 0.42, 1.4, 10),
        color: PALETTE.silver,
        metal: true,
        pos: [-1.7, 0.78, 0],
        rot: [Math.PI / 2, 0, 0],
      });
      add({ geo: new THREE.BoxGeometry(4.1, 0.75, 1.32), color: accent, pos: [0.15, 1.25, 0], rot: [0, 0, 0.11] });
      add({ geo: new THREE.BoxGeometry(1.2, 0.14, 1.1), color: PALETTE.charcoal, pos: [1.35, 1.8, 0], rot: [0, 0, 0.11] });
      break;
    }

    case 'coffee_mug': {
      const mugPts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(1.45, 0),
        new THREE.Vector2(1.52, 0.25),
        new THREE.Vector2(1.56, 3.0),
        new THREE.Vector2(1.48, 3.1),
        new THREE.Vector2(1.32, 3.1),
        new THREE.Vector2(1.28, 2.5),
        new THREE.Vector2(0, 2.5),
      ];
      const mugColor = variantIdx % 2 === 0 ? PALETTE.cream : accent;
      add({ geo: new THREE.LatheGeometry(mugPts, 16), color: mugColor });
      add({
        geo: new THREE.CylinderGeometry(1.58, 1.57, 0.48, 16, 1, true),
        color: variantIdx % 2 === 0 ? accent : PALETTE.sunflower,
        pos: [0, 1.55, 0],
      });
      add({
        geo: new THREE.CircleGeometry(1.32, 14),
        color: PALETTE.espresso,
        pos: [0, 2.68, 0],
        rot: [-Math.PI / 2, 0, 0],
      });
      add({
        geo: new THREE.TorusGeometry(0.82, 0.22, 8, 14, Math.PI * 1.2),
        color: mugColor,
        pos: [1.5, 1.55, 0],
        rot: [0, 0, -Math.PI * 0.6],
      });
      break;
    }

    case 'desk_lamp':
    default: {
      add({ geo: new THREE.CylinderGeometry(1.55, 1.9, 0.68, 16), color: accent, pos: [0, 0.34, 0] });
      add({ geo: new THREE.BoxGeometry(0.38, 0.22, 0.24), color: PALETTE.coral, pos: [0.85, 0.72, 0] });
      add({
        geo: new THREE.CylinderGeometry(0.14, 0.16, 2.6, 8),
        color: PALETTE.silver,
        metal: true,
        pos: [-0.35, 1.82, 0],
        rot: [0, 0, 0.28],
      });
      add({ geo: new THREE.SphereGeometry(0.28, 8, 8), color: PALETTE.charcoal, pos: [-0.7, 3.05, 0] });
      add({
        geo: new THREE.CylinderGeometry(0.12, 0.14, 2.1, 8),
        color: PALETTE.silver,
        metal: true,
        pos: [0.12, 3.72, 0],
        rot: [0, 0, -0.85],
      });
      add({
        geo: new THREE.ConeGeometry(1.18, 1.35, 14, 1, false),
        color: accent,
        pos: [1.02, 3.9, 0],
        rot: [0, 0, -0.35],
      });
      add({ geo: new THREE.SphereGeometry(0.38, 10, 10), color: 0xfef08a, pos: [1.08, 3.55, 0] });
      break;
    }
  }

  return {
    satin: mergePartBucket(satinParts),
    metal: mergePartBucket(metalParts),
  };
}

// =========================================================================
// Procedural CanvasTextures
// =========================================================================

export function createWoodDesktopTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = '#b98352';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const plankCount = 8;
  const plankH = size / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = ((p * 43) % 28) - 14;
    const r = 186 + toneShift;
    const g = 132 + Math.round(toneShift * 0.78);
    const b = 82 + Math.round(toneShift * 0.55);

    // Subtle longitudinal plank gradient for natural timber richness
    const grad = ctx.createLinearGradient(0, y0, size, y0 + plankH);
    grad.addColorStop(0, `rgb(${r - 6}, ${g - 5}, ${b - 4})`);
    grad.addColorStop(0.5, `rgb(${r + 6}, ${g + 4}, ${b + 3})`);
    grad.addColorStop(1, `rgb(${r - 4}, ${g - 3}, ${b - 3})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, plankH);

    // Fine organic wood grain fibers + matching bump lines
    for (let gIdx = 0; gIdx < 34; gIdx++) {
      const gy = y0 + (gIdx / 34) * plankH;
      const isDarkFiber = gIdx % 3 !== 1;
      ctx.strokeStyle = isDarkFiber
        ? 'rgba(92, 52, 22, 0.16)'
        : 'rgba(255, 226, 186, 0.14)';
      ctx.lineWidth = isDarkFiber ? 1.5 : 1.1;

      bCtx.strokeStyle = isDarkFiber ? 'rgba(65, 65, 65, 0.38)' : 'rgba(185, 185, 185, 0.25)';
      bCtx.lineWidth = 1.4;

      ctx.beginPath();
      bCtx.beginPath();
      ctx.moveTo(0, gy);
      bCtx.moveTo(0, gy);
      for (let x = 0; x <= size; x += 48) {
        const wave =
          Math.sin((x + p * 180 + gIdx * 42) * 0.008) * 4.2 +
          Math.cos((x * 0.022) + gIdx * 0.9) * 1.3;
        ctx.lineTo(x, gy + wave);
        bCtx.lineTo(x, gy + wave);
      }
      ctx.stroke();
      bCtx.stroke();
    }

    // Crisp recessed plank bevel seam
    ctx.fillStyle = 'rgba(68, 38, 16, 0.34)';
    ctx.fillRect(0, y0, size, 2.5);
    ctx.fillStyle = 'rgba(255, 232, 198, 0.14)';
    ctx.fillRect(0, y0 + 2.5, size, 1.5);

    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y0, size, 3);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.anisotropy = Math.min(8, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  bumpMap.anisotropy = Math.min(4, maxAnisotropy);

  return { map, bumpMap };
}

export function createStudioSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(220, 28, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x5b86b8) },
      horizonColor: { value: new THREE.Color(0xcbd9ea) },
      bottomColor: { value: new THREE.Color(0x8fa3ba) },
      sunDir: { value: new THREE.Vector3(44, 34, 24).normalize() },
      sunGlowColor: { value: new THREE.Color(0xffe6b8) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunGlowColor;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.65))
          : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.7));
        float sunAmt = max(dot(d, sunDir), 0.0);
        col += sunGlowColor * (pow(sunAmt, 6.0) * 0.28 + pow(sunAmt, 42.0) * 0.45);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export function createCuttingMatTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1f6f6d';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(230, 255, 248, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 16; i < 256; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 12);
    ctx.lineTo(i, 244);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12, i);
    ctx.lineTo(244, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(235, 255, 250, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 232, 232);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

export function createNotebookTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#cfe4f7';
  ctx.lineWidth = 1.2;
  for (let y = 28; y < 245; y += 14) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(246, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#f48989';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(39, 0);
  ctx.lineTo(39, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

export function createStickyBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#16a34a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 128, 512, 128);

  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(0, 110, 512, 36);

  const dots = [
    { x: 64, y: 64, r: 22, c: '#facc15' },
    { x: 192, y: 58, r: 20, c: '#0ea5e9' },
    { x: 320, y: 68, r: 22, c: '#facc15' },
    { x: 448, y: 58, r: 20, c: '#0ea5e9' },
    { x: 128, y: 192, r: 22, c: '#fef3c7' },
    { x: 256, y: 190, r: 22, c: '#facc15' },
    { x: 384, y: 192, r: 22, c: '#fef3c7' },
    { x: 32, y: 192, r: 18, c: '#facc15' },
  ];
  for (const d of dots) {
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#0f172a';
  for (let x = 16; x < 512; x += 64) {
    ctx.fillRect(x, 122, 24, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(35, 22, 12, 0.48)');
  grad.addColorStop(0.55, 'rgba(35, 22, 12, 0.2)');
  grad.addColorStop(1, 'rgba(35, 22, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function createGlowRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Soft outer + inner halo with a bright, crisp luminous core ring
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.06)');
  grad.addColorStop(0.50, 'rgba(255, 255, 255, 0.34)');
  grad.addColorStop(0.60, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.67, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(0.88, 'rgba(255, 255, 255, 0.12)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// Moving Desk Hazard: Wind-Up Clockwork Patrol Toy (Merged body + animated key & wheels)
// =========================================================================

export interface HazardVisual {
  group: THREE.Group;
  windupKey: THREE.Object3D;
  wheels: THREE.Object3D[];
}

export function createWindupHazard(lib: ItemAssetLibrary): HazardVisual {
  const group = new THREE.Group();

  // Merge static body parts into 1 satin mesh + 1 metal mesh!
  const bodySatin = mergePartBucket([
    {
      geo: new THREE.SphereGeometry(1.75, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      color: 0xef4444,
      pos: [0, 0.55, 0],
      scale: [0.95, 0.88, 1.32],
    },
    { geo: new THREE.BoxGeometry(2.7, 0.42, 4.1), color: PALETTE.charcoal, pos: [0, 0.55, 0] },
    { geo: new THREE.BoxGeometry(0.55, 0.08, 3.3), color: PALETTE.sunflower, pos: [0, 1.98, 0.1] },
    { geo: new THREE.SphereGeometry(0.32, 10, 10), color: 0xffffff, pos: [-0.62, 1.18, 1.92] },
    { geo: new THREE.SphereGeometry(0.32, 10, 10), color: 0xffffff, pos: [0.62, 1.18, 1.92] },
    { geo: new THREE.SphereGeometry(0.16, 8, 8), color: 0x111827, pos: [-0.62, 1.2, 2.18] },
    { geo: new THREE.SphereGeometry(0.16, 8, 8), color: 0x111827, pos: [0.62, 1.2, 2.18] },
  ]);
  if (bodySatin) {
    const m = new THREE.Mesh(bodySatin, lib.satinMat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  const bumperGeo = mergePartBucket([
    {
      geo: new THREE.TorusGeometry(1.15, 0.18, 8, 14, Math.PI),
      color: PALETTE.silver,
      metal: true,
      pos: [0, 0.55, 1.55],
      rot: [Math.PI / 2, 0, 0],
    },
  ]);
  if (bumperGeo) {
    const m = new THREE.Mesh(bumperGeo, lib.metalMat);
    m.castShadow = true;
    group.add(m);
  }

  // 4 Wheels sharing 1 merged wheel geometry
  const wheels: THREE.Object3D[] = [];
  const wheelMerged = mergePartBucket([
    { geo: new THREE.CylinderGeometry(0.56, 0.56, 0.34, 12), color: 0x1e293b, rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10), color: PALETTE.sunflower, rot: [0, 0, Math.PI / 2] },
  ]);
  const wheelPositions: [number, number, number][] = [
    [-1.48, 0.56, 1.2],
    [1.48, 0.56, 1.2],
    [-1.48, 0.56, -1.2],
    [1.48, 0.56, -1.2],
  ];
  if (wheelMerged) {
    for (const [wx, wy, wz] of wheelPositions) {
      const wMesh = new THREE.Mesh(wheelMerged, lib.satinMat);
      wMesh.position.set(wx, wy, wz);
      wMesh.castShadow = true;
      group.add(wMesh);
      wheels.push(wMesh);
    }
  }

  // Spinning Brass Wind-Up Key (1 merged mesh)
  const windupKey = new THREE.Group();
  windupKey.position.set(0, 2.05, -0.35);
  const keyGeo = mergePartBucket([
    { geo: new THREE.CylinderGeometry(0.14, 0.14, 1.05, 8), color: 0xf59e0b, metal: true, pos: [0, 0.5, 0] },
    { geo: new THREE.TorusGeometry(0.45, 0.11, 6, 12), color: 0xf59e0b, metal: true, pos: [-0.46, 1.02, 0] },
    { geo: new THREE.TorusGeometry(0.45, 0.11, 6, 12), color: 0xf59e0b, metal: true, pos: [0.46, 1.02, 0] },
  ]);
  if (keyGeo) {
    const km = new THREE.Mesh(keyGeo, lib.metalMat);
    km.castShadow = true;
    windupKey.add(km);
  }
  group.add(windupKey);

  return { group, windupKey, wheels };
}

// =========================================================================
// Arena Geometry (Merged static parts for ultra-low draw call count)
// =========================================================================

export const ARENA_W = 100;
export const ARENA_D = 70;
export const HALF_W = ARENA_W / 2;
export const HALF_D = ARENA_D / 2;

export const PLATFORM = {
  minX: 16,
  maxX: 46,
  minZ: -31,
  maxZ: -11,
  height: 4.2,
};

export const RAMP = {
  minX: 1,
  maxX: 16,
  minZ: -26,
  maxZ: -15,
  height: 4.2,
};

export interface LowDivider {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  height: number;
}

export const LOW_DIVIDERS: LowDivider[] = [
  { cx: -21, cz: -14, hx: 11, hz: 0.75, height: 1.15 },
  { cx: -14, cz: 16, hx: 0.75, hz: 9.5, height: 1.15 },
  { cx: 19, cz: 15, hx: 10, hz: 0.75, height: 1.15 },
];

// Clean, obstacle-free closed patrol roadway for the wind-up car
// Verified clear of all LOW_DIVIDERS, RAMP, PLATFORM, and starter runway.
export const HAZARD_TRACK_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-9, 0, -8),
    new THREE.Vector3(3, 0, -8.5),
    new THREE.Vector3(11.5, 0, -4),
    new THREE.Vector3(19, 0, 0.5),
    new THREE.Vector3(24, 0, 5.5),
    new THREE.Vector3(14, 0, 9.5),
    new THREE.Vector3(4, 0, 4.5),
    new THREE.Vector3(-6, 0, 1.0),
    new THREE.Vector3(-18, 0, -1.0),
    new THREE.Vector3(-22, 0, -6.0),
  ],
  true,
  'centripetal',
  0.5,
);

export const HAZARD_TRACK_SAMPLES: ReadonlyArray<{ x: number; z: number }> =
  HAZARD_TRACK_CURVE.getSpacedPoints(64).map((p) => ({ x: p.x, z: p.z }));

export function buildDeskArena(maxAnisotropy: number, lib: ItemAssetLibrary): THREE.Group {
  const arena = new THREE.Group();

  // 1. Main Wooden Desktop (100 x 70) with satin-varnish clearcoat & tactile grain bump map
  const { map: woodTex, bumpMap: woodBump } = createWoodDesktopTexture(maxAnisotropy);
  const deskMesh = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA_W, 3.0, ARENA_D),
    new THREE.MeshPhysicalMaterial({
      map: woodTex,
      bumpMap: woodBump,
      bumpScale: 0.055,
      roughness: 0.56,
      metalness: 0.03,
      clearcoat: 0.16,
      clearcoatRoughness: 0.34,
    }),
  );
  deskMesh.position.y = -1.5;
  deskMesh.receiveShadow = true;
  arena.add(deskMesh);

  // Exterior floor apron (deeper cool studio floor so the warm sunlit desk pops!)
  const roomFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 360),
    new THREE.MeshBasicMaterial({ color: 0x8ea3ba }),
  );
  roomFloor.rotation.x = -Math.PI / 2;
  roomFloor.position.y = -18;
  arena.add(roomFloor);

  // 2. Decorative Desk Mats
  const cuttingMat = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.06, 22),
    new THREE.MeshStandardMaterial({
      map: createCuttingMatTexture(maxAnisotropy),
      roughness: 0.75,
      metalness: 0.02,
    }),
  );
  cuttingMat.position.set(-28, 0.03, 18);
  cuttingMat.receiveShadow = true;
  arena.add(cuttingMat);

  // Collect all static matte & metallic arena trims/dividers/platform parts to merge into 2 draw calls!
  const arenaSatinParts: PartSpec[] = [
    // Navy blotter mat
    { geo: new THREE.BoxGeometry(28, 0.05, 18), color: 0x28384c, pos: [-26, 0.025, -18] },
  ];
  const arenaMetalParts: PartSpec[] = [];

  // 3. Brushed-Anodized Slate Aluminum Desk Trim + corner brass bolts
  const trimH = 2.6;
  const trimT = 1.6;
  arenaMetalParts.push(
    { geo: new THREE.BoxGeometry(ARENA_W + trimT * 2, trimH, trimT), color: 0x7c8ea6, pos: [0, trimH / 2 - 0.5, -HALF_D - trimT / 2] },
    { geo: new THREE.BoxGeometry(ARENA_W + trimT * 2, trimH, trimT), color: 0x7c8ea6, pos: [0, trimH / 2 - 0.5, HALF_D + trimT / 2] },
    { geo: new THREE.BoxGeometry(trimT, trimH, ARENA_D), color: 0x7c8ea6, pos: [-HALF_W - trimT / 2, trimH / 2 - 0.5, 0] },
    { geo: new THREE.BoxGeometry(trimT, trimH, ARENA_D), color: 0x7c8ea6, pos: [HALF_W + trimT / 2, trimH / 2 - 0.5, 0] },
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      arenaMetalParts.push({
        geo: new THREE.CylinderGeometry(0.45, 0.45, 0.35, 10),
        color: 0xd97706,
        pos: [sx * (HALF_W + trimT / 2), trimH - 0.45, sz * (HALF_D + trimT / 2)],
      });
    }
  }

  // 4. Low Walnut Desk Dividers with warm maple top rail
  for (const div of LOW_DIVIDERS) {
    arenaSatinParts.push(
      { geo: new THREE.BoxGeometry(div.hx * 2, div.height, div.hz * 2), color: 0x8b5a2b, pos: [div.cx, div.height / 2, div.cz] },
      { geo: new THREE.BoxGeometry(div.hx * 2 + 0.06, 0.14, div.hz * 2 + 0.06), color: 0xe8c39e, pos: [div.cx, div.height + 0.04, div.cz] },
    );
  }

  // 5. Raised Laptop / Keyboard Platform + Angled Ramp
  const platW = PLATFORM.maxX - PLATFORM.minX;
  const platD = PLATFORM.maxZ - PLATFORM.minZ;
  const platCX = (PLATFORM.minX + PLATFORM.maxX) / 2;
  const platCZ = (PLATFORM.minZ + PLATFORM.maxZ) / 2;

  arenaMetalParts.push({
    geo: new THREE.BoxGeometry(platW, PLATFORM.height, platD),
    color: 0xdbe2ea,
    pos: [platCX, PLATFORM.height / 2, platCZ],
  });

  // Keyboard base
  arenaSatinParts.push({
    geo: new THREE.BoxGeometry(15.5, 0.18, 7.2),
    color: 0x334155,
    pos: [platCX - 5.5, PLATFORM.height + 0.09, platCZ - 4.8],
  });

  // Keyboard keycaps merged right into the satin mesh (0 extra draw calls!)
  const rows = 5;
  const cols = 13;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let colHex = 0xf1f5f9;
      if (r === 0 && c === 0) colHex = PALETTE.coral;
      else if (r === 4 && c >= 4 && c <= 8) colHex = PALETTE.sky;
      else if (c === cols - 1) colHex = PALETTE.sunflower;
      arenaSatinParts.push({
        geo: new THREE.BoxGeometry(0.88, 0.16, 0.88),
        color: colHex,
        pos: [platCX - 12.1 + c * 1.1, PLATFORM.height + 0.22, platCZ - 7.1 + r * 1.12],
      });
    }
  }

  // Spiral Notebook Pad
  const notebook = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 0.18, 14.5),
    new THREE.MeshStandardMaterial({
      map: createNotebookTexture(maxAnisotropy),
      roughness: 0.72,
      metalness: 0.0,
    }),
  );
  notebook.position.set(platCX + 8.5, PLATFORM.height + 0.09, platCZ + 1.2);
  notebook.receiveShadow = true;
  arena.add(notebook);

  for (let i = 0; i < 10; i++) {
    arenaMetalParts.push({
      geo: new THREE.TorusGeometry(0.28, 0.06, 6, 10),
      color: 0x475569,
      pos: [platCX + 3.25, PLATFORM.height + 0.2, platCZ - 5.2 + i * 1.42],
    });
  }

  // Angled Aluminum Ramp + chevron stripes + rails
  const rampLen = RAMP.maxX - RAMP.minX;
  const rampW = RAMP.maxZ - RAMP.minZ;
  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(rampLen, 0);
  rampShape.lineTo(rampLen, RAMP.height);
  rampShape.closePath();

  arenaMetalParts.push({
    geo: new THREE.ExtrudeGeometry(rampShape, { depth: rampW, bevelEnabled: false }),
    color: 0xcbd5e1,
    pos: [RAMP.minX, 0, RAMP.minZ],
  });

  const rampAngle = Math.atan2(RAMP.height, rampLen);
  const rampHyp = Math.hypot(rampLen, RAMP.height);
  for (let i = 1; i <= 5; i++) {
    const frac = i / 6;
    arenaSatinParts.push({
      geo: new THREE.BoxGeometry(0.65, 0.06, rampW - 1.6),
      color: PALETTE.tangerine,
      pos: [RAMP.minX + frac * rampLen, frac * RAMP.height + 0.04, (RAMP.minZ + RAMP.maxZ) / 2],
      rot: [0, 0, rampAngle],
    });
  }
  for (const rz of [RAMP.minZ + 0.25, RAMP.maxZ - 0.25]) {
    arenaMetalParts.push({
      geo: new THREE.BoxGeometry(rampHyp, 0.35, 0.35),
      color: 0x64748b,
      pos: [(RAMP.minX + RAMP.maxX) / 2, RAMP.height / 2 + 0.12, rz],
      rot: [0, 0, rampAngle],
    });
  }

  // Add merged arena satin & metal meshes (2 draw calls total for all static structures!)
  const mergedArenaSatin = mergePartBucket(arenaSatinParts);
  if (mergedArenaSatin) {
    const m = new THREE.Mesh(mergedArenaSatin, lib.satinMat);
    m.castShadow = true;
    m.receiveShadow = true;
    arena.add(m);
  }
  const mergedArenaMetal = mergePartBucket(arenaMetalParts);
  if (mergedArenaMetal) {
    const m = new THREE.Mesh(mergedArenaMetal, lib.metalMat);
    m.castShadow = true;
    m.receiveShadow = true;
    arena.add(m);
  }

  // 6. Clean Patrol Roadway Line for Patrolling Wind-Up Hazard
  const trackCurvePts = HAZARD_TRACK_CURVE.getSpacedPoints(96).map(
    (p) => new THREE.Vector3(p.x, 0.04, p.z),
  );
  const trackLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(trackCurvePts),
    new THREE.LineDashedMaterial({
      color: 0xea580c,
      dashSize: 1.8,
      gapSize: 1.2,
      transparent: true,
      opacity: 0.5,
    }),
  );
  trackLine.computeLineDistances();
  arena.add(trackLine);

  return arena;
}
