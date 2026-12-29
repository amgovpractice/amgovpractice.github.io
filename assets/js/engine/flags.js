// The fifty flags around the Washington Monument. The laser caught them: 45 of the poles stand out in the survey, in a ring 37 meters from the center and 7.2 degrees apart,
// and there's room for exactly five more in the gaps. So the poles stand where they really stand. How tall they are comes from the survey too. The wind is made up.
import { FRAME, POINT } from './shaders.js';

const MANY = 50, OUT = 37, FIRST = 3.6, TALL = 7.6, HIGH = 1.55; // meters and degrees. HIGH is how tall each flag is. It's 1.9 times as long as that.
// Where the cloth is at one moment. Across goes from 0 to 1.9 and down from 0 to 1, both in flag heights. The fourth number is how much the cloth turns toward the light there.
const CLOTH = /* wgsl */`
fn cloth(pole: vec4f, across: f32, down: f32, time: f32) -> vec4f {
  let phase = pole.w * 6.2831853; let turn = 1.5 + 0.16 * sin(time * 0.23 + pole.x * 0.03) + 0.07 * sin(time * 0.9 + phase); let along = vec2f(cos(turn), sin(turn)); let gust = 0.72 + 0.28 * sin(time * 0.37 + pole.y * 0.05 + phase * 0.3);
  let s = across * ${HIGH}; let free = across / 1.9; let roll = s * 2.3 - time * 5.2 + phase + down * 0.5; let flap = s * 4.7 - time * 8.9 + phase * 2.0 - down * 0.9; let off = free * (0.21 * sin(roll) + 0.07 * sin(flap));
  return vec4f(pole.xy + along * (s * (0.96 - 0.16 * (1.0 - gust)) + 0.05) + vec2f(-along.y, along.x) * off, pole.z + ${TALL - 0.08} - down * ${HIGH} - (1.0 - gust) * 1.1 * free * free, free * (0.48 * cos(roll) + 0.33 * cos(flap)));
}`;
// The cloth is solid, so it hides what's behind it, the Monument too.
const SOLID = /* wgsl */`${FRAME}
@group(0) @binding(0) var<uniform> F: Frame;
@group(1) @binding(0) var<storage, read> poles: array<vec4f>;
${CLOTH}
@vertex fn vertex(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f { let q = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1), vec2f(0, 1))[i % 6u]; return F.vp * vec4f(cloth(poles[k], (f32(i / 6u) + q.x) * (1.9 / 14.0), q.y, F.eye.w).xyz, 1.0); }`;
const FLAGS = /* wgsl */`${POINT}
@group(1) @binding(0) var<storage, read> poles: array<vec4f>; // where it stands, how high the ground is, and its own luck
${CLOTH}
fn inkOf(d: f32) -> f32 { let v = pow(clamp(d, 0.0, 0.95) / 1.04, 2.2) + F.film.z; return pow(v / (1.03 - v), 1.0 / F.ink[1].z) / F.ink[1].y; }
// Red is 0, white is 1 and blue is 2.
fn part(across: f32, down: f32) -> u32 {
  if (across > 0.76 || down > 7.0 / 13.0) { return u32(down * 13.0) & 1u; }
  let c = round(across / 0.063); let r = round(down / 0.054); if (c < 1.0 || c > 11.0 || r < 1.0 || r > 9.0 || ((u32(c) + u32(r)) & 1u) == 1u) { return 2u; }
  let q = vec2f(across - c * 0.063, r * 0.054 - down) / 0.0308; let turn = abs(fract(atan2(q.x, q.y) / 1.2566371 + 0.5) - 0.5) * 1.2566371; return select(2u, 1u, length(q) < 0.309017 / cos(1.2566371 - turn));
}
// One point, by night and by day.
fn put(w: vec3f, color: vec3f, dark: f32, luck: f32) {
  let c = F.vp * vec4f(w, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w || hidden(c)) { return; } let uv = vec2f(c.x, -c.y) / c.w * 0.5 + 0.5; var day = 0.0;
  if (F.dawn.w > 0.0) { day = dayAt(uv.y * F.size.y); let kept = mix(1.0, smoothstep(F.clear.x, F.clear.y, uv.x) * smoothstep(F.clear.w, F.clear.z, uv.y), day); if (luck > kept * kept) { return; } }
  shine(c, color * (1.0 - day) + vec3f(dark * day), luck);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = g.x / 64u; let lane = g.x % 64u; if (k >= ${MANY}u) { return; } let pole = poles[k]; let top = vec3f(pole.xy, pole.z + ${TALL}); let c = F.vp * vec4f(top, 1.0); let near = max(c.w, 2.0); if (c.w < -4.0 || abs(c.x) > near * 1.4 + 6.0 || abs(c.y) > near * 1.4 + 6.0) { return; }
  let wide = near * F.lod.y; let ring = ringLight(pole.xy, 0.0); let light = (ring.x + ring.y * 2.0) * sqrt(mood(top, near)); 
  // The pole, lit from the ground.
  let rungs = min(u32(${TALL} / wide * 2.0), 640u); let slim = min(0.09 / wide, 1.0) * 0.5;
  for (var i = lane; i < rungs; i += 64u) { let up = (f32(i) + hash1(k * 917u + i)) / f32(rungs); put(vec3f(top.xy + (vec2f(hash1(i * 7u + k), hash1(i * 13u + k)) - 0.5) * 0.09, pole.z + up * ${TALL}), vec3f(1.0, 0.95, 0.86) * light * slim * 0.45 * (1.1 - 0.6 * up), inkOf(0.75) * slim, hash1(i * 31u + k)); }
  // The flag. Its points are spread evenly, about four to a pixel, however far away it is.
  let area = ${(HIGH * HIGH * 1.9).toFixed(4)} / (wide * wide); let want = u32(clamp(area * 4.0, 20.0, 26000.0)); let each = area / f32(want);
  for (var i = lane; i < want; i += 64u) {
    let across = fract(f32(i) * 0.7548776662 + pole.w) * 1.9; let down = fract(f32(i) * 0.5698402910 + pole.w); let w = cloth(pole, across, down, F.eye.w); let what = part(across, down); let paint = F.tint[5u + what];
    put(w.xyz, paint.rgb * (paint.w * 0.23 * light * each * max(1.0 + 0.55 * w.w, 0.2)), inkOf(array<f32, 3>(0.62, 0.05, 0.9)[what] * (1.0 - 0.3 * w.w)) * each, hash1(i * 53u + k * 7919u));
  }
}`;

