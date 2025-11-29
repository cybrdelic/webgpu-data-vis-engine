
export const BOILERPLATE_SHADER_WGSL = `
struct Uniforms {
  resolution: vec2f,
  time: f32,
  dt: f32,
  cameraPos: vec4f, // xy = offset, z = zoom
  mouse: vec4f,     // xy = norm pos, z = click, w = scroll
  
  // Data Viz Parameters (Offset 48)
  gridDensity: f32,    
  heightScale: f32,    
  roughness: f32,      
  glassOpacity: f32,   
  
  // Strictly aligned colors (16 bytes each)
  colorBullish: vec3f, 
  _padC1: f32,
  colorBearish: vec3f,
  _padC2: f32,
  
  hoverId: f32,
  _pad1: f32,
  _pad2: f32,
  _pad3: f32,
};

struct NodeData {
    value: f32,      // Primary Metric (Height)
    change: f32,     // Color Metric (-1 to 1)
    volume: f32,     // Secondary Metric
    _pad: f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> dataGrid: array<NodeData>;

// --- INTERSECTION ---
struct Hit {
    dist: f32,
    normal: vec3f,
    id: i32,
    uv: vec2f,
    hit: bool,
    height: f32,
};

fn intersectBox(ro: vec3f, rd: vec3f, boxMin: vec3f, boxMax: vec3f) -> vec2f {
    let t1 = (boxMin - ro) / rd;
    let t2 = (boxMax - ro) / rd;
    let tMin = min(t1, t2);
    let tMax = max(t1, t2);
    let tN = max(tMin.x, max(tMin.y, tMin.z));
    let tF = min(tMax.x, min(tMax.y, tMax.z));
    if (tN > tF || tF < 0.0) { return vec2f(-1.0, -1.0); }
    return vec2f(tN, tF);
}

// 3D DDA Voxel Traversal
fn traceGrid(ro: vec3f, rd: vec3f) -> Hit {
    var result: Hit;
    result.hit = false;
    result.dist = 1e5;

    let dim = u.gridDensity;
    let cellSize = 2.0 / dim;
    
    // Bounding Box of volume
    let bMin = vec3f(-1.0, 0.0, -1.0);
    let bMax = vec3f(1.0, 8.0, 1.0);
    
    let volInt = intersectBox(ro, rd, bMin, bMax);
    if (volInt.x < 0.0) { return result; }
    
    let tStart = max(0.0, volInt.x);
    // Bump ray slightly inside the volume to avoid precision issues at boundaries
    var curPos = ro + rd * (tStart + 0.001);
    
    // Map current world position to Grid Coordinates (0..dim-1)
    // Formula: (World + 1.0) / cellSize
    var mapPos = vec2i(floor((curPos.xz + 1.0) / cellSize));
    mapPos = clamp(mapPos, vec2i(0), vec2i(i32(dim)-1));
    
    // DDA Setup
    // deltaDist: How far the ray has to travel to advance 1 grid cell along that axis
    // Important: Must account for cellSize!
    let deltaDist = cellSize / abs(rd.xz);
    let stepDir = sign(rd.xz);
    
    let cellLow = (vec2f(mapPos) / dim) * 2.0 - 1.0; // World Pos of cell corner
    
    var sideDist = vec2f(0.0);
    if (rd.x < 0.0) { sideDist.x = (curPos.x - cellLow.x) * deltaDist.x / cellSize; }
    else { sideDist.x = (cellLow.x + cellSize - curPos.x) * deltaDist.x / cellSize; }
    
    // Simplification: Standard DDA calculation
    // sideDist is distance to NEXT boundary
    if (rd.x < 0.0) {
        sideDist.x = (curPos.x - cellLow.x) * abs(1.0/rd.x);
    } else {
        sideDist.x = (cellLow.x + cellSize - curPos.x) * abs(1.0/rd.x);
    }
    
    if (rd.z < 0.0) {
        sideDist.y = (curPos.z - cellLow.y) * abs(1.0/rd.z);
    } else {
        sideDist.y = (cellLow.y + cellSize - curPos.z) * abs(1.0/rd.z);
    }
    
    let maxSteps = i32(dim * 3.0);
    
    for (var i = 0; i < maxSteps; i++) {
        let idx = u32(mapPos.x + mapPos.y * i32(dim));
        var h = 0.0;
        
        if (idx < arrayLength(&dataGrid)) {
            // Retrieve height from data
            h = max(0.01, dataGrid[idx].value * u.heightScale);
        }
        
        // Check intersection with this cell's bar
        let cellMin = vec3f(f32(mapPos.x)*cellSize - 1.0, 0.0, f32(mapPos.y)*cellSize - 1.0);
        let cellMax = vec3f(cellMin.x + cellSize*0.85, h, cellMin.z + cellSize*0.85); // 0.85 scale for gaps
        
        let tBox = intersectBox(ro, rd, cellMin, cellMax);
        
        if (tBox.x > 0.0) {
            result.hit = true;
            result.dist = tBox.x;
            result.id = i32(idx);
            result.height = h;
            
            // Normal Logic
            let p = ro + rd * tBox.x;
            let eps = 0.005; // Slightly larger eps for robust normal detection
            if (abs(p.y - h) < eps) { result.normal = vec3f(0.0, 1.0, 0.0); }
            else if (abs(p.x - cellMin.x) < eps) { result.normal = vec3f(-1.0, 0.0, 0.0); }
            else if (abs(p.x - cellMax.x) < eps) { result.normal = vec3f(1.0, 0.0, 0.0); }
            else if (abs(p.z - cellMin.z) < eps) { result.normal = vec3f(0.0, 0.0, -1.0); }
            else { result.normal = vec3f(0.0, 0.0, 1.0); }
            
            return result;
        }
        
        // Step
        if (sideDist.x < sideDist.y) {
            sideDist.x += deltaDist.x;
            mapPos.x += i32(stepDir.x);
        } else {
            sideDist.y += deltaDist.y;
            mapPos.y += i32(stepDir.y);
        }
        
        if (mapPos.x < 0 || mapPos.x >= i32(dim) || mapPos.y < 0 || mapPos.y >= i32(dim)) { break; }
    }
    
    return result;
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = u.resolution.x / u.resolution.y;
  let p = (uv - 0.5) * vec2f(aspect, 1.0) * 2.0;

  // Camera
  let r = 7.0 / u.cameraPos.z;
  let theta = u.cameraPos.y * 3.14 + 0.1;
  let phi = u.cameraPos.x * 6.28;
  
  let ro = vec3f(r * sin(theta) * cos(phi), r * cos(theta), r * sin(theta) * sin(phi));
  let ta = vec3f(0.0, 0.5, 0.0);
  let ww = normalize(ta - ro);
  let uu = normalize(cross(ww, vec3f(0.0, 1.0, 0.0)));
  let vv = normalize(cross(uu, ww));
  let rd = normalize(p.x * uu + p.y * vv + 1.5 * ww);

  let hit = traceGrid(ro, rd);
  
  // Clean, dark corporate background
  var col = vec3f(0.08, 0.09, 0.11);
  
  // Grid Floor
  let tFloor = -ro.y / rd.y;
  if (tFloor > 0.0 && (!hit.hit || tFloor < hit.dist)) {
      let fPos = ro + rd * tFloor;
      if (abs(fPos.x) < 1.0 && abs(fPos.z) < 1.0) {
          let dim = u.gridDensity;
          let gridUV = (fPos.xz + 1.0) * 0.5 * dim;
          let f = fract(gridUV);
          let lines = step(0.95, f.x) + step(0.95, f.y);
          col = mix(col, vec3f(0.15, 0.16, 0.2), lines * 0.5);
          
          // Hover Crosshair on Floor
          let hID = i32(u.hoverId);
          if (hID >= 0) {
             let cellId = vec2i(floor(gridUV));
             let hX = hID % i32(dim);
             let hY = hID / i32(dim);
             if (cellId.x == hX || cellId.y == hY) {
                 col += vec3f(0.1, 0.1, 0.2);
             }
          }
      }
  }

  if (hit.hit) {
      let data = dataGrid[u32(hit.id)];
      let isBullish = data.change >= 0.0;
      let baseColor = select(u.colorBearish, u.colorBullish, isBullish);
      
      // Lighting
      let nor = hit.normal;
      let lightPos = vec3f(2.0, 5.0, 2.0);
      let lightDir = normalize(lightPos);
      let diff = max(dot(nor, lightDir), 0.0);
      let amb = 0.3;
      
      // "Crystal Bar" Material
      // 1. Base Diffuse
      var mat = baseColor * (diff + amb);
      
      // 2. Intensity Gradient based on height
      // The taller (more significant), the brighter
      mat *= (0.5 + 0.5 * data.value);
      
      // 3. Rim Light for definition
      let rim = 1.0 - max(dot(nor, -rd), 0.0);
      mat += pow(rim, 3.0) * vec3f(0.4);
      
      // 4. Top Face Highlight
      if (nor.y > 0.9) {
          mat += vec3f(0.1);
      }
      
      // 5. Hover Selection
      if (f32(hit.id) == u.hoverId) {
          mat += vec3f(1.0, 1.0, 0.8) * 0.4; // Highlight
      }

      col = mat;
  }

  col = pow(col, vec3f(1.0/2.2));
  return vec4f(col, 1.0);
}
`