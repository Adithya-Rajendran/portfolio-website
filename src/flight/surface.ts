// Solar and planetary illumination for the live approach, with per-face exposure and filtered shadows.
export const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 face;
layout(location=3) in vec3 centre;
layout(location=4) in vec3 size;
layout(location=5) in vec4 quaternion;
layout(location=6) in float bore;
layout(location=7) in vec2 part;
layout(location=8) in vec4 ao;
layout(location=9) in vec2 cap;
uniform mat4 projection;
uniform vec2 phase[3];
uniform vec3 palette[64];
out vec3 p;
out vec2 radial;
out vec3 n;
out float exposure;
flat out vec3 base;
flat out vec3 finish;
vec3 turn(vec3 v) {
  vec3 q = quaternion.xyz;
  vec3 a = v + 2.0 * cross(q, cross(q, v) + quaternion.w * v);
  return a;
}
vec3 spin(vec3 v, vec2 cs) {
  return vec3(v.x, cs.x * v.yz + cs.y * vec2(-v.z, v.y));
}
void main() {
  vec2 cs = phase[int(part.y)];
  vec3 pos = vec3(vertex.xy * mix(1., bore, face.y), vertex.z);
  vec3 local = centre / 128. + turn(pos * size / 256.);
  radial = local.yz;
  p = spin(local, cs);
  gl_Position = projection * vec4(p, 1.);
  n = spin(turn(normalize(normal / size)), cs);
  int id = int(part.x) * 2;
  base = palette[id];
  finish = palette[id + 1];
  exposure = face.x < 4.0 ? ao[int(face.x)] : cap[int(face.x) - 4];
}`;

export const depth = `#version 300 es
precision highp float;
void main() {}
`;

export const fragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 eye;
uniform vec3 sun;
uniform vec3 down;
uniform vec3 right;
uniform vec3 up;
uniform mat4 solar;
uniform sampler2DShadow shade;
uniform float pixel;
in vec3 p;
in vec2 radial;
in vec3 n;
in float exposure;
flat in vec3 base;
flat in vec3 finish;
out vec4 result;
float visibility(vec3 N, float incidence) {
  if (pixel == 0.) return 1.;
  if (incidence < .001) return 0.;
  vec3 o = p + N * (.048 + (1. - incidence) * pixel * 330.);
  vec3 t = (solar * vec4(o, 1.)).xyz * .5 + .5;
  return texture(shade, t - vec3(0., 0., .00012));
}
vec3 navigationLight(vec3 p, float a) {
  vec3 color = p.x > 0. ? vec3(.27, .74, 1.) : vec3(1., .59, .25);
  float r = length(radial), d = abs(abs(p.x) - 42.);
  vec3 halo = color * color;
  if (r > 235.) {
    float angle = atan(radial.y, radial.x) * 11.459156;
    float edge = 1. - smoothstep(.2, 1.47, abs(r - 238.));
    float joint = abs(fract(angle) - .5);
    float lamp = 1. - smoothstep(.005, .059, abs(joint - .45));
    float pattern = 1. - smoothstep(.24, .48, abs(fract(angle * 5.) - .5));
    float windows = pattern * (.92 + .52 * sin(27.401 * floor(angle * 5.)));
    float inner = 1. - smoothstep(.1, 1.16, abs(d - 7.1));
    float lit = (.3 + windows) * inner;
    float outer = smoothstep(12.8, 14., d) * (edge + windows * .28);
    vec3 reflection = mix(halo, vec3(.84, .9, 1.), .22 + .16 * lamp);
    return reflection * (lit + outer) * (.57 + .59 * a) + vec3(.97, .84, .67) * lamp * .66 * outer;
  }
  float hub = max(1. - abs(d - 5.7) * .43, .27 * (1. - abs(d - 22.) * .34));
  float collar = smoothstep(17., 19.7, r) * (1. - smoothstep(20., 23., r));
  float duct = min(abs(d - 21.), abs(d - 17.5));
  float lift = .61 * (1. - smoothstep(.05, 1.42, abs(mod(r - 24.9, 15.75) - 2.))) * (1. - smoothstep(1.1, 2.6, duct));
  float fixtures = max(0., hub) * collar + lift * smoothstep(22., 28., r) * (1. - smoothstep(198., 206., r));
  return mix(halo, color, .28) * fixtures * (1.2 + .62 * a);
}
vec3 display(vec3 x) {
  x *= .92;
  vec3 mapped = x * (1.32 * x + .096) / (x * (1.32 * x + .94) + .13);
  float lift = max(max(x.r, x.g), x.b);
  return pow(mix(mapped, vec3(1), .48 * smoothstep(2., 18., lift)), vec3(.454545));
}
void main() {
  vec3 N = normalize(n), V = normalize(eye - p), R = reflect(-V, N);
  float rough = finish.x, metal = finish.y;
  float a = .10 + .90 * exposure;
  float c = max(0., dot(N, sun));
  float rim = pow(1. - clamp(dot(V, N), 0., 1.), 5.);
  float facing = max(0., dot(R, sun));
  float light = visibility(N, c);
  float earth = clamp(.41 + .64 * dot(N, down), 0., 1.);
  vec3 bounce = normalize(right * -1.2 + V + up * .6);
  vec3 fill = normalize(right + up * .2);
  float reflected = max(0., dot(N, fill));
  float soft = max(0., dot(N, bounce));
  vec3 sky = vec3(.006, .016, .023) + vec3(.13, .28, .43) * earth;
  sky += vec3(.19, .32, .51) * reflected + vec3(.175, .228, .277) * soft;
  sky += vec3(.055, .05, .047) * pow(max(0., dot(N, V)), 1.2);
  float h = dot(R, down);
  float band = exp(-abs(h - .13) * (14. - 8. * rough));
  float spec = pow(facing, mix(360., 32., rough));
  vec3 horizon = mix(vec3(.18, .42, .84), vec3(1., .56, .18), smoothstep(.0, .78, dot(R, right)));
  vec3 panorama = vec3(.015, .03, .042) + horizon * band * 1.55;
  panorama += vec3(.48, .69, 1.) * pow(max(0., dot(fill, R)), 8.);
  panorama += vec3(.67, .76, .9) * pow(max(0., dot(bounce, R)), 6.);
  float sunline = exp(-abs(h - .13) * 45.);
  panorama += vec3(.96, .95, .89) * sunline * (1.82 - rough);
  panorama += vec3(.21, .45, .64) * pow(max(0., dot(bounce, R)), 29.);
  vec3 metalTint = mix(vec3(.052), base, metal);
  vec3 solarTint = vec3(1., .81, .57) * light;
  vec3 flux = base * (1. - .86 * metal) * (sky * a + solarTint * c * 4.24);
  flux += mix(metalTint, vec3(1), rim) * (panorama * a + solarTint * spec * 21.);
  float flare = pow(max(0., dot(-V, sun)), 360.);
  flux += vec3(1., .46, .19) * (.23 + .36 * rim) * flare;
  if (abs(p.x) > 103. && length(p.yz) > 10.) {
    flux += base * vec3(.105, .118, .128) * (.42 + .58 * abs(N.y));
  }
  flux += navigationLight(p, a);
  flux += (.65 * vec3(.6, .81, 1.) + .44 * reflected) * rim * a;
  flux += finish.z > 1. ? base * mix(base, vec3(1.), .32) * min(11., .63 * finish.z) : base * finish.z;
  result = vec4(display(flux), 1.);
}`;
