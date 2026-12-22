// Build indexed surfaces directly in joint space. All parts of a joint sharing
// a material are drawn together, even when they have different pigments.
import * as THREE from 'three';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const tint = (color, strength = 1) => new THREE.Color(color).multiplyScalar(strength);

export class Sculpt {
  constructor() {
    this.batches = new Map();
  }

  surface(joint, material) {
    if (!this.batches.has(joint)) this.batches.set(joint, new Map());
    const surfaces = this.batches.get(joint);
    if (!surfaces.has(material)) surfaces.set(material, { positions: [], colors: [], indices: [], uv: [] });
    return surfaces.get(material);
  }

  // Sweep elliptical cross sections [x,y,z,width,depth,shade] along a spine.
  // Parallel transport keeps curved horns and blades from twisting at bends.
  sweep(joint, material, color, rings, sides = 8, widthAxis = [1, 0, 0]) {
    const { positions, colors, indices } = this.surface(joint, material);
    const centers = rings.map(([x, y, z]) => V(x, y, z));
    const width = V(...widthAxis), depth = V(), tangent = V(), prev = V();
    const pigment = tint(color);
    rings.forEach(([, , , w, h = w, shade = 1], i) => {
      tangent.subVectors(centers[Math.min(i + 1, rings.length - 1)], centers[Math.max(i - 1, 0)]).normalize();
      if (i) width.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(prev, tangent));
      else if (Math.abs(width.dot(tangent)) > 0.98) width.set(0, 1, 0);
      depth.crossVectors(tangent, width).normalize();
      width.crossVectors(depth, tangent);
      prev.copy(tangent);
      const base = positions.length / 3;
      for (let j = 0; j < sides; j++) {
        const angle = j * Math.PI * 2 / sides;
        const p = centers[i].clone().addScaledVector(width, Math.cos(angle) * w).addScaledVector(depth, Math.sin(angle) * h);
        positions.push(p.x, p.y, p.z);
        colors.push(pigment.r * shade, pigment.g * shade, pigment.b * shade);
        const a = base + j, b = base + (j + 1) % sides;
        if (i && rings[i - 1][3] > 0) indices.push(a - sides, b - sides, a);
        if (i && w > 0) indices.push(a, b - sides, b);
        if (j > 0 && j < sides - 1) {
          if (!i && w > 0) indices.push(base, b, a);
          if (i === rings.length - 1 && w > 0) indices.push(base, a, b);
        }
      }
    });
  }

  finish(castShadow = true) {
    const geometries = [];
    for (const [joint, surfaces] of this.batches) {
      for (const [material, { positions, colors, indices, uv }] of surfaces) {
        const geo = geometry({positions, colors, indices, uv});
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = castShadow;
        joint.add(mesh);
        geometries.push(geo);
      }
    }
    this.batches.clear();
    return geometries;
  }
}

function geometry({positions, colors, indices, uv}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Single profiles for instancing, and for parts with their own materials.
export function profile(rings, sides = 8, color = 0xffffff) {
  const sculpt = new Sculpt();
  sculpt.sweep(null, null, color, rings, sides);
  return geometry(sculpt.surface(null, null));
}
