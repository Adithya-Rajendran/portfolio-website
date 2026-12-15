// Resolution limits for the station and its floor reflections.
export function automaticResolution(query: URLSearchParams) {
  return !['tier', 'msaa', 'scale', 'fx', 'dpr'].some((key) => query.has(key));
}

export function softwareRenderer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  if (!ext) return false;
  const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  return /swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver/i.test(renderer);
}

export function screenRatio(width: number, height: number, dpr: number, mobile: boolean, software: boolean, stressed: boolean) {
  const cap = software ? 580_000 : stressed ? 810_000 : mobile ? 1_048_576 : 8_294_400;
  const ratio = Math.sqrt(cap / Math.max(1, width * height));
  return Math.min(2, dpr, ratio);
}

export function reflectionRatio(factor: number, tier: number, scale: number, effects: boolean) {
  if (!tier) return factor;
  const limit = !effects && scale < .65 ? .39 : scale < .75 ? .54 : 1;
  return Math.min(limit, factor * 1.3);
}
