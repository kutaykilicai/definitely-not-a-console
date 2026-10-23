/* PS5 boot intro, drawn live. Original code: a WebGL2 renderer that draws the whole sequence at the
   canvas's own pixel size (no video, so no compression artefacts, banding, blur or scaling).
   Everything is geometry and light, evaluated from the time t:
     - the lighting (blue discs, spotlight, floor haze) is a sum of soft Gaussian lights whose weights
       change over time (ps5-intro-data.js, measured from a recording of the real start-up),
     - dust and bokeh are particles on measured paths,
     - the text lines and the button (disc, rings, glow) are drawn as vector shapes.
   The sound is not made here: it is the user's own audio file, played in step with t.
   PS5Intro.model(t) is the plain-JS part (no GL, used by the tests); PS5Intro.create(canvas) draws. */
(function (root) {
  'use strict';
  const DATA = root.PS5INTRO_DATA || (typeof require === 'function' ? require('./ps5-intro-data.js') : null);
  const DW = 2560, DH = 1440;              // design size: all measured positions are in these pixels
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };

  // Piecewise linear curve [[t, v], ...]; flat outside. Binary search keeps it cheap per frame.
  function curve(list, t) {
    const n = list.length;
    if (t <= list[0][0]) return list[0][1];
    if (t >= list[n - 1][0]) return list[n - 1][1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (list[m][0] <= t) lo = m; else hi = m; }
    const a = list[lo], b = list[hi];
    return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0]));
  }

  // ---------- the plain model (no GL) ----------
  const F = DATA.field, NA = F.atoms.length, R = F.R;
  const FADE = DATA.fadeOut;
  const fade = (t) => 1 - Math.pow(clamp((t - FADE.t0) / FADE.len), FADE.pow);
  const coefOut = new Float32Array(NA * 4);
  // Weight (r, g, b) of every light at time t: sum over the R time curves.
  function fieldCoefs(t, out) {
    out = out || coefOut;
    const a = new Float64Array(R);
    for (let r = 0; r < R; r++) a[r] = curve(F.curves[r], t);
    for (let k = 0; k < NA; k++) {
      let x = 0, y = 0, z = 0; const c = F.coef[k];
      for (let r = 0; r < R; r++) { const w = a[r], q = c[r]; x += w * q[0]; y += w * q[1]; z += w * q[2]; }
      out[k * 4] = x / 255; out[k * 4 + 1] = y / 255; out[k * 4 + 2] = z / 255; out[k * 4 + 3] = 0;
    }
    return out;
  }
  // Colour of the lighting at design position (x, y), 0..255 (CPU twin of the shader; used by tests).
  function fieldAt(t, x, y) {
    const c = fieldCoefs(t, new Float32Array(NA * 4)); const px = x / DW, py = y / DW; const o = [0, 0, 0];
    for (let k = 0; k < NA; k++) {
      const [cx, cy, sx, sy, rot, p] = F.atoms[k]; const dx = px - cx, dy = py - cy, cs = Math.cos(rot), sn = Math.sin(rot);
      const u = (dx * cs + dy * sn) / sx, v = (-dx * sn + dy * cs) / sy; let q = u * u + v * v; if (p > 3) q = q * q;
      const g = Math.exp(-0.5 * q);
      o[0] += c[k * 4] * g * 255; o[1] += c[k * 4 + 1] * g * 255; o[2] += c[k * 4 + 2] * g * 255;
    }
    return o;
  }

  const BT = DATA.button;
  const cycle = (t) => (t < BT.c1 - 0.4 ? -1 : t < BT.c2 - 0.4 ? 0 : 1);
  // Button state at t: disc level, the two rings, the glow knots (everything in design pixels).
  function buttonModel(t) {
    const out = { on: false, disc: 0, ringA: null, ringB: null, glow: new Float32Array(BT.KN.length), fade: 1 };
    if (t < BT.on) return out;
    out.on = true;
    const cy = cycle(t); const tau = t - (cy === 1 ? BT.c2 : BT.c1);
    const gf = t > 13.8 ? curve(BT.fade, t) : 1; out.fade = gf;
    out.disc = (tau > -0.2 && tau < 0.5 ? curve(BT.disc, tau) : 1) * gf;
    if (tau >= 0 && tau < 0.85) { const al = curve(BT.Apk, tau) / 254.4; if (al > 0.01) out.ringA = { rc: curve(BT.A.map((p) => [p[0], p[1]]), tau), hw: curve(BT.A.map((p) => [p[0], p[2]]), tau), alpha: Math.min(1, al) * gf }; }
    if (tau >= 0.2 && tau < 1.9) { const al = curve(BT.Balpha, tau); if (al > 0.01) out.ringB = { rc: curve(BT.B.map((p) => [p[0], p[1]]), tau), hw: curve(BT.B.map((p) => [p[0], p[2]]), tau), alpha: al * gf }; }
    if (tau > -0.05 && tau < 2.3) for (let k = 0; k < BT.KN.length; k++) out.glow[k] = Math.max(0, curve(BT.knots[k], tau)) * gf;
    return out;
  }
  const TX = DATA.text;
  const textAlpha = (i, t) => curve(TX[i].alpha, t);

  const PS = DATA.particles; const NP = PS.length;
  // Particle i at t: { x, y (design px), r (radius px), amp, rgb } or null when it is not there.
  function particleAt(i, t) {
    const p = PS[i]; const t0 = p[0], t1 = p[1];
    if (t < t0 - 0.03 || t > t1 + 0.03) return null;
    const d = t - t0; const life = Math.max(t1 - t0, 1e-3), s = clamp(d / life);
    const env = clamp((t - (t0 - 0.03)) / 0.05) * clamp(((t1 + 0.03) - t) / 0.05);
    const amp = (s < 0.5 ? p[9] + (p[10] - p[9]) * (s / 0.5) : p[10] + (p[11] - p[10]) * ((s - 0.5) / 0.5)) * env;
    return { x: (p[2] + p[4] * d + 0.5 * p[6] * d * d) * DW, y: (p[3] + p[5] * d + 0.5 * p[7] * d * d) * DW, sigma: p[8] * DW, amp, rgb: [p[12], p[13], p[14]] };
  }
  // Glints: the short-lived sparkles of the first seconds. Every 30 fps picture has its own set; they are
  // stored as 9 bytes each (x, y in 1/16 px, radius in 1/8 px, flat flag, peak r g b) in the data file.
  const SP = DATA.spark;
  let spBytes = null;
  function spDecode() {
    if (spBytes) return spBytes;
    const bin = typeof atob === 'function' ? atob(SP.b64) : Buffer.from(SP.b64, 'base64').toString('binary');
    spBytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) spBytes[i] = bin.charCodeAt(i);
    return spBytes;
  }
  // Content frame (30 fps pictures, shown for two 60 fps frames) at time t.
  const glintFrame = (t) => Math.floor((t * 60 - 1 + 1e-6) / 2);
  // The glints of one picture as records [x, y, radius (design px), flat, r, g, b].
  function sparkles(t, out) {
    out = out || []; out.length = 0;
    const c = glintFrame(t) - SP.c0; if (c < 0 || c >= SP.off.length - 1) return out;
    const by = spDecode(); const dv = new DataView(by.buffer, by.byteOffset, by.byteLength);
    for (let k = SP.off[c]; k < SP.off[c + 1]; k++) { const o = k * 9; out.push([dv.getUint16(o, true) / 16, dv.getUint16(o + 2, true) / 16, by[o + 4] / 8, by[o + 5], by[o + 6], by[o + 7], by[o + 8]]); }
    return out;
  }
  function model(t) {
    return { t, fade: fade(t), text: [textAlpha(0, t), textAlpha(1, t)], button: buttonModel(t), sparkles: sparkles(t).length };
  }

  // ---------- WebGL ----------
  const VS_FULL = `#version 300 es
  precision highp float; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

  const FS_FIELD = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D;
  uniform sampler2D uAtoms; uniform sampler2D uCoef; uniform int uN; uniform vec2 uRes; uniform float uGain;
  out vec4 o;
  void main(){
    vec2 P = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes.x;
    vec3 acc = vec3(0.0);
    for (int k = 0; k < uN; k++) {
      vec3 c = texelFetch(uCoef, ivec2(k, 0), 0).rgb;
      if (dot(c, c) < 1e-9) continue;
      vec4 a0 = texelFetch(uAtoms, ivec2(0, k), 0), a1 = texelFetch(uAtoms, ivec2(1, k), 0);
      vec2 d = P - a0.xy; float u = d.x*a1.x + d.y*a1.y, v = d.x*a1.z + d.y*a1.w; float q = u*u + v*v;
      if (a0.z > 3.0) q *= q;
      acc += c * exp(-0.5*q);
    }
    o = vec4(max(acc, 0.0) * uGain, 1.0);
  }`;

  const VS_PART = `#version 300 es
  precision highp float;
  layout(location=0) in vec4 aA;   // t0, t1, x0, y0
  layout(location=1) in vec4 aB;   // vx, vy, ax, ay
  layout(location=2) in vec4 aC;   // sigma, amp0, amp1, amp2
  layout(location=3) in vec4 aD;   // colour, shape exponent
  uniform float uT; uniform vec2 uRes; uniform float uAmp; uniform float uGain; uniform float uSharp;
  out vec2 vD; out vec4 vCol; out float vK;
  void main(){
    vec2 q = vec2((gl_VertexID & 1) == 0 ? -1.0 : 1.0, (gl_VertexID & 2) == 0 ? -1.0 : 1.0);
    float t0 = aA.x, t1 = aA.y; float d = uT - t0;
    float pad = uSharp > 0.5 ? 0.0 : 0.03;
    if (uT < t0 - pad || uT >= t1 + pad) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vD = vec2(0.0); vK = 0.0; return; }
    float life = max(t1 - t0, 0.001), s = clamp(d / life, 0.0, 1.0);
    float env = uSharp > 0.5 ? 1.0 : clamp((uT - (t0 - 0.03)) / 0.05, 0.0, 1.0) * clamp(((t1 + 0.03) - uT) / 0.05, 0.0, 1.0);
    float amp = (s < 0.5 ? mix(aC.y, aC.z, s*2.0) : mix(aC.z, aC.w, (s-0.5)*2.0)) * env * uAmp;
    vec2 c = aA.zw + aB.xy*d + 0.5*aB.zw*d*d;           // width units (x/W, y/W), y down
    float px = 1.0 / uRes.x;                              // one pixel in width units
    float se2 = aC.x*aC.x + 0.08*px*px*0.0 + (0.30*px)*(0.30*px);
    float se = sqrt(se2);
    float peak = amp * (aC.x*aC.x) / se2;
    float hs = (aD.w > 3.0 ? 1.9 : 3.4)*se + px;                               // quad half size
    vec2 pos = c + q*hs;
    gl_Position = vec4(pos.x*2.0 - 1.0, 1.0 - 2.0*pos.y*uRes.x/uRes.y, 0.0, 1.0);
    vD = q*hs/se; vCol = vec4(aD.rgb*peak/255.0*uGain, 1.0); vK = aD.w;
  }`;
  const FS_PART = `#version 300 es
  precision highp float; in vec2 vD; in vec4 vCol; in float vK; out vec4 o;
  void main(){ float d = length(vD); float g = vK > 3.0 ? exp(-0.5*pow(d, vK)) : exp(-0.5*d*d); o = vec4(vCol.rgb*g, 0.0); }`;

  const VS_QUAD = `#version 300 es
  precision highp float; uniform vec4 uRect; uniform vec2 uRes; out vec2 vUV;
  void main(){ vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)); vUV = q;
    vec2 p = uRect.xy + q*uRect.zw;                      // pixels, top-left origin
    gl_Position = vec4(p.x/uRes.x*2.0 - 1.0, 1.0 - p.y/uRes.y*2.0, 0.0, 1.0); }`;

  const FS_TEXT = `#version 300 es
  precision highp float; precision highp sampler2D; in vec2 vUV; uniform sampler2D uTex; uniform float uA; uniform vec3 uCol; out vec4 o;
  void main(){ float a = texture(uTex, vUV).a * uA; o = vec4(uCol*a, a); }`;

  const KN = BT.KN;
  const FS_BTN = `#version 300 es
  precision highp float; precision highp sampler2D; in vec2 vUV;
  uniform vec2 uRes; uniform vec2 uC; uniform float uS; uniform float uR; uniform float uK[${KN.length}];
  uniform vec3 uRA; uniform vec3 uRB; uniform float uDisc; uniform sampler2D uGlyph; uniform float uGlyphOn; uniform float uHalf; uniform float uFade;
  const float KN[${KN.length}] = float[](${KN.map((v) => v.toFixed(1)).join(',')});
  out vec4 o;
  float ring(float r, vec3 p, float e){ if (p.z <= 0.0) return 0.0; float a = p.x - p.y, b = p.x + p.y;
    float u = clamp((r-(a-e))/(2.0*e),0.0,1.0), w = clamp((r-(b-e))/(2.0*e),0.0,1.0); return p.z*((u*u*(3.0-2.0*u)) - (w*w*(3.0-2.0*w))); }
  void main(){
    vec2 p = (gl_FragCoord.xy*vec2(1.0,-1.0) + vec2(0.0, uRes.y) - uC) / uS; float r = length(p);
    float G;
    if (r <= KN[0]) G = uK[0]; else { G = uK[${KN.length - 1}]; for (int i = 0; i < ${KN.length - 1}; i++) { if (r < KN[i+1]) { G = mix(uK[i], uK[i+1], (r-KN[i])/(KN[i+1]-KN[i])); break; } } }
    float e = 1.5;
    float ca = ring(r, uRA, e), cb = ring(r, uRB, e);
    float aa = 0.5 / uS;
    float cover = clamp((uR - r)/(2.0*aa*1.2) + 0.5, 0.0, 1.0);
    float gl = 0.0; if (uGlyphOn > 0.5) { vec2 uv = p/(2.0*uHalf) + 0.5; gl = texture(uGlyph, uv).a; }
    float cd = cover * (1.0 - gl) * uDisc;
    float c = 1.0 - (1.0-ca)*(1.0-cb)*(1.0-cd);
    float g = G / 255.0;
    o = vec4(g*(1.0-c) + 0.998*c, 0.0, 0.0, c); o.gb = o.rr;
  }`;

  const FS_FINAL = `#version 300 es
  precision highp float; precision highp sampler2D; uniform sampler2D uTex; uniform vec2 uOut; uniform vec2 uIn; uniform float uSS; uniform float uSeed; out vec4 o;
  float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031 + uSeed); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  void main(){
    vec2 uv = gl_FragCoord.xy / uOut; vec3 c;
    if (uSS > 1.01) {
      vec2 d = 1.0 / uIn; float k = 1.0/3.0; c = vec3(0.0);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 off = vec2(float(i), float(j)) * k * (uIn/uOut) * d; c += texture(uTex, uv + off).rgb; }
      c /= 9.0;
    } else c = texture(uTex, uv).rgb;
    float n = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.0) - 1.0;       // triangular, +-1 level
    o = vec4(clamp(c + n/255.0, 0.0, 1.0), 1.0);
  }`;

  const FS_DIRECT_NOTE = null;
  function compile(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s)); return s; }
  function program(gl, vs, fs) { const p = gl.createProgram(); gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p)); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); const nm = a.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, a.name); } return { p, u }; }

  class Renderer {
    // opts: { quality: 'native' | 'ssaa', mark: {cx,cy,R,glyph:[[x,y,...]]} | null, fontFamily, maxSS }
    constructor(canvas, opts = {}) {
      this.canvas = canvas; this.opts = opts; this.mark = opts.mark || null;
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.keep });
      if (!gl) throw new Error('WebGL2 not available');
      this.gl = gl; this.lost = false;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; if (opts.onLost) opts.onLost(); });
      this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
      this.fieldP = program(gl, VS_FULL, FS_FIELD); this.partP = program(gl, VS_PART, FS_PART); this.textP = program(gl, VS_QUAD, FS_TEXT);
      this.btnP = program(gl, VS_QUAD, FS_BTN); this.finalP = program(gl, VS_FULL, FS_FINAL);
      this.vao = gl.createVertexArray();
      this.initAtoms(); this.initParticles();
      this.glyphTex = null; this.textTex = [null, null]; this.textInfo = [null, null]; this.fbo = null; this.fbTex = null;
      this.size = { w: 0, h: 0, iw: 0, ih: 0, ss: 1 }; this.frame = 0;
    }
    initAtoms() {
      const gl = this.gl, K = NA; const st = new Float32Array(K * 8);
      for (let k = 0; k < K; k++) { const [cx, cy, sx, sy, rot, p] = F.atoms[k]; const c = Math.cos(rot), s = Math.sin(rot);
        st.set([cx, cy, p, 0, c / sx, s / sx, -s / sy, c / sy], k * 8); }
      // two texels per atom: (cx,cy,p,0) and (a,b,c,d); texture 2 wide, K high
      this.atomTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.atomTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 2, K, 0, gl.RGBA, gl.FLOAT, st);
      this.coefTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.coefTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, K, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(K * 4));
      this.coef = new Float32Array(K * 4);
    }
    initParticles() {
      const gl = this.gl; const a = new Float32Array(NP * 16);
      for (let i = 0; i < NP; i++) { const p = PS[i]; const o = i * 16;
        a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = p[3]; a[o + 4] = p[4]; a[o + 5] = p[5]; a[o + 6] = p[6]; a[o + 7] = p[7];
        a[o + 8] = p[8]; a[o + 9] = p[9]; a[o + 10] = p[10]; a[o + 11] = p[11]; a[o + 12] = p[12]; a[o + 13] = p[13]; a[o + 14] = p[14]; a[o + 15] = p[15]; }
      this.partBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      gl.bindVertexArray(this.vao);
      const stride = 64; const at = (loc, n, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(loc, 1); };
      at(0, 4, 0); at(1, 4, 16); at(2, 4, 32); at(3, 4, 48);
      gl.bindVertexArray(null);
      // sparkle: a second VAO over a buffer that is refilled for every 30 fps picture
      this.sparkBuf = gl.createBuffer(); this.sparkVao = gl.createVertexArray(); this.sparkF = -1; this.sparkN = 0; this.sparkArr = new Float32Array(900 * 16); this.sparkList = [];
      gl.bindVertexArray(this.sparkVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf); gl.bufferData(gl.ARRAY_BUFFER, this.sparkArr.byteLength, gl.DYNAMIC_DRAW);
      at(0, 4, 0); at(1, 4, 16); at(2, 4, 32); at(3, 4, 48); gl.bindVertexArray(null);
    }
    // Size in device pixels of the canvas; ss = internal supersampling factor (1 = native).
    resize(w, h, ss = 1) {
      const gl = this.gl; w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
      if (this.canvas.width !== w) this.canvas.width = w; if (this.canvas.height !== h) this.canvas.height = h;
      const maxT = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (!this.hdr) ss = 1;
      let iw = Math.round(w * ss), ih = Math.round(h * ss);
      if (iw > maxT || ih > maxT) { ss = Math.min(maxT / w, maxT / h); iw = Math.round(w * ss); ih = Math.round(h * ss); }
      this.size = { w, h, iw, ih, ss: ss > 1.01 ? ss : 1 };
      if (this.fbo) { gl.deleteFramebuffer(this.fbo); gl.deleteTexture(this.fbTex); this.fbo = null; }
      if (this.hdr) {
        this.fbTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.fbTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, iw, ih, 0, gl.RGBA, gl.HALF_FLOAT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fbTex, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.hdr = false; gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.fbo = null; gl.deleteTexture(this.fbTex); this.size.iw = w; this.size.ih = h; this.size.ss = 1; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      this.buildTexts(); this.buildGlyph();
    }
    // Text lines and the PS glyph are rasterised once per size, at the size they are drawn at.
    buildTexts() {
      const gl = this.gl; const s = this.size.iw / DW;
      const fam = this.opts.fontFamily || 'MenuSans, "Segoe UI", sans-serif';
      for (let i = 0; i < 2; i++) {
        const T = TX[i]; const wDes = T.x1 - T.x0; const padD = 16;
        const cv = document.createElement('canvas'); const ctx = cv.getContext('2d');
        const poly = this.mark && this.mark.text && this.mark.text[i] && this.mark.text[i].length ? this.mark.text[i] : null;
        if (poly) {   // the user's own traced letters: exact shapes, filled at the size they are drawn at
          const W = Math.ceil((wDes + padD * 2) * s), H = Math.ceil((T.y1 - T.y0 + padD * 2) * s); cv.width = W; cv.height = H;
          ctx.setTransform(s, 0, 0, s, -(T.x0 - padD) * s, -(T.y0 - padD) * s); ctx.fillStyle = '#fff'; ctx.beginPath();
          for (const g of poly) { for (let k = 0; k < g.length; k += 2) { if (k === 0) ctx.moveTo(g[k], g[k + 1]); else ctx.lineTo(g[k], g[k + 1]); } ctx.closePath(); }
          ctx.fill('evenodd');
          let tex = this.textTex[i]; if (!tex) tex = this.textTex[i] = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          this.textInfo[i] = { x: (T.x0 - padD) * s, y: (T.y0 - padD) * s, w: W, h: H }; continue;
        }
        // font size so that the line is as wide as the measured one: solve on a probe size
        const probe = 100; ctx.font = `${this.opts.textWeight || 400} ${probe}px ${fam}`; const wp = ctx.measureText(T.str).width;
        const capD = (T.y1 - T.y0);                                  // ink height (ascender top to descender bottom), design px
        const fs = (probe * wDes / wp);                              // design px
        const W = Math.ceil((wDes + padD * 2) * s), H = Math.ceil((capD + padD * 2 + 20) * s);
        cv.width = W; cv.height = H; ctx.font = `${this.opts.textWeight || 400} ${fs * s}px ${fam}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        ctx.fillStyle = '#fff'; if ('fontKerning' in ctx) ctx.fontKerning = 'normal'; if ('textRendering' in ctx) ctx.textRendering = 'geometricPrecision';
        const base = (padD + (T.base != null ? T.base : capD * 0.82)) * s;
        ctx.fillText(T.str, padD * s, base);
        let tex = this.textTex[i]; if (!tex) tex = this.textTex[i] = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.textInfo[i] = { x: (T.x0 - padD) * s, y: (T.y0 - padD) * s + (T.dy || 0) * s, w: W, h: H };
      }
    }
    buildGlyph() {
      const gl = this.gl; const m = this.mark; if (!m || !m.glyph || !m.glyph.length) { this.glyphOn = false; return; }
      const s = this.size.iw / DW; const half = m.R + 3; const N = Math.max(64, Math.ceil(half * 2 * s * 2));
      const cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d'); const k = N / (half * 2);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); for (const g of m.glyph) { for (let i = 0; i < g.length; i += 2) { const x = g[i] * k + N / 2, y = g[i + 1] * k + N / 2; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); } ctx.fill('nonzero');
      if (!this.glyphTex) this.glyphTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.glyphTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.glyphOn = true; this.glyphHalf = half;
    }
    // Draw the frame at time t (seconds on the video's clock).
    renderAt(t) {
      const gl = this.gl; if (this.lost) return false; const { w, h, iw, ih, ss } = this.size; const s = iw / DW;
      const tuning = this.opts.tune || {};
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr ? this.fbo : null); gl.viewport(0, 0, iw, ih); gl.disable(gl.BLEND);
      // 1. lighting
      fieldCoefs(t, this.coef);
      gl.useProgram(this.fieldP.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.atomTex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.coefTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NA, 1, gl.RGBA, gl.FLOAT, this.coef);
      gl.uniform1i(this.fieldP.u.uAtoms, 0); gl.uniform1i(this.fieldP.u.uCoef, 1); gl.uniform1i(this.fieldP.u.uN, NA); gl.uniform2f(this.fieldP.u.uRes, iw, ih); gl.uniform1f(this.fieldP.u.uGain, 1);
      gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const gf = fade(t);
      // 2. dust and bokeh (additive)
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.partP.p); gl.uniform1f(this.partP.u.uT, t); gl.uniform2f(this.partP.u.uRes, iw, ih); gl.uniform1f(this.partP.u.uAmp, (tuning.amp != null ? tuning.amp : 1)); gl.uniform1f(this.partP.u.uGain, gf);
      gl.uniform1f(this.partP.u.uSharp, 0);
      gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, NP); gl.bindVertexArray(null);
      const sf = glintFrame(t);
      if (t >= 4.7 && t <= 14.5) {
        if (sf !== this.sparkF) {
          this.sparkF = sf; const L = sparkles(t, this.sparkList); const n = Math.min(L.length, 900); const arr = this.sparkArr; const f0 = (2 * sf + 1) / 60, f1 = (2 * sf + 3) / 60;
          for (let i = 0; i < n; i++) { const r = L[i], o = i * 16; const RS = 0.7, AS = 0.8; const flat = r[3] > 0.5; const sg = RS * (flat ? r[2] / 1.0678 : r[2] / 1.177);
            arr[o] = f0; arr[o + 1] = f1; arr[o + 2] = r[0] / DW; arr[o + 3] = r[1] / DW; arr[o + 4] = arr[o + 5] = arr[o + 6] = arr[o + 7] = 0; arr[o + 8] = Math.max(sg, 0.4) / DW;
            arr[o + 9] = arr[o + 10] = arr[o + 11] = 255; arr[o + 12] = AS * r[4] / 255; arr[o + 13] = AS * r[5] / 255; arr[o + 14] = AS * r[6] / 255; arr[o + 15] = flat ? 5 : 2; }
          gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr, 0, n * 16); this.sparkN = n;
        }
        if (this.sparkN) { gl.uniform1f(this.partP.u.uSharp, 1); gl.bindVertexArray(this.sparkVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.sparkN); gl.bindVertexArray(null); }
      }
      // 3. button
      const b = buttonModel(t);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (b.on) {
        const half = 210 * s; const cx = BT.cx * s, cy = BT.cy * s;
        gl.useProgram(this.btnP.p); const u = this.btnP.u;
        gl.uniform4f(u.uRect, cx - half, cy - half, half * 2, half * 2); gl.uniform2f(u.uRes, iw, ih); gl.uniform2f(u.uC, cx, cy); gl.uniform1f(u.uS, s); gl.uniform1f(u.uR, BT.R);
        gl.uniform1fv(u.uK, b.glow); gl.uniform3f(u.uRA, b.ringA ? b.ringA.rc : 0, b.ringA ? b.ringA.hw : 0, b.ringA ? b.ringA.alpha : 0);
        gl.uniform3f(u.uRB, b.ringB ? b.ringB.rc : 0, b.ringB ? b.ringB.hw : 0, b.ringB ? b.ringB.alpha : 0); gl.uniform1f(u.uDisc, b.disc);
        gl.uniform1f(u.uGlyphOn, this.glyphOn ? 1 : 0); gl.uniform1f(u.uHalf, this.glyphHalf || 60); gl.uniform1f(u.uFade, b.fade);
        gl.activeTexture(gl.TEXTURE2); if (this.glyphTex) gl.bindTexture(gl.TEXTURE_2D, this.glyphTex); gl.uniform1i(u.uGlyph, 2);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // 4. text
      gl.useProgram(this.textP.p);
      for (let i = 0; i < 2; i++) {
        const a = textAlpha(i, t); if (a <= 0.002) continue; const inf = this.textInfo[i]; const u = this.textP.u;
        gl.uniform4f(u.uRect, inf.x, inf.y, inf.w, inf.h); gl.uniform2f(u.uRes, iw, ih); const lv = (tuning.text != null ? tuning.text : 1);
        gl.uniform1f(u.uA, a); gl.uniform3f(u.uCol, TX[i].col[0] * lv, TX[i].col[1] * lv, TX[i].col[2] * lv);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.textTex[i]); gl.uniform1i(u.uTex, 3);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // 5. resolve (supersampling + dither)
      gl.disable(gl.BLEND);
      if (this.hdr) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
        gl.useProgram(this.finalP.p); const u = this.finalP.u; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.fbTex);
        gl.uniform1i(u.uTex, 4); gl.uniform2f(u.uOut, w, h); gl.uniform2f(u.uIn, iw, ih); gl.uniform1f(u.uSS, ss); gl.uniform1f(u.uSeed, (this.frame++ % 97) * 0.173);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return true;
    }
    readPixels() { const gl = this.gl; const { w, h } = this.size; const px = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; }
    destroy() { try { const ext = this.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch { /* */ } }
  }

  // GL available? (cheap probe on a throw-away canvas)
  function supported() {
    try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); const ok = !!gl; if (gl) { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } return ok; } catch { return false; }
  }
  root.PS5Intro = { DATA, DURATION: DATA.duration, model, fade, curve, fieldCoefs, fieldAt, buttonModel, textAlpha, particleAt, sparkles, count: NP, Renderer, supported, create: (canvas, opts) => new Renderer(canvas, opts) };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PS5Intro;
})(typeof window !== 'undefined' ? window : globalThis);
