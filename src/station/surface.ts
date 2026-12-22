// The exterior shader, solar shadow map, reflected horizon and running lights.
import {
  DepthTexture, Matrix4, MeshDepthMaterial, NearestFilter, OrthographicCamera, ShaderMaterial, Vector3, WebGLRenderTarget,
  type Scene, type WebGLRenderer,
} from 'three';

const sun = new Vector3(-.54, .37, -.88).normalize();

export function shadow(renderer: WebGLRenderer, scene: Scene, size: number) {
  const depth = new DepthTexture(size, size);
  depth.minFilter = depth.magFilter = NearestFilter;
  const target = new WebGLRenderTarget(size, size, { depthTexture: depth });
  const material = new MeshDepthMaterial({ colorWrite: false });
  const camera = new OrthographicCamera(-272, 272, 272, -272, 50, 1150);
  camera.position.copy(sun).multiplyScalar(600);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const projection = new Matrix4();
  let spin = NaN, extent = NaN;
  return {
    uniforms: { depthField: { value: depth }, sunMatrix: { value: projection }, solar: { value: sun }, pixel: { value: 1 / size } },
    cast(angle: number, spread: number) {
      if (spin === angle && spread === extent) return;
      spin = extent = NaN;
      const bound = 258 + 180 * spread;
      camera.left = camera.bottom = -bound;
      camera.right = camera.top = bound;
      camera.updateProjectionMatrix();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const before = scene.overrideMaterial, previous = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      try {
        scene.overrideMaterial = material;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        spin = angle;
        extent = spread;
      } finally {
        scene.overrideMaterial = before;
        renderer.setRenderTarget(previous, face, mip);
      }
    },
    dispose() {
      material.dispose();
      target.dispose();
      depth.dispose();
    },
  };
}

export function surface(light: ReturnType<typeof shadow>, selected = 0) {
  return new ShaderMaterial({
    vertexColors: true,
    uniforms: { selected: { value: selected }, ...light.uniforms },
    vertexShader: `
      varying vec3 n;
      varying vec3 p;
      varying vec3 albedo;
      void main() {
        albedo = color.rgb;
        vec4 world = modelMatrix * vec4(position, 1.0);
        n = normalize(mat3(modelMatrix) * normal);
        p = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float selected;
      uniform sampler2D depthField;
      uniform float pixel;
      uniform mat4 sunMatrix;
      uniform vec3 solar;
      varying vec3 n;
      varying vec3 p;
      varying vec3 albedo;
      float visibility(vec3 unit, float cosine) {
        if (cosine <= 0.) return 0.;
        vec3 coord = (sunMatrix * vec4(p + unit * (.055 + pixel * 390. * (1. - cosine)), 1.)).xyz * .5 + .5;
        vec2 base = coord.xy / pixel - .5;
        vec2 off = fract(base);
        vec2 uv = (floor(base) + .5) * pixel;
        float weight = 0.;
        for (int i = 0; i <= 1; ++i) {
          for (int j = 0; j <= 1; ++j) {
            vec2 shift = vec2(float(i),float(j));
            vec2 f = 1. - abs(shift - off);
            float d = texture2D(depthField, uv + shift * pixel).x;
            weight += f.x * f.y * step(coord.z - .000065, d);
          }
        }
        return weight;
      }
      void main() {
        vec3 unit = normalize(n);
        vec3 eye = normalize(cameraPosition - p);
        vec3 side = normalize(vec3(.72, .24, -.61));
        vec3 limb = normalize(vec3(.15, -.87, -.38));
        float cosine = max(0., dot(solar, unit));
        float lit = visibility(unit, cosine);
        float earth = max(0., .46 + .62 * dot(limb, unit));
        vec3 bounce = vec3(.055, .073, .104) + vec3(.14, .27, .54) * earth +
            vec3(.14, .23, .34) * max(0., dot(side, unit)) + vec3(.115, .145, .18) * max(0., dot(unit, -side));
        vec3 reflection = reflect(-eye, unit);
        float rim = pow(1. - clamp(dot(unit, eye), 0., 1.), 3.);
        float spec = pow(max(0., dot(solar, reflection)), 105.);
        float fill = pow(max(0., dot(side, reflection)), 44.);
        float horizon = smoothstep(.22, .33, dot(limb, reflection)) * (1. - smoothstep(.33, .56, dot(limb, reflection)));
        float glaze = smoothstep(.08, .24, albedo.b) * (1. - smoothstep(.48, .7, albedo.r));
        vec3 metal = vec3(.032) + albedo * mix(.23, .64, glaze);
        vec3 light = albedo * (bounce + lit * cosine * vec3(3., 2.24, 1.55));
        light += metal * (lit * spec * vec3(19., 14., 9.) + vec3(.53, .77, 1.) * (horizon * .92 + fill * 1.2));
        light += (metal + .03) * rim * vec3(.19, .37, .62);
        if (max(albedo.b, albedo.r) > .985) light += 2.4 * albedo * albedo + .25 * albedo;
        light += selected * rim * vec3(.009, .068, .088);
        gl_FragColor = vec4(light, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
