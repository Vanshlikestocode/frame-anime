// One full-screen WebGL pass: camera everywhere, anime (or the on-device cel look) inside the frame,
// and the red-pencil glow along the frame edge.
const VS = `attribute vec2 p; varying vec2 vUv;
void main() { vUv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;

const FS = `precision highp float;
varying vec2 vUv;
uniform sampler2D uCam, uAnime;
uniform vec4 uMap;
uniform vec2 uRes, uTexel, uQ0, uQ1, uQ2, uQ3;
uniform float uShow, uMode, uDpr;
uniform vec3 uGlow;

float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
float lum(vec2 t) { return luma(texture2D(uCam, t).rgb); }
float cross2(vec2 e, vec2 d) { return e.x * d.y - e.y * d.x; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a; return length(p - a - e * clamp(dot(p - a, e) / dot(e, e), 0., 1.)); }

// On-device cel look: four flat tone bands with the hue kept, punchier colour, ink lines from a Sobel edge.
vec3 cel(vec2 t) {
  vec3 c = texture2D(uCam, t).rgb;
  vec2 o = uTexel * 1.5;
  float tl = lum(t - o), tc = lum(t + vec2(0., -o.y)), tr = lum(t + vec2(o.x, -o.y));
  float ml = lum(t + vec2(-o.x, 0.)), mr = lum(t + vec2(o.x, 0.));
  float bl = lum(t + vec2(-o.x, o.y)), bc = lum(t + vec2(0., o.y)), br = lum(t + o);
  float gx = (tr + 2. * mr + br) - (tl + 2. * ml + bl);
  float gy = (bl + 2. * bc + br) - (tl + 2. * tc + tr);
  float edge = smoothstep(.2, .45, length(vec2(gx, gy)));
  float L = luma(c);
  vec3 col = c * ((floor(L * 4.) + .6) / 4. / max(L, .03));
  col = mix(vec3(luma(col)), col, 1.5);
  return mix(clamp(col, 0., 1.), vec3(.11, .1, .09), edge);
}

void main() {
  vec2 t = uMap.zw + vUv * uMap.xy;
  vec3 col = texture2D(uCam, t).rgb;
  if (uShow > 0.) {
    vec2 p = vUv * uRes, a = uQ0 * uRes, b = uQ1 * uRes, c = uQ2 * uRes, d = uQ3 * uRes;
    bool inside = cross2(b - a, p - a) >= 0. && cross2(c - b, p - b) >= 0. && cross2(d - c, p - c) >= 0. && cross2(a - d, p - d) >= 0.;
    if (inside) col = mix(col, uMode > 1.5 ? cel(t) : texture2D(uAnime, t).rgb, uShow);
    float dist = min(min(seg(p, a, b), seg(p, b, c)), min(seg(p, c, d), seg(p, d, a)));
    col = mix(col, uGlow, exp(-dist / (9. * uDpr)) * .8 * uShow);
    col = mix(col, vec3(1., .97, .93), (1. - smoothstep(1. * uDpr, 2. * uDpr, dist)) * uShow);
  }
  gl_FragColor = vec4(col, 1.);
}`;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) throw new Error('webgl');
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  // iOS can drop the GL context when the tab goes to the background; reloading is the reliable recovery.
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(prog, n);
  const U = Object.fromEntries(['uCam', 'uAnime', 'uMap', 'uRes', 'uTexel', 'uQ0', 'uQ1', 'uQ2', 'uQ3', 'uShow', 'uMode', 'uDpr', 'uGlow'].map((n) => [n, u(n)]));
  const tex = [0, 1].map((unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  });
  gl.uniform1i(U.uCam, 0); gl.uniform1i(U.uAnime, 1);
  gl.uniform3f(U.uGlow, 194 / 255, 54 / 255, 31 / 255); // red pencil #C2361F

  return function draw({ cam, anime, map, quad, show, mode, dpr }) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cam);
    if (anime && show > 0) { gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, anime); }
    gl.uniform4fv(U.uMap, map);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform2f(U.uTexel, 1 / cam.videoWidth, 1 / cam.videoHeight);
    quad.forEach((q, i) => gl.uniform2f(U['uQ' + i], q[0], q[1]));
    gl.uniform1f(U.uShow, show); gl.uniform1f(U.uMode, mode); gl.uniform1f(U.uDpr, dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
