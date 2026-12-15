// Batched instrument parts and anodized, enamel and luminous finishes for the two moving exhibits.
import * as THREE from 'three';
import { DIST, uMirror } from '../kit/index.ts';

const tau = Math.PI * 2;
const surface = {
  carbon: [4, 6, 10, 54], titanium: [81, 96, 116, 157], steel: [19, 28, 43, 178],
  ivory: [205, 204, 183, 37], ceramic: [141, 165, 185, 58], brass: [194, 72, 11, 149],
  copper: [173, 47, 9, 96], solar: [4, 22, 90, 180], glass: [5, 29, 46, 211],
  ice: [122, 205, 255, 237], lamp: [255, 255, 255, 255],
};
type Finish = keyof typeof surface;
type XYZ = [number, number, number];

export class Hull {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly finishes: number[] = [];
  private readonly indices: number[] = [];
  private readonly v = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly frame = new THREE.Matrix4();

  place(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.frame.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
  }

  roll(angle: number) { this.frame.makeRotationX(angle); }

  private vertex(point: THREE.Vector3, normal: THREE.Vector3, finish: Finish) {
    const p = point.applyMatrix4(this.frame), n = normal.transformDirection(this.frame);
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x * 127, n.y * 127, n.z * 127);
    const color = surface[finish];
    this.finishes.push(color[0], color[1], color[2], color[3]);
  }

  box(finish: Finish, x: number, y: number, z: number, w: number, h: number, d: number) {
    const size = [w / 2, h / 2, d / 2];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, k = (i + 2) % 3;
      for (const dir of [-1, 1]) {
        const base = this.positions.length / 3;
        for (let m = 0; m < 4; m++) {
          this.v.setComponent(i, dir * size[i]).setComponent(j, m & 1 ? size[j] : -size[j]).setComponent(k, m & 2 ? size[k] : -size[k]);
          this.vertex(this.v.add(this.center.set(x, y, z)), this.axis.set(0, 0, 0).setComponent(i, dir), finish);
        }
        if (dir > 0) this.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
        else this.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
  }

  rod(finish: Finish, a: XYZ, b: XYZ, radius: number, count = 8) {
    const base = this.positions.length / 3;
    this.orientation.setFromUnitVectors(this.up, this.axis.fromArray(b).sub(this.center.fromArray(a)).normalize());
    for (let i = 0; i < count; i++) {
      const t = tau * i / count, y = Math.cos(t), z = Math.sin(t);
      for (const p of [a, b]) {
        this.axis.set(y, 0, z).applyQuaternion(this.orientation);
        this.vertex(this.v.fromArray(p).addScaledVector(this.axis, radius), this.axis, finish);
      }
      const u = base + i * 2, v = base + ((i + 1) % count) * 2;
      this.indices.push(u, u + 1, v, v, u + 1, v + 1);
    }
    for (const endpoint of [a, b]) {
      const cap = this.positions.length / 3;
      for (let i = 0; i < count; i++) {
        const t = tau * i / count;
        this.v.set(Math.cos(t) * radius, 0, Math.sin(t) * radius).applyQuaternion(this.orientation).add(this.center.fromArray(endpoint));
        this.vertex(this.v, this.axis.set(0, endpoint === a ? -1 : 1, 0).applyQuaternion(this.orientation), finish);
        if (i >= 2) {
          if (endpoint === a) this.indices.push(cap, cap + i - 1, cap + i);
          else this.indices.push(cap, cap + i, cap + i - 1);
        }
      }
    }
  }

  lathe(finish: Finish, height: number, x0: number, r0: number, x1: number, r1: number, count = 24) {
    const base = this.positions.length / 3;
    for (let i = 0; i < count; i++) {
      const a = tau * i / count, c = Math.cos(a), s = Math.sin(a);
      this.vertex(this.v.set(x0, height + r0 * c, r0 * s), this.axis.set(r0 - r1, (x1 - x0) * c, (x1 - x0) * s), finish);
      this.vertex(this.v.set(x1, height + r1 * c, r1 * s), this.axis.set(r0 - r1, (x1 - x0) * c, (x1 - x0) * s), finish);
      const u = base + i * 2, v = base + ((i + 1) % count) * 2;
      if (r0) this.indices.push(u, v, u + 1);
      if (r1) this.indices.push(v, v + 1, u + 1);
    }
  }

  collar(finish: Finish, x: number, radius: number, width: number, bore: number, y = 0, n = 24) {
    const a = x - width / 2, b = x + width / 2;
    this.lathe(finish, y, a, bore, a, radius, n);
    this.lathe(finish, y, a, radius, b, radius, n);
    this.lathe(finish, y, b, radius, b, bore, n);
  }

  hoop(finish: Finish, radius: number, thickness: number, width: number, count = 64) {
    this.collar(finish, 0, radius, width, radius - thickness, 0, count);
    this.lathe(finish, 0, width / 2, radius - thickness, -width / 2, radius - thickness, count);
  }

  shape(finish: Finish, geometry: THREE.SphereGeometry | THREE.TorusGeometry) {
    const base = this.positions.length / 3;
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      this.vertex(this.v.fromBufferAttribute(position, i), this.axis.fromBufferAttribute(normal, i), finish);
    }
    for (const i of geometry.index!.array) this.indices.push(base + i);
    geometry.dispose();
  }

  globe(finish: Finish, radius: number, count = 24) {
    this.shape(finish, new THREE.SphereGeometry(radius, count, count / 2));
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(this.normals, 3, true));
    g.setAttribute('finish', new THREE.Uint8BufferAttribute(this.finishes, 4, true));
    g.setIndex(this.indices);
    return g;
  }
}

export function alloy(origin: THREE.Vector3, gold = false, gain = 1) {
  return new THREE.ShaderMaterial({
    name: 'Arcadia alloy',
    uniforms: { uMirror, origin: { value: origin }, gain: { value: gain }, accent: { value: gold ? new THREE.Color(3.6, 1., .07) : new THREE.Color(.04, 2.07, 3.4) } },
    vertexShader: `
      attribute vec4 finish;
      varying vec4 coat;
      varying vec3 vW, n;
      void main() {
        vec4 point = vec4(position, 1.);
        vec3 axis = normal;
        #ifdef USE_INSTANCING
          point = instanceMatrix * point;
          axis = mat3(instanceMatrix) * axis;
        #endif
        vW = (modelMatrix * point).xyz;
        n = mat3(modelMatrix) * axis;
        coat = finish;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
      }`,
    fragmentShader: `
      uniform float uMirror, gain;
      uniform vec3 accent, origin;
      varying vec4 coat;
      varying vec3 vW, n;
      void main() {
        vec3 N = normalize(n);
        vec3 V = normalize(cameraPosition - vW);
        vec3 R = reflect(-V, N);
        vec3 key = normalize(origin + vec3(3., 3.87, 3.) - vW);
        vec3 edge = normalize(origin + vec3(-4., 2.4, -2.) - vW);
        float gloss = coat.a;
        float fresnel = pow(1. - clamp(dot(N, V), 0., 1.), 4.);
        vec3 top = vec3(1.54, 1.23, .83);
        vec3 side = vec3(.35, .62, 1.12);
        vec3 light = vec3(.087, .115, .16) + top * max(0., dot(N, key)) + side * max(0., dot(N, edge));
        float roof = smoothstep(.16, .84, R.y) * (.12 + .88 * smoothstep(.52, .92, cos(R.z * 13. + R.x * 3.)));
        float strip = pow(max(0., dot(R, key)), 57.) + .67 * roof;
        float fill = pow(max(0., dot(R, edge)), 28.) + .2 * pow(1. - abs(R.y), 11.);
        vec3 color = coat.rgb * light * (1. - gloss * .48);
        color += (.043 + gloss * gloss * 1.68) * (top * strip + side * fill) * (.48 + coat.rgb);
        color += fresnel * vec3(.109,.184,.26);
        if (gloss > .9) color = gloss > .97 ? accent : 2.1 * coat.rgb;
        gl_FragColor = vec4(color * gain, 1.);
        ${DIST}
      }`,
  });
}
