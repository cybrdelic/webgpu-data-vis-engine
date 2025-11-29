
export const BOILERPLATE_SHADER_WGSL = `
struct Uniforms {
  resolution: vec2f,
  time: f32,
  dt: f32,
  cameraPos: vec4f, // xy = offset, z = zoom
  mouse: vec4f,     // xy = norm pos, z = click, w = scroll
  
  // Visual Params (Offset 48)
  visualStyle: f32, // 0 = Singularity, 1 = Data Rain, 2 = Quantum Flux
  speed: f32,       
  intensity: f32,   
  _pad1: f32,
  
  // Colors (16 bytes aligned)
  targetColor: vec3f,
  _pad2: f32,
  
  accentColor: vec3f, // Secondary color
  _pad3: f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

// --- HELPERS ---
fn rotate(p: vec3f, angle: f32, axis: vec3f) -> vec3f {
    let a = normalize(axis);
    let s = sin(angle);
    let c = cos(angle);
    let r = 1.0 - c;
    let m = mat3x3f(
        a.x * a.x * r + c,     a.x * a.y * r - a.z * s, a.x * a.z * r + a.y * s,
        a.y * a.x * r + a.z * s, a.y * a.y * r + c,     a.y * a.z * r - a.x * s,
        a.z * a.x * r - a.y * s, a.z * a.y * r + a.x * s, a.z * a.z * r + c
    );
    return m * p;
}

fn hash(p: vec2f) -> f32 {
    return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

fn noise(p: vec3f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i.xy + vec2f(0.0,0.0)), hash(i.xy + vec2f(1.0,0.0)), u.x),
                   mix(hash(i.xy + vec2f(0.0,1.0)), hash(i.xy + vec2f(1.0,1.0)), u.x), u.y),
               mix(mix(hash(i.xy + vec2f(0.0,0.0)), hash(i.xy + vec2f(1.0,0.0)), u.x),
                   mix(hash(i.xy + vec2f(0.0,1.0)), hash(i.xy + vec2f(1.0,1.0)), u.x), u.y), u.z);
}

// --- MODE 0: SINGULARITY ---
fn renderSingularity(ro: vec3f, rd: vec3f) -> vec3f {
    var col = vec3f(0.0);
    let bhDist = length(cross(ro, rd)); 
    
    // Accretion Disk Plane
    if (abs(rd.y) > 0.001) {
        let t = -ro.y / rd.y;
        if (t > 0.0) {
            let p = ro + rd * t;
            let d = length(p);
            
            // Disk Range
            if (d > 1.5 && d < 8.0) {
                let angle = u.time * u.speed * (2.0 / d);
                let rotP = rotate(p, angle, vec3f(0.0, 1.0, 0.0));
                
                let noiseVal = sin(rotP.x * 4.0) * sin(rotP.z * 4.0) * 0.5 + 0.5;
                
                let coreCol = vec3f(1.0, 0.9, 0.7); 
                let edgeCol = u.accentColor; 
                
                var diskCol = mix(u.targetColor, coreCol, 1.0/d);
                diskCol = mix(diskCol, edgeCol, smoothstep(2.0, 8.0, d));
                
                let intensity = exp(-(d - 2.0) * 0.5) * noiseVal * u.intensity;
                col += diskCol * intensity;
            }
        }
    }
    
    // Event Horizon Glow
    let glow = exp(-bhDist * 2.0) * 0.8 * u.intensity;
    col += u.targetColor * glow;
    
    return col;
}

// --- MODE 1: DATA RAIN ---
fn sdBox(p: vec3f, b: vec3f) -> f32 {
    let q = abs(p) - b;
    return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
}

fn renderDataRain(ro: vec3f, rd: vec3f) -> vec3f {
    var col = vec3f(0.0);
    var t = 0.0;
    
    // Raymarch loop
    for(var i=0; i<64; i++) {
        let p = ro + rd * t;
        
        // Domain repetition
        let cellSize = 2.0;
        let id = floor(p.xz / cellSize);
        let q = vec3f(
            (fract(p.x / cellSize) - 0.5) * cellSize,
            p.y,
            (fract(p.z / cellSize) - 0.5) * cellSize
        );
        
        // Random fall speed per column
        let speed = hash(id) * u.speed * 5.0 + 1.0;
        let yOffset = u.time * speed;
        
        // Vertical repetition
        let vertCell = 4.0;
        let yLocal = (fract((q.y + yOffset) / vertCell) - 0.5) * vertCell;
        
        let boxP = vec3f(q.x, yLocal, q.z);
        let d = sdBox(boxP, vec3f(0.1, 1.5, 0.1)); // Long thin boxes
        
        if (d < 0.01) {
            let glow = exp(-d * 2.0);
            let depthFade = 1.0 / (1.0 + t * t * 0.1);
            let colVari = mix(u.targetColor, u.accentColor, hash(id + vec2f(1.0)));
            col += colVari * glow * depthFade * u.intensity * 0.2;
            t += 0.1; // Pass through to see behind
        } else {
            t += max(0.1, d * 0.5);
        }
        
        if (t > 20.0) { break; }
    }
    
    return col;
}

// --- MODE 2: QUANTUM FLUX ---
fn renderQuantumFlux(ro: vec3f, rd: vec3f) -> vec3f {
    var p = ro * 0.5; // Scale down space
    var col = vec3f(0.0);
    
    let tOffset = u.time * u.speed * 0.5;
    
    for(var i=0; i<5; i++) {
        p = abs(p) / dot(p, p) - 0.5; // Kaliset Fractal step
        let dist = length(p);
        
        let val = sin(dist * 10.0 + tOffset) * 0.5 + 0.5;
        let glow = 0.02 / abs(val - 0.5);
        
        let pal = mix(u.targetColor, u.accentColor, f32(i)/5.0);
        col += pal * glow * u.intensity;
        
        p = rotate(p, tOffset * 0.1, normalize(vec3f(1.0)));
    }
    
    return col * 0.5;
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = u.resolution.x / u.resolution.y;
  let p = (uv - 0.5) * vec2f(aspect, 1.0) * 2.0;

  // Camera Setup
  let r = 10.0 / u.cameraPos.z;
  let theta = u.cameraPos.y * 3.14 + 0.1;
  let phi = u.cameraPos.x * 6.28;
  let ro = vec3f(r * sin(theta) * cos(phi), r * cos(theta), r * sin(theta) * sin(phi));
  let ta = vec3f(0.0, 0.0, 0.0);
  let ww = normalize(ta - ro);
  let uu = normalize(cross(ww, vec3f(0.0, 1.0, 0.0)));
  let vv = normalize(cross(uu, ww));
  let rd = normalize(p.x * uu + p.y * vv + 1.5 * ww);

  var col = vec3f(0.0);
  
  // Mode Selector
  if (u.visualStyle < 0.5) {
      col = renderSingularity(ro, rd);
  } else if (u.visualStyle < 1.5) {
      col = renderDataRain(ro, rd);
  } else {
      col = renderQuantumFlux(ro, rd);
  }

  // Post-Processing
  col = pow(col, vec3f(1.2)); // Contrast
  let vign = 1.0 - length(uv - 0.5) * 0.5;
  col *= vign;
  
  return vec4f(col, 1.0);
}
`