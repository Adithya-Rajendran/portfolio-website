// Direct lighting for a base layer and clear finish under omnidirectional lamps.
export function pointPair(lamps: number) {
  return `void pointPair(vec3 W, vec3 N, vec3 V, vec3 F0, vec3 R, float rough, float coatR, bool coated, out vec3 base, out vec3 coat) {
    base = vec3(0.); coat = vec3(0.);
    float a = max(rough * rough, .002), b = max(coatR * coatR, .002);
    for (int i = 0; i < ${lamps}; i++) {
      vec3 lv = uLP[i] - W;
      float d2 = dot(lv, lv), d = sqrt(d2);
      if (dot(N, lv/d) <= 0.) continue;
      vec3 toRay = dot(lv, R)*R - lv;
      vec3 l = normalize(lv + toRay*clamp(uLS[i].x / max(length(toRay), 1e-4), 0., 1.));
      float delta = uLS[i].x / (2.*d), aw = clamp(a + delta, 0., 1.);
      base += ggx(N, V, l, F0, aw) * (a*a / (aw*aw)) * uLI[i] * (1./d2);
      if (coated) {
        float bw = clamp(b + delta, 0., 1.);
        coat += ggx(N, V, l, vec3(.04), bw) * (b*b / (bw*bw)) * uLI[i] * (1./d2);
      }
    }
  }`;
}