async function build(mall) {
  const { device, layout, group, buf, frameBuf } = mall, list = new Float32Array(MANY * 4);
  for (let k = 0; k < MANY; k++) { const a = (FIRST + k * 360 / MANY) * Math.PI / 180, x = Math.cos(a) * OUT, y = Math.sin(a) * OUT; list.set([x, y, mall.floor(x, y), k * 0.618 % 1], k * 4); }
  const poles = buf(list.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'flagpoles'); device.queue.writeBuffer(poles, 0, list);
  const two = layout(GPUShaderStage.COMPUTE, ['read']), eye = layout(GPUShaderStage.VERTEX, ['uniform']), it = layout(GPUShaderStage.VERTEX, ['read']), mine = group(two, [{ buffer: poles }]), seen = group(eye, [{ buffer: frameBuf }]), which = group(it, [{ buffer: poles }]);
  const [pipe, solid] = await Promise.all([mall.compute([mall.lCity, two], FLAGS), device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [eye, it] }), vertex: { module: device.createShaderModule({ code: SOLID }) }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }, multisample: { count: 4 } })]);
  mall.flags = (r) => { r.setPipeline(solid); r.setBindGroup(0, seen); r.setBindGroup(1, which); r.draw(14 * 6, MANY); };
  return { mine, pipe };
}
// The poles need to know how high the ground is, so they're set up the first time the city is drawn.
export function createFlags(mall) {
  const none = mall.buf(16, GPUBufferUsage.STORAGE, 'no batches'); let it = null, asked = false, city, made;
  return { draw(e) {
    if (!asked) { asked = true; build(mall).then((t) => { it = t; mall.cut = true; }, (e) => console.warn('No flags: ' + e.message)); } if (!it) return; if (made !== mall.shared) { made = mall.shared; city = mall.cityGroup(none); }
    const p = e.beginComputePass({ timestampWrites: mall.clock.pass('flags') }); p.setBindGroup(0, city); p.setPipeline(it.pipe); p.setBindGroup(1, it.mine); p.dispatchWorkgroups(MANY); p.end();
  } };
}
