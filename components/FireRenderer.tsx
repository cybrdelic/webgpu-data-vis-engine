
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
  setTargetColor: (rgb: [number, number, number]) => void;
}

interface WebGPURendererProps {
  shaderCode: string;
  onError: (error: ShaderError) => void;
  onClearError: () => void;
  onStatsUpdate?: (stats: { fps: number, width: number, height: number }) => void;
  onDataLoaded?: (data: any[]) => void;
  showUI?: boolean;
}

const WebGPURenderer = forwardRef<WebGPURendererRef, WebGPURendererProps>((props, forwardedRef) => {
  const { shaderCode, onError, onClearError, onStatsUpdate, onDataLoaded, showUI = true } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isSupported, setIsSupported] = useState<boolean>(true);
  
  const deviceRef = useRef<GPUDevice | null>(null);
  const contextRef = useRef<GPUCanvasContext | null>(null);
  const pipelineRef = useRef<GPURenderPipeline | null>(null);
  const uniformBufferRef = useRef<GPUBuffer | null>(null);
  const bindGroupRef = useRef<GPUBindGroup | null>(null);
  
  const requestRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(performance.now());
  const isMountedRef = useRef<boolean>(true);
  
  const capturePendingRef = useRef<number>(0); 
  const copyPendingRef = useRef<boolean>(false);
  
  // Stats
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  
  // Params
  const [params, setParams] = useState<ShaderParam[]>([
    { id: 'visualStyle', label: 'Visual Mode', type: 'float', value: 0, min: 0, max: 2, step: 1 },
    { id: 'speed', label: 'Flow Speed', type: 'float', value: 1.0, min: 0.0, max: 5.0, step: 0.1 },
    { id: 'intensity', label: 'Intensity', type: 'float', value: 1.2, min: 0.0, max: 3.0, step: 0.1 },
    { id: 'targetColor', label: 'Primary Color', type: 'color', value: [0.0, 0.94, 1.0] },
    { id: 'accentColor', label: 'Accent Color', type: 'color', value: [0.5, 0.0, 1.0] }
  ]);

  const paramsRef = useRef(params);
  useEffect(() => { paramsRef.current = params; }, [params]);

  const STANDARD_HEADER_SIZE = 48;
  const layout = calculateUniformLayout(params, STANDARD_HEADER_SIZE);
  const TOTAL_BUFFER_SIZE = Math.ceil(layout.size / 16) * 16; 

  const DEFAULT_CAMERA = { centerX: 0.0, centerY: 0.35, zoom: 0.8, isDragging: false, lastX: 0, lastY: 0 };
  const cameraState = useRef({ ...DEFAULT_CAMERA });
  const mouseState = useRef({ x: 0, y: 0, isDown: 0 });

  useImperativeHandle(forwardedRef, () => ({
    capture: (quality = 1) => { capturePendingRef.current = quality; },
    copyToClipboard: () => { copyPendingRef.current = true; },
    resetCamera: () => { cameraState.current = { ...DEFAULT_CAMERA }; },
    setTargetColor: (rgb) => { 
        setParams(prev => prev.map(p => p.id === 'targetColor' ? { ...p, value: rgb } : p)); 
    },
  }));

  // --- Initialize Mock Data ---
  useEffect(() => {
    // Generate data for pie chart
    const data = [];
    for(let i=0; i<15; i++) {
        data.push({
            name: `Asset ${i}`,
            current_price: (Math.random()*100).toFixed(2),
            market_cap: 1000000000 * Math.exp(-i/5),
            total_volume: 100000000 * Math.random(),
            price_change_percentage_24h: (Math.random() - 0.5) * 20
        });
    }
    if (onDataLoaded) onDataLoaded(data);
  }, []);

  const rebind = (device: GPUDevice) => {
      if (!pipelineRef.current || !uniformBufferRef.current) return;
      const bindGroup = device.createBindGroup({
          layout: pipelineRef.current.getBindGroupLayout(0),
          entries: [
              { binding: 0, resource: { buffer: uniformBufferRef.current } },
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
    const renderPass = commandEncoder.beginRenderPass({ colorAttachments: [{ view: textureView, clearValue: { r: 0.03, g: 0.03, b: 0.03, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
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
        {showUI && <ParamsControlPanel params={params} setParams={setParams} />}
    </>
  );
});

export default WebGPURenderer;
