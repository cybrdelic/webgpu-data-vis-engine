
import React, { useRef, useEffect, useState, forwardRef, useImperativeHandle } from 'react';
import { ShaderError, ShaderParam } from '../types';
import { calculateUniformLayout, writeParamsToBuffer, ParamsControlPanel } from './ShaderParams';

// --- Types ---
type GPUDevice = any;
type GPUCanvasContext = any;
type GPURenderPipeline = any;
type GPUBuffer = any;
type GPUBindGroup = any;
declare const GPUBufferUsage: any;
declare const GPUShaderStage: any;

export type SortMode = 'RANK' | 'GAINER' | 'LOSER' | 'VOLATILITY';
export type HeightMode = 'MARKET_CAP' | 'VOLUME' | 'CHANGE';

export interface HoverData {
    x: number;
    y: number;
    value: number; 
    change: number; 
    volume: number; 
    label?: string;
    active: boolean;
}

export interface LabelData {
    id: number;
    x: number;
    y: number;
    text: string;
}

const getErrorMessage = (err: any): string => {
  if (err === undefined) return "Undefined Error";
  if (err === null) return "Null Error";
  if (typeof err === 'string') return err;
  if (err.reason !== undefined && err.message !== undefined) return `Device Lost (${err.reason}): ${err.message}`;
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  try { const json = JSON.stringify(err); if (json !== '{}') return json; } catch (e) {}
  return String(err);
};

export interface WebGPURendererRef {
  capture: (quality?: number) => void;
  copyToClipboard: () => void;
  resetCamera: () => void;
  setSortMode: (mode: SortMode) => void;
  setHeightMode: (mode: HeightMode) => void;
}

interface WebGPURendererProps {
  shaderCode: string;
  onError: (error: ShaderError) => void;
  onClearError: () => void;
  onStatsUpdate?: (stats: { fps: number, width: number, height: number }) => void;
  onHoverUpdate?: (data: HoverData) => void;
  onLabelsUpdate?: (labels: LabelData[]) => void;
  onDataLoaded?: (data: any[]) => void;
  showUI?: boolean;
}

const GRID_DIM = 16; 
const STRUCT_STRIDE = 4;

const WebGPURenderer = forwardRef<WebGPURendererRef, WebGPURendererProps>((props, forwardedRef) => {
  const { shaderCode, onError, onClearError, onStatsUpdate, onHoverUpdate, onLabelsUpdate, onDataLoaded, showUI = true } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isSupported, setIsSupported] = useState<boolean>(true);
  
  const deviceRef = useRef<GPUDevice | null>(null);
  const contextRef = useRef<GPUCanvasContext | null>(null);
  const pipelineRef = useRef<GPURenderPipeline | null>(null);
  const uniformBufferRef = useRef<GPUBuffer | null>(null);
  const storageBufferRef = useRef<GPUBuffer | null>(null); 
  const bindGroupRef = useRef<GPUBindGroup | null>(null);
  
  const requestRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(performance.now());
  const isMountedRef = useRef<boolean>(true);
  
  const capturePendingRef = useRef<number>(0); 
  const copyPendingRef = useRef<boolean>(false);
  
  // Data State
  const rawDataRef = useRef<any[]>([]);
  const gpuDataRef = useRef<Float32Array>(new Float32Array(GRID_DIM * GRID_DIM * STRUCT_STRIDE).fill(0.0));
  const labelsRef = useRef<string[]>([]);
  const hoverIdRef = useRef<number>(-1);
  const sortModeRef = useRef<SortMode>('RANK');
  const heightModeRef = useRef<HeightMode>('MARKET_CAP');
  
  // Stats
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  
  // Params
  const [params, setParams] = useState<ShaderParam[]>([
    { id: 'gridDensity', label: 'Grid Scale', type: 'float', value: 16.0, min: 4.0, max: 32.0, step: 1.0 },
    { id: 'heightScale', label: 'Height Scale', type: 'float', value: 3.0, min: 0.1, max: 8.0, step: 0.1 },
    { id: 'roughness', label: 'Roughness', type: 'float', value: 0.3, min: 0.0, max: 1.0, step: 0.01 },
    { id: 'glassOpacity', label: 'Fill Opacity', type: 'float', value: 0.9, min: 0.0, max: 1.0, step: 0.05 },
    { id: 'colorBullish', label: 'Bull Color', type: 'color', value: [0.0, 0.8, 0.4] }, 
    { id: 'colorBearish', label: 'Bear Color', type: 'color', value: [0.9, 0.1, 0.1] },
    { id: 'hoverId', label: 'Hidden', type: 'float', value: -1, min: 0, max: 0 },
  ]);

  const paramsRef = useRef(params);
  useEffect(() => { paramsRef.current = params; }, [params]);

  const STANDARD_HEADER_SIZE = 48;
  const layout = calculateUniformLayout(params, STANDARD_HEADER_SIZE);
  const TOTAL_BUFFER_SIZE = Math.ceil(layout.size / 16) * 16; 

  const DEFAULT_CAMERA = { centerX: 0.0, centerY: 0.35, zoom: 0.8, isDragging: false, lastX: 0, lastY: 0 };
  const cameraState = useRef({ ...DEFAULT_CAMERA });
  const mouseState = useRef({ x: 0, y: 0, isDown: 0, worldX: 0, worldZ: 0 });

  // --- Processing Logic ---
  const processData = () => {
      const mode = sortModeRef.current;
      const hMode = heightModeRef.current;
      const raw = [...rawDataRef.current];
      
      // 1. Sort
      if (mode === 'RANK') {
          raw.sort((a,b) => (b.market_cap || 0) - (a.market_cap || 0));
      } else if (mode === 'GAINER') {
          raw.sort((a,b) => (b.price_change_percentage_24h || 0) - (a.price_change_percentage_24h || 0));
      } else if (mode === 'LOSER') {
          raw.sort((a,b) => (a.price_change_percentage_24h || 0) - (b.price_change_percentage_24h || 0));
      } else if (mode === 'VOLATILITY') {
          raw.sort((a,b) => Math.abs(b.price_change_percentage_24h || 0) - Math.abs(a.price_change_percentage_24h || 0));
      }

      const arr = new Float32Array(GRID_DIM * GRID_DIM * STRUCT_STRIDE);
      const labels: string[] = [];

      // Find Range for Normalization
      let maxVal = 0, minVal = Infinity;
      if (raw.length > 0) {
          if (hMode === 'MARKET_CAP') {
             maxVal = Math.log(raw[0].market_cap || 1);
             minVal = Math.log(raw[raw.length-1].market_cap || 1);
          } else if (hMode === 'VOLUME') {
             maxVal = Math.log(raw[0].total_volume || 1);
             minVal = Math.log(raw[raw.length-1].total_volume || 1);
          }
      }

      for(let i=0; i<GRID_DIM*GRID_DIM; i++) {
          if (i < raw.length) {
              const item = raw[i];
              
              // Height Metric
              let h = 0;
              if (hMode === 'MARKET_CAP') {
                  const v = Math.log(item.market_cap || 1);
                  h = (v - minVal) / (maxVal - minVal);
              } else if (hMode === 'VOLUME') {
                  const v = Math.log(item.total_volume || 1);
                  h = (v - minVal) / (maxVal - minVal);
              } else if (hMode === 'CHANGE') {
                  h = Math.min(1.0, Math.abs(item.price_change_percentage_24h || 0) / 10.0);
              }
              
              const change = (item.price_change_percentage_24h || 0) / 10.0;
              const vol = Math.min(1.0, (item.total_volume || 0) / (item.market_cap || 1) * 10.0);

              arr[i * STRUCT_STRIDE + 0] = Math.max(0.01, h);
              arr[i * STRUCT_STRIDE + 1] = change;
              arr[i * STRUCT_STRIDE + 2] = vol;
              arr[i * STRUCT_STRIDE + 3] = 0.0;
              
              labels.push(`${item.name} ($${item.current_price})`);
          } else {
              arr[i * STRUCT_STRIDE + 0] = 0.0;
              labels.push("Empty");
          }
      }
      
      gpuDataRef.current = arr;
      labelsRef.current = labels;
      
      if (deviceRef.current && storageBufferRef.current) {
          deviceRef.current.queue.writeBuffer(storageBufferRef.current, 0, gpuDataRef.current);
      }
  };

  useImperativeHandle(forwardedRef, () => ({
    capture: (quality = 1) => { capturePendingRef.current = quality; },
    copyToClipboard: () => { copyPendingRef.current = true; },
    resetCamera: () => { cameraState.current = { ...DEFAULT_CAMERA }; },
    setSortMode: (mode) => { sortModeRef.current = mode; processData(); },
    setHeightMode: (mode) => { heightModeRef.current = mode; processData(); }
  }));

  // --- Initialize Mock Data Immediately ---
  useEffect(() => {
    // Generate fallback data instantly so render loop has something to draw
    const data = [];
    for(let i=0; i<256; i++) {
        data.push({
            name: `Asset ${i}`,
            current_price: (Math.random()*100).toFixed(2),
            market_cap: 1000000000 * Math.exp(-i/50),
            total_volume: 100000000 * Math.random(),
            price_change_percentage_24h: (Math.random() - 0.5) * 20
        });
    }
    rawDataRef.current = data;
    processData();
    if (onDataLoaded) onDataLoaded(data);
    
    // Then try to fetch real data
    const fetchData = async () => {
        try {
            const response = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=256&page=1&sparkline=false');
            if (!response.ok) throw new Error("API Limit");
            const realData = await response.json();
            if (realData && realData.length > 0) {
                rawDataRef.current = realData;
                processData();
                if (onDataLoaded) onDataLoaded(realData);
            }
        } catch (e) {
            console.log("Using fallback data due to API limits.");
        }
    };
    fetchData();
  }, []);

  const rebind = (device: GPUDevice) => {
      if (!pipelineRef.current || !uniformBufferRef.current || !storageBufferRef.current) return;
      const bindGroup = device.createBindGroup({
          layout: pipelineRef.current.getBindGroupLayout(0),
          entries: [
              { binding: 0, resource: { buffer: uniformBufferRef.current } },
              { binding: 1, resource: { buffer: storageBufferRef.current } },
          ]
      });
      bindGroupRef.current = bindGroup;
  };
  
  const compilePipeline = async (device: GPUDevice, code: string, context: GPUCanvasContext) => {
      const format = (navigator as any).gpu.getPreferredCanvasFormat();
      const shaderModule = device.createShaderModule({ label: 'Main', code });
      const compilationInfo = await shaderModule.getCompilationInfo();
      if (compilationInfo.messages.length > 0) {
          let hasError = false;
          for (const msg of compilationInfo.messages) {
              if (msg.type === 'error') {
                  hasError = true;
                  onError({ type: 'compilation', message: getErrorMessage(msg.message), lineNum: msg.lineNum, linePos: msg.linePos });
              }
          }
          if (hasError) return;
      }
      onClearError();
      const bindGroupLayout = device.createBindGroupLayout({ 
          entries: [
              { binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' }},
              { binding: 1, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' }},
          ]
      });
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });
      const pipeline = device.createRenderPipeline({
        layout: pipelineLayout,
        vertex: { module: shaderModule, entryPoint: 'vs_main' },
        fragment: { module: shaderModule, entryPoint: 'fs_main', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      });
      pipelineRef.current = pipeline;
      rebind(device);
  };

  useEffect(() => {
    isMountedRef.current = true;
    const initWebGPU = async () => {
      const gpu = (navigator as any).gpu;
      if (!gpu) { setIsSupported(false); onError({ type: 'compilation', message: "WebGPU not supported." }); return; }
      try {
        const adapter = await gpu.requestAdapter();
        if (!adapter) { setIsSupported(false); onError({ type: 'compilation', message: "No GPU adapter." }); return; }
        const device = await adapter.requestDevice();
        if (!isMountedRef.current) { device.destroy(); return; }
        deviceRef.current = device;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('webgpu') as any;
        contextRef.current = context;
        const format = gpu.getPreferredCanvasFormat();
        context.configure({ device, format, alphaMode: 'opaque' });
        
        const uniformBuffer = device.createBuffer({ size: TOTAL_BUFFER_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        uniformBufferRef.current = uniformBuffer;

        const storageBuffer = device.createBuffer({ 
            size: GRID_DIM * GRID_DIM * STRUCT_STRIDE * 4, 
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST 
        });
        storageBufferRef.current = storageBuffer;
        
        // Write whatever data we have immediately
        device.queue.writeBuffer(storageBuffer, 0, gpuDataRef.current);

        await compilePipeline(device, shaderCode, context);
        requestRef.current = requestAnimationFrame(render);
      } catch (err: any) { onError({ type: 'compilation', message: getErrorMessage(err) }); }
    };
    initWebGPU();
    return () => { isMountedRef.current = false; if (requestRef.current !== null) cancelAnimationFrame(requestRef.current); };
  }, []);

  useEffect(() => {
      if (deviceRef.current && contextRef.current) compilePipeline(deviceRef.current, shaderCode, contextRef.current);
  }, [shaderCode]);

  // --- MATH HELPERS ---
  const projectToScreen = (wx: number, wy: number, wz: number, camera: any, width: number, height: number) => {
      // Standard Orbit Camera Transform
      const r = 7.0 / camera.zoom;
      const theta = camera.centerY * 3.14 + 0.1;
      const phi = camera.centerX * 6.28;
      const cx = r * Math.sin(theta) * Math.cos(phi);
      const cy = r * Math.cos(theta);
      const cz = r * Math.sin(theta) * Math.sin(phi);
      
      // Camera Basis
      const f = { x: -cx, y: 0.5 - cy, z: -cz }; // forward
      const lenF = Math.sqrt(f.x*f.x + f.y*f.y + f.z*f.z);
      f.x /= lenF; f.y /= lenF; f.z /= lenF;
      
      const up = { x: 0, y: 1, z: 0 };
      const r_vec = { x: f.y*up.z - f.z*up.y, y: f.z*up.x - f.x*up.z, z: f.x*up.y - f.y*up.x }; // right
      const lenR = Math.sqrt(r_vec.x*r_vec.x + r_vec.y*r_vec.y + r_vec.z*r_vec.z);
      r_vec.x /= lenR; r_vec.y /= lenR; r_vec.z /= lenR;
      
      const u_vec = { x: r_vec.y*f.z - r_vec.z*f.y, y: r_vec.z*f.x - r_vec.x*f.z, z: r_vec.x*f.y - r_vec.y*f.x }; // up
      
      // Vector from Cam to Point
      const v = { x: wx - cx, y: wy - cy, z: wz - cz };
      
      // Project onto Basis
      const pz = v.x*f.x + v.y*f.y + v.z*f.z;
      const px = v.x*r_vec.x + v.y*r_vec.y + v.z*r_vec.z;
      const py = v.x*u_vec.x + v.y*u_vec.y + v.z*u_vec.z;
      
      if (pz <= 0) return null; // Behind camera
      
      // Perspective
      const fov = 1.5; 
      const screenX = (px / pz) / (1.0 / fov);
      const screenY = (py / pz) / (1.0 / fov);
      
      const aspect = width / height;
      const ndcX = screenX / aspect;
      const ndcY = screenY;
      
      return {
          x: (ndcX * 0.5 + 0.5) * width,
          y: (1.0 - (ndcY * 0.5 + 0.5)) * height
      };
  };

  const getCameraRay = (mx: number, my: number, aspect: number, camera: any) => {
     const r = 7.0 / camera.zoom;
     const theta = camera.centerY * 3.14 + 0.1;
     const phi = camera.centerX * 6.28;
     
     const ro = { x: r * Math.sin(theta) * Math.cos(phi), y: r * Math.cos(theta), z: r * Math.sin(theta) * Math.sin(phi) };
     const ta = { x: 0, y: 0.5, z: 0 }; 
     
     const ww = { x: ta.x - ro.x, y: ta.y - ro.y, z: ta.z - ro.z };
     const lenW = Math.sqrt(ww.x*ww.x + ww.y*ww.y + ww.z*ww.z);
     ww.x /= lenW; ww.y /= lenW; ww.z /= lenW;

     const up = { x: 0, y: 1, z: 0 };
     const uu = { x: up.y * ww.z - up.z * ww.y, y: up.z * ww.x - up.x * ww.z, z: up.x * ww.y - up.y * ww.x };
     const lenU = Math.sqrt(uu.x*uu.x + uu.y*uu.y + uu.z*uu.z);
     uu.x /= lenU; uu.y /= lenU; uu.z /= lenU;

     const vv = { x: uu.y * ww.z - uu.z * ww.y, y: uu.z * ww.x - uu.x * ww.z, z: uu.x * ww.y - uu.y * ww.x };
     const lenV = Math.sqrt(vv.x*vv.x + vv.y*vv.y + vv.z*vv.z);
     vv.x /= lenV; vv.y /= lenV; vv.z /= lenV;

     const u = mx * 2.0 - 1.0;
     const v = (1.0 - my) * 2.0 - 1.0; 
     
     const rd = {
         x: (u * aspect) * uu.x + v * vv.x + 1.5 * ww.x,
         y: (u * aspect) * uu.y + v * vv.y + 1.5 * ww.y,
         z: (u * aspect) * uu.z + v * vv.z + 1.5 * ww.z
     };
     const lenRd = Math.sqrt(rd.x*rd.x + rd.y*rd.y + rd.z*rd.z);
     rd.x /= lenRd; rd.y /= lenRd; rd.z /= lenRd;
     
     return { ro, rd };
  };

  const checkIntersection = (ro: any, rd: any, params: ShaderParam[]) => {
      const densityParam = params.find(p => p.id === 'gridDensity');
      const dim = densityParam ? (densityParam as any).value : 16.0;
      const ampParam = params.find(p => p.id === 'heightScale');
      const amp = ampParam ? (ampParam as any).value : 1.0;
      
      const cellSize = 2.0 / dim;
      let bestT = 99999.0;
      let bestId = -1;
      
      for (let i = 0; i < GRID_DIM * GRID_DIM; i++) {
          const val = gpuDataRef.current[i * STRUCT_STRIDE]; 
          if (val < 0.001) continue;
          
          const h = Math.max(0.01, val * amp);
          const gx = i % GRID_DIM;
          const gy = Math.floor(i / GRID_DIM);
          
          const minX = gx * cellSize - 1.0;
          const maxX = minX + cellSize * 0.85; 
          const minZ = gy * cellSize - 1.0;
          const maxZ = minZ + cellSize * 0.85;
          
          const minBox = { x: minX, y: 0.0, z: minZ };
          const maxBox = { x: maxX, y: h, z: maxZ };
          
          // AABB
          const t1 = (minBox.x - ro.x) / rd.x;
          const t2 = (maxBox.x - ro.x) / rd.x;
          const t3 = (minBox.y - ro.y) / rd.y;
          const t4 = (maxBox.y - ro.y) / rd.y;
          const t5 = (minBox.z - ro.z) / rd.z;
          const t6 = (maxBox.z - ro.z) / rd.z;
          
          const tMin = Math.max(Math.max(Math.min(t1, t2), Math.min(t3, t4)), Math.min(t5, t6));
          const tMax = Math.min(Math.min(Math.max(t1, t2), Math.max(t3, t4)), Math.max(t5, t6));
          
          if (tMax >= tMin && tMax > 0.0) {
              if (tMin < bestT) {
                  bestT = tMin;
                  bestId = i;
              }
          }
      }
      return bestId;
  };

  const render = (time: number) => {
    const device = deviceRef.current;
    const context = contextRef.current;
    const pipeline = pipelineRef.current;
    const uniformBuffer = uniformBufferRef.current;
    const bindGroup = bindGroupRef.current;
    const canvas = canvasRef.current;

    if (!device || !context || !pipeline || !uniformBuffer || !bindGroup || !canvas) {
         requestRef.current = requestAnimationFrame(render);
         return;
    }

    frameCountRef.current++;
    if (time - lastTimeRef.current >= 1000) {
        if (onStatsUpdate) onStatsUpdate({ fps: frameCountRef.current, width: canvas.width, height: canvas.height });
        frameCountRef.current = 0;
        lastTimeRef.current = time;
    }

    let width, height;
    if (capturePendingRef.current > 0) {
        width = 3840; height = 2160; canvas.width = width; canvas.height = height;
    } else {
        const dpr = window.devicePixelRatio || 1; 
        width = Math.floor(canvas.clientWidth * dpr); height = Math.floor(canvas.clientHeight * dpr);
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    }

    let elapsedTime = (time - startTimeRef.current) * 0.001;
    const currentParams = paramsRef.current;
    const hParam = currentParams.find(p => p.id === 'hoverId');
    if (hParam) hParam.value = hoverIdRef.current;

    // Interaction 
    const aspect = width / height;
    const ray = getCameraRay(mouseState.current.x / width, mouseState.current.y / height, aspect, cameraState.current);
    const hitId = checkIntersection(ray.ro, ray.rd, currentParams);
    hoverIdRef.current = hitId;

    if (hitId !== -1 && onHoverUpdate) {
             const val = gpuDataRef.current[hitId * STRUCT_STRIDE + 0];
             const change = gpuDataRef.current[hitId * STRUCT_STRIDE + 1];
             const vol = gpuDataRef.current[hitId * STRUCT_STRIDE + 2];
             
             const gx = hitId % GRID_DIM;
             const gy = Math.floor(hitId / GRID_DIM);
             onHoverUpdate({
                 x: gx, y: gy, value: val, change, volume: vol, active: true, label: labelsRef.current[hitId]
             });
    } else if (onHoverUpdate) {
        onHoverUpdate({ x: 0, y: 0, value: 0, change: 0, volume: 0, active: false });
    }

    // --- Label Projection ---
    if (onLabelsUpdate && rawDataRef.current.length > 0 && showUI) {
        const labels: LabelData[] = [];
        const ampParam = currentParams.find(p => p.id === 'heightScale');
        const amp = ampParam ? (ampParam as any).value : 1.0;
        const denParam = currentParams.find(p => p.id === 'gridDensity');
        const dim = denParam ? (denParam as any).value : 16.0;
        const cellSize = 2.0 / dim;

        // Only project Top 5 for clarity
        for(let i=0; i<Math.min(5, rawDataRef.current.length); i++) {
             const val = gpuDataRef.current[i * STRUCT_STRIDE];
             if (val < 0.001) continue;
             
             const gx = i % GRID_DIM;
             const gy = Math.floor(i / GRID_DIM);
             const h = Math.max(0.01, val * amp);
             
             // Center of top face
             const wx = gx * cellSize - 1.0 + cellSize * 0.425;
             const wz = gy * cellSize - 1.0 + cellSize * 0.425;
             const wy = h;
             
             const sPos = projectToScreen(wx, wy, wz, cameraState.current, width / (window.devicePixelRatio||1), height / (window.devicePixelRatio||1));
             if (sPos) {
                 labels.push({ id: i, x: sPos.x, y: sPos.y, text: labelsRef.current[i].split(' ')[0] });
             }
        }
        onLabelsUpdate(labels);
    }

    const { centerX, centerY, zoom } = cameraState.current;
    const uniformData = new Float32Array(TOTAL_BUFFER_SIZE / 4); 
    uniformData[0] = width; uniformData[1] = height; uniformData[2] = elapsedTime;
    uniformData[4] = centerX; uniformData[5] = centerY; uniformData[6] = zoom;
    uniformData[8] = mouseState.current.x / width; 
    uniformData[9] = 1.0 - (mouseState.current.y / height); 
    uniformData[10] = mouseState.current.isDown;
    writeParamsToBuffer(uniformData, currentParams, layout);
    
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);
    const commandEncoder = device.createCommandEncoder();
    const textureView = context.getCurrentTexture().createView();
    const renderPass = commandEncoder.beginRenderPass({ colorAttachments: [{ view: textureView, clearValue: { r: 0.08, g: 0.09, b: 0.11, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
    renderPass.setPipeline(pipeline);
    renderPass.setBindGroup(0, bindGroup);
    renderPass.draw(6);
    renderPass.end();
    device.queue.submit([commandEncoder.finish()]);

    if (capturePendingRef.current > 0) {
        const link = document.createElement('a');
        link.download = `dataviz_capture_${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png', 1.0);
        link.click();
        capturePendingRef.current = 0;
    }
    
    if (copyPendingRef.current) {
        canvas.toBlob((blob) => {
             if (blob) {
                 const item = new ClipboardItem({ 'image/png': blob });
                 navigator.clipboard.write([item]).catch(err => console.error("Clipboard Copy Failed:", err));
             }
        }, 'image/png');
        copyPendingRef.current = false;
    }
    
    requestRef.current = requestAnimationFrame(render);
  };

  const handlePointerDown = (e: React.PointerEvent) => { 
      canvasRef.current?.setPointerCapture(e.pointerId); 
      cameraState.current.isDragging = true; 
      cameraState.current.lastX = e.clientX; 
      cameraState.current.lastY = e.clientY; 
      mouseState.current.isDown = 1.0; 
  };
  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if(rect) { 
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        mouseState.current.x = x * (window.devicePixelRatio || 1); 
        mouseState.current.y = y * (window.devicePixelRatio || 1);
    }
    if (cameraState.current.isDragging) {
      const dx = e.clientX - cameraState.current.lastX; 
      const dy = e.clientY - cameraState.current.lastY;
      cameraState.current.lastX = e.clientX; 
      cameraState.current.lastY = e.clientY;
      
      const sensitivity = 0.005;
      cameraState.current.centerX += dx * sensitivity; 
      cameraState.current.centerY += dy * sensitivity; 
    }
  };
  const handlePointerUp = (e: React.PointerEvent) => { 
      canvasRef.current?.releasePointerCapture(e.pointerId); 
      cameraState.current.isDragging = false; 
      mouseState.current.isDown = 0.0; 
  };
  const handleWheel = (e: React.WheelEvent) => { 
      const sensitivity = 0.001;
      cameraState.current.zoom = Math.max(0.1, Math.min(10.0, cameraState.current.zoom + e.deltaY * sensitivity)); 
  };

  if (!isSupported) return <div className="w-full h-full flex items-center justify-center bg-black text-red-500 font-mono"><p>WebGPU not supported.</p></div>;

  return (
    <>
        <canvas ref={canvasRef} className="w-full h-full block cursor-move touch-none" onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerLeave={handlePointerUp} onWheel={handleWheel} />
        {showUI && <ParamsControlPanel params={params.filter(p => p.id !== 'hoverId')} setParams={setParams} />}
    </>
  );
});

export default WebGPURenderer;
