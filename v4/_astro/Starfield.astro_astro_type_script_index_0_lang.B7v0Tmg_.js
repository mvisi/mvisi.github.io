function e(e){let t=document.createElement(`canvas`);t.width=t.height=1;let n=t.getContext(`2d`,{willReadFrequently:!0}),r=document.createElement(`span`);r.style.color=e,document.body.append(r);let i=getComputedStyle(r).color;if(r.remove(),!n)return[0,0,0];n.fillStyle=i,n.fillRect(0,0,1,1);let[a=0,o=0,s=0]=n.getImageData(0,0,1,1).data;return[a/255,o/255,s/255]}function t(e,t,n){let r=e.createShader(t);return r?(e.shaderSource(r,n),e.compileShader(r),r):null}function n(n){let r=n.getContext(`webgl`,{premultipliedAlpha:!1}),i=r?.createProgram(),a=r&&t(r,r.VERTEX_SHADER,`
    attribute vec2 position;
    void main() { gl_Position = vec4(position, 0.0, 1.0); }
  `),o=r&&t(r,r.FRAGMENT_SHADER,`
    precision highp float;
    uniform vec2 resolution;
    uniform float time;
    uniform vec3 dim;
    uniform vec3 bright;

    const float STEPS = 2.0;   // palette steps above the background
    const float LEVELS = 33.0; // tones the field snaps to before dithering
    const float DRIFT = 0.6;   // cells per second for the nearest layer
    const float TWINKLE = 0.6;
    const float NEBULA = 0.5;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

    float snoise(vec2 v) {
      const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
      vec2 i = floor(v + dot(v, C.yy));
      vec2 x0 = v - i + dot(i, C.xx);
      vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec4 x12 = x0.xyxy + C.xxzz;
      x12.xy -= i1;
      i = mod(i, 289.0);
      vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
      vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
      m = m * m;
      m = m * m;
      vec3 x = 2.0 * fract(p * C.www) - 1.0;
      vec3 h = abs(x) - 0.5;
      vec3 ox = floor(x + 0.5);
      vec3 a0 = x - ox;
      m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
      vec3 g;
      g.x = a0.x * x0.x + h.x * x0.y;
      g.yz = a0.yz * x12.xz + h.yz * x12.yw;
      return 130.0 * dot(m, g);
    }

    float fbm(vec2 p) {
      float sum = 0.0;
      float amp = 0.5;
      mat2 rotate = mat2(0.8, -0.6, 0.6, 0.8);
      for (int i = 0; i < 4; i++) {
        sum += amp * snoise(p);
        p = rotate * p * 2.02 + vec2(11.3, 4.7);
        amp *= 0.5;
      }
      return clamp(0.5 + 0.5 * sum / 0.9375, 0.0, 1.0);
    }

    // 8x8 Bayer threshold, built from the 2x2 pattern [0 2; 3 1] one bit at a time.
    float bayer(vec2 cell) {
      vec2 p = mod(cell, 8.0);
      float value = 0.0;
      for (int i = 0; i < 3; i++) {
        vec2 b = mod(floor(p / exp2(float(i))), 2.0);
        value += (mod(b.x + b.y, 2.0) * 2.0 + b.y) * exp2(float(2 * (2 - i)));
      }
      return (value + 0.5) / 64.0;
    }

    float starLayer(vec2 cell, float grid, vec2 offset, float density, float peak, float seed) {
      vec2 q = cell + offset;
      vec2 id = floor(q / grid);
      vec2 local = floor(q - id * grid);
      if (hash21(id + seed) > density) return 0.0;
      vec2 at = floor(vec2(hash21(id + seed + 7.1), hash21(id + seed + 13.7)) * (grid - 2.0)) + 1.0;
      vec2 d = abs(local - at);
      float rate = 0.5 + 1.7 * hash21(id + seed + 5.3);
      float pulse = 0.5 + 0.5 * sin(time * rate + hash21(id + seed + 2.9) * 40.0);
      float b = peak * (0.45 + 0.55 * hash21(id + seed + 3.3));
      b *= mix(1.0, pulse, TWINKLE);
      float core = step(d.x + d.y, 0.5);
      // The brightest stars get a small cross, one step dimmer than the core.
      float arms = step(d.x + d.y, 1.5) * step(0.82, b) * (b - 1.0 / STEPS);
      return max(core * b, arms);
    }

    float field(vec2 uv) {
      vec2 cell = uv * resolution;
      vec2 travel = vec2(1.0, 0.0) * time * DRIFT; // drifting left

      float stars = starLayer(cell, 7.0, travel * 0.3, 0.32, 0.55, 0.0);
      stars = max(stars, starLayer(cell, 13.0, travel * 0.6, 0.42, 0.85, 41.0));
      stars = max(stars, starLayer(cell, 23.0, travel, 0.5, 1.0, 83.0));
      float snapped = max(floor(stars * STEPS + 0.35) / STEPS, 1.0 / STEPS);
      stars = stars > 0.12 ? snapped : 0.0;

      vec2 p = vec2(uv.x * resolution.x / resolution.y, uv.y) + travel * 0.15 / resolution.y;
      float haze = smoothstep(0.52, 0.95, fbm(p * 1.4 + vec2(2.3, 7.1)));
      return max(stars, haze * 0.22 * NEBULA);
    }

    void main() {
      vec2 cell = floor(gl_FragCoord.xy);
      vec2 uv = (cell + 0.5) / resolution;
      float tone = clamp(field(uv), 0.0, 1.0);
      tone = floor(tone * (LEVELS - 1.0) + 0.5) / (LEVELS - 1.0);

      float scaled = tone * STEPS;
      float index = floor(scaled);
      index = min(index + step(bayer(cell), scaled - index), STEPS);
      // Index 0 is the page background, left transparent.
      gl_FragColor = index < 0.5 ? vec4(0.0) : vec4(index < 1.5 ? dim : bright, 1.0);
    }
  `);if(!r||!i||!a||!o||(r.attachShader(i,a),r.attachShader(i,o),r.linkProgram(i),!r.getProgramParameter(i,r.LINK_STATUS)))return()=>{};r.useProgram(i),r.bindBuffer(r.ARRAY_BUFFER,r.createBuffer()),r.bufferData(r.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),r.STATIC_DRAW);let s=r.getAttribLocation(i,`position`);r.enableVertexAttribArray(s),r.vertexAttribPointer(s,2,r.FLOAT,!1,0,0);let c=r.getUniformLocation(i,`resolution`),l=r.getUniformLocation(i,`time`),u=r.getUniformLocation(i,`dim`),d=r.getUniformLocation(i,`bright`),f=r,p=matchMedia(`(prefers-reduced-motion: reduce)`);function m(){f.uniform3fv(u,e(`color-mix(in oklch, var(--accent) 45%, var(--background))`)),f.uniform3fv(d,e(`var(--accent)`))}function h(){n.width=Math.ceil(n.clientWidth/3),n.height=Math.ceil(n.clientHeight/3),f.viewport(0,0,n.width,n.height),f.uniform2f(c,n.width,n.height)}function g(e){f.uniform1f(l,e),f.drawArrays(f.TRIANGLES,0,3)}let _=0,v=0,y=!0;function b(e){_=requestAnimationFrame(b),e-v<33.333333333333336||(v=e,g(e/1e3))}function x(){cancelAnimationFrame(_),p.matches?g(6):y&&(_=requestAnimationFrame(b))}function S(){m(),h(),p.matches?g(6):g(performance.now()/1e3)}let C=new IntersectionObserver(([e])=>{y=e?.isIntersecting??!0,x()}),w=new ResizeObserver(S);return C.observe(n),w.observe(n),p.addEventListener(`change`,x),S(),x(),()=>{cancelAnimationFrame(_),C.disconnect(),w.disconnect(),p.removeEventListener(`change`,x)}}var r=()=>{};document.addEventListener(`astro:page-load`,()=>{r();let e=document.querySelector(`[data-starfield]`);r=e?n(e):()=>{}});