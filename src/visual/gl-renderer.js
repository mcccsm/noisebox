// ─── SHADERS ──────────────────────────────────────────────────

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_atlas;
uniform sampler2D u_charTex;
uniform sampler2D u_colorTex;
uniform vec2 u_grid;
uniform vec2 u_atlasGrid;
uniform vec3 u_bg;
uniform vec2 u_resolution;
uniform vec2 u_cellSize;

void main() {
  vec2 pixel = v_uv * u_resolution;
  vec2 gridPx = u_grid * u_cellSize;
  if (pixel.x >= gridPx.x || pixel.y >= gridPx.y) {
    gl_FragColor = vec4(u_bg, 1.0);
    return;
  }
  vec2 cellF = pixel / u_cellSize;
  vec2 cell = floor(cellF);
  vec2 sub = fract(cellF);
  vec2 cellUV = (cell + 0.5) / u_grid;
  float charIdx = floor(texture2D(u_charTex, cellUV).r * 255.0 + 0.5);
  vec4 color = texture2D(u_colorTex, cellUV);
  float ac = mod(charIdx, u_atlasGrid.x);
  float ar = floor(charIdx / u_atlasGrid.x);
  vec2 atlasUV = (vec2(ac, ar) + sub) / u_atlasGrid;
  float mask = texture2D(u_atlas, atlasUV).r;
  gl_FragColor = vec4(mix(u_bg, color.rgb, mask * color.a), 1.0);
}`;

// ─── GL RENDERER ──────────────────────────────────────────────

export class GLRenderer {
  constructor(canvas) {
    const opts = { alpha: false, antialias: false, premultipliedAlpha: false };
    this.gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!this.gl) return;
    this._setup();
    this._atlasFont = 0;
    this._cw = 0;
    this._ch = 0;
    this._gridW = 0;
    this._gridH = 0;
  }

  get ok() { return !!this.gl; }

  _setup() {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VERT); gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, FRAG); gl.compileShader(fs);
    this.prog = gl.createProgram();
    gl.attachShader(this.prog, vs);
    gl.attachShader(this.prog, fs);
    gl.linkProgram(this.prog);
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) {
      console.error('GL link:', gl.getProgramInfoLog(this.prog));
      this.gl = null; return;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    this.vbo = buf;
    this.aPos = gl.getAttribLocation(this.prog, 'a_pos');
    this.loc = {};
    for (const u of ['u_atlas','u_charTex','u_colorTex','u_grid','u_atlasGrid','u_bg','u_resolution','u_cellSize'])
      this.loc[u] = gl.getUniformLocation(this.prog, u);
    this.tex = { atlas: this._mkTex(), char: this._mkTex(), color: this._mkTex() };
  }

  _mkTex() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  atlas(fontSize, chars, cw, ch) {
    if (!this.gl || this._atlasFont === fontSize) return;
    this._atlasFont = fontSize;
    this._cw = cw; this._ch = ch;
    const n = chars.length;
    const gc = Math.ceil(Math.sqrt(n));
    const gr = Math.ceil(n / gc);
    this._agc = gc; this._agr = gr;
    const oc = document.createElement('canvas');
    oc.width = gc * cw; oc.height = gr * ch;
    const ctx = oc.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, oc.width, oc.height);
    ctx.font = `${fontSize}px 'Courier New', monospace`;
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#fff';
    chars.forEach((c, i) => {
      ctx.fillText(c, (i % gc) * cw, (Math.floor(i / gc) + 1) * ch);
    });
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex.atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, oc);
  }

  draw(charData, colorData, cols, rows, bg, canvasW, canvasH) {
    const gl = this.gl;
    if (!gl) return;
    const resized = cols !== this._gridW || rows !== this._gridH;
    this._gridW = cols; this._gridH = rows;

    gl.bindTexture(gl.TEXTURE_2D, this.tex.char);
    if (resized) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, cols, rows, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, charData);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.LUMINANCE, gl.UNSIGNED_BYTE, charData);

    gl.bindTexture(gl.TEXTURE_2D, this.tex.color);
    if (resized) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, colorData);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, colorData);

    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.atlas);
    gl.uniform1i(this.loc.u_atlas, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.char);
    gl.uniform1i(this.loc.u_charTex, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.color);
    gl.uniform1i(this.loc.u_colorTex, 2);

    gl.uniform2f(this.loc.u_grid, cols, rows);
    gl.uniform2f(this.loc.u_atlasGrid, this._agc, this._agr);
    gl.uniform3f(this.loc.u_bg, bg[0] / 255, bg[1] / 255, bg[2] / 255);
    gl.uniform2f(this.loc.u_resolution, canvasW, canvasH);
    gl.uniform2f(this.loc.u_cellSize, this._cw, this._ch);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

// ─── CANVAS 2D FALLBACK ──────────────────────────────────────

export function drawCanvas2D(ctx, charData, colorData, cols, rows, bg, fontSize, cw, ch, chars) {
  ctx.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.font = `${fontSize}px 'Courier New', monospace`;
  ctx.textBaseline = 'bottom';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const ci = i * 4;
      const a = colorData[ci + 3];
      if (a < 1) continue;
      ctx.fillStyle = `rgba(${colorData[ci]},${colorData[ci+1]},${colorData[ci+2]},${a / 255})`;
      ctx.fillText(chars[charData[i]] || ' ', x * cw, y * ch + ch);
    }
  }
}
