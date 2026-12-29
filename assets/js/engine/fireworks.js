// The Fourth of July. Shells go up, open and fall, made of the same points of light as the city, and still water shows them too.
// Nothing is kept between frames. Where every spark is follows from how long ago its shell opened.
import { POINT } from './shaders.js';

const MOST = 12, SPARKS = 1536, TRAIL = 12, RISE = 1.1, LIFE = 3.4;
const CODE = /* wgsl */`${POINT}
struct Shell { at: vec4f, hue: vec4f, core: vec4f }; // where it opens and how far it reaches, its color and its age in seconds, the color of its middle and its number
@group(1) @binding(0) var<uniform> shells: array<Shell, ${MOST}>;
fn dot_(p: vec3f, light: vec3f, luck: f32) {
  let c = F.vp * vec4f(p, 1.0); if (c.w > 1.6 && abs(c.x) < c.w && abs(c.y) < c.w && !hidden(c)) { shine(c, light, luck); }
  if (p.z <= F.water.x || F.eye.z < F.water.x) { return; } let e = F.eye.xyz; let m = vec3f(p.xy, 2.0 * F.water.x - p.z); let hit = e + (m - e) * ((e.z - F.water.x) / (e.z - m.z)); if (hit.x < F.pool.x || hit.x > F.pool.z || hit.y < F.pool.y || hit.y > F.pool.w) { return; }
  let d = F.vp * vec4f(m.x, m.y + 0.06 * p.z * sin(hit.x * 1.9 + F.water.z * 1.3) * sin(hit.x * 0.43 - F.water.z * 0.7 + hit.y * 0.2), m.z, 1.0); if (d.w > 1.6 && abs(d.x) < d.w && abs(d.y) < d.w && !hidden(F.vp * vec4f(hit, 1.0))) { shine(d, light * F.water.y * 0.7, luck); }
}
@compute @workgroup_size(128) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = g.x / ${TRAIL}u; let back = f32(g.x % ${TRAIL}u) / ${TRAIL}.0; if (n >= ${SPARKS}u) { return; } let S = shells[g.y]; let age = S.hue.w; let reach = S.at.w; let own = u32(S.core.w) * 4099u + n; let luck = hash1(own);
  if (age < 0.0) { // on its way up, with a short tail
    if (n > 5u) { return; } let k = 1.0 + (age - back * 0.16) / ${RISE}; if (k <= 0.0) { return; } let up = 1.0 - (1.0 - k) * (1.0 - k); dot_(vec3f(S.at.xy + (vec2f(luck, hash1(own + 77u)) - 0.5) * reach * 0.012, mix(S.at.z - reach * 3.2, S.at.z, up)), vec3f(1.0, 0.72, 0.4) * (0.9 * (1.0 - back)), luck); return;
  }
  // Sparks leave in every direction, the air slows them down, and then they fall. One in four stays near the middle in the second color.
  let mid = n % 4u == 0u; let z = 1.0 - (2.0 * f32(n) + 1.0) / ${SPARKS}.0; let a = f32(n) * 2.3999632; let flat = sqrt(1.0 - z * z); let dir = normalize(vec3f(cos(a) * flat, sin(a) * flat, z) + (vec3f(luck, hash1(own + 31u), hash1(own + 57u)) - 0.5) * 0.12);
  let t = age - back * min(age, 0.5) * 0.7; let far = reach * (1.0 - exp(-2.4 * t)) * (0.9 + 0.1 * luck) * select(1.0, 0.46, mid); let p = S.at.xyz + dir * far - vec3f(0.0, 0.0, reach * 0.085 * t * t);
  var light = exp(-1.15 * age) * smoothstep(${LIFE}, ${LIFE} - 1.2, age) * (1.0 - back) * (1.0 - back); if (age > 1.3) { light *= step(0.45, hash1(own + u32(age * 18.0) * 131u)) * 1.7; }
  let color = mix(select(S.hue.rgb, S.core.rgb, mid), vec3f(1.0, 0.95, 0.85), exp(-age * 5.0)); if (light > 0.004) { dot_(p, color * light * 2.6, luck); }
}`;

export async function createFireworks(mall) {
  const { device, layout, group, buf } = mall, data = new Float32Array(MOST * 12), list = [], l = layout(GPUShaderStage.COMPUTE, ['uniform']), shells = buf(data.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'shells'), mine = group(l, [{ buffer: shells }]), pipe = await mall.compute([mall.lCity, l], CODE), idle = buf(16, GPUBufferUsage.STORAGE, 'no batches'); let city, made, before = mall.time || 0, count = 0;
  const after = mall.extra; mall.extra = (e) => {
    after?.(e); const dt = Math.min(0.05, Math.max(0, mall.time - before)); before = mall.time; for (const s of list) s.age += dt; for (let k = list.length - 1; k >= 0; k--) if (list[k].age > LIFE) list.splice(k, 1);
    const up = list.filter((s) => s.age > -RISE).slice(0, MOST); if (!up.length) return; up.forEach((s, k) => data.set([...s.at, s.reach, ...s.hue, s.age, ...s.core, s.number], k * 12)); device.queue.writeBuffer(shells, 0, data); if (made !== mall.shared) { made = mall.shared; city = mall.cityGroup(idle); }
    const p = e.beginComputePass({ timestampWrites: mall.clock.pass('fireworks') }); p.setPipeline(pipe); p.setBindGroup(0, city); p.setBindGroup(1, mine); p.dispatchWorkgroups(Math.ceil(SPARKS * TRAIL / 128), up.length); p.end();
  };
  return { busy: () => list.length > 0, launch(at, reach, hue, core, wait = 0) { list.push({ at, reach, hue, core, age: -RISE - wait, number: ++count % 997 }); } };
}
