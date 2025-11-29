
import React, { useState, useEffect, useRef } from 'react';
import WebGPURenderer, { WebGPURendererRef } from './components/FireRenderer';
import { ErrorDisplay, MenuBar, MenuGroup, ShaderEditor, StatusBar, MarketPieChart, DocsOverlay } from './components/UIComponents';
import { ParamsControlPanel } from './components/ShaderParams';
import { ShaderError, ShaderParam } from './types';
import { BOILERPLATE_SHADER_WGSL } from './constants';

const App: React.FC = () => {
  const [error, setError] = useState<ShaderError | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [shaderCode, setShaderCode] = useState(BOILERPLATE_SHADER_WGSL);
  const [stats, setStats] = useState({ fps: 0, width: 0, height: 0 });
  const [marketData, setMarketData] = useState<any[]>([]);
  
  // UI + WebGPU Params Combined
  const [chartParams, setChartParams] = useState<ShaderParam[]>([
    // UI Props
    { id: 'innerRadius', label: 'Hole Size', type: 'float', value: 0.65, min: 0.0, max: 0.9, step: 0.05 },
    { id: 'explosion', label: 'Explosion', type: 'float', value: 0.15, min: 0.0, max: 0.5, step: 0.01 },
    { id: 'rotationSpeed', label: 'Spin Speed', type: 'float', value: 12.0, min: 0.0, max: 60.0, step: 1.0 },
    { id: 'activeColor', label: 'Glow Color', type: 'color', value: [0.0, 0.94, 1.0] },
  ]);

  const rendererRef = useRef<WebGPURendererRef>(null);

  const handlePieHoverColor = (colorHex: string) => {
      if (rendererRef.current) {
          const r = parseInt(colorHex.substring(1,3), 16) / 255;
          const g = parseInt(colorHex.substring(3,5), 16) / 255;
          const b = parseInt(colorHex.substring(5,7), 16) / 255;
          rendererRef.current.setTargetColor([r, g, b]);
      }
  };

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCodeChange = (newCode: string) => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
          setShaderCode(newCode);
      }, 500); 
  };

  const getChartConfig = () => {
      const config: any = {};
      chartParams.forEach(p => config[p.id] = p.value);
      return config;
  };

  const menus: MenuGroup[] = [
    {
        label: 'File',
        items: [
            { label: 'Reload Data', action: () => window.location.reload(), shortcut: 'CMD+R' },
        ]
    },
    {
        label: 'View',
        items: [
             { label: 'Reset Camera', action: () => rendererRef.current?.resetCamera(), shortcut: 'R' },
             { label: 'Toggle Code Editor', action: () => setShowEditor(!showEditor), shortcut: 'E' },
             { label: 'Fullscreen', action: () => {
                if (!document.fullscreenElement) document.documentElement.requestFullscreen();
                else if (document.exitFullscreen) document.exitFullscreen();
            }, shortcut: 'F11' }
        ]
    },
    {
        label: 'Edit',
        items: [
            { label: 'Copy Shader Source', action: () => navigator.clipboard.writeText(shaderCode), shortcut: 'CMD+C' },
        ]
    },
    {
        label: 'Export',
        items: [
            { label: 'Download PNG', action: () => rendererRef.current?.capture(1), shortcut: 'CMD+S' },
            { label: 'Copy Image', action: () => rendererRef.current?.copyToClipboard(), shortcut: 'CMD+SHIFT+C' },
        ]
    }
  ];

  return (
    <div className="w-screen h-screen relative bg-[#050505] overflow-hidden font-sans text-white select-none pt-10 pb-6 antialiased flex flex-col">
      <div className="flex-1 relative h-full">
          <MenuBar menus={menus} />
          
          {/* WebGPU Background */}
          <div className={`absolute inset-0 z-0 top-10 bottom-0 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${showEditor ? 'translate-x-[550px]' : 'translate-x-0'}`}>
            <WebGPURenderer 
              ref={rendererRef}
              shaderCode={shaderCode}
              onError={(e) => setError(e)}
              onClearError={() => setError(null)}
              onStatsUpdate={setStats}
              onDataLoaded={setMarketData}
              showUI={true}
            />
          </div>

          {/* Foreground UI */}
          <div className="relative z-10 pointer-events-none w-full h-full">
             <div className="pointer-events-auto h-full">
                <MarketPieChart 
                    data={marketData} 
                    config={getChartConfig()} 
                    onHoverColor={handlePieHoverColor}
                />
             </div>
             
             {/* Combined Controls: UI Params are handled here, WebGPU params are inside FireRenderer's ParamsControlPanel */}
             <div className="pointer-events-auto">
                <ParamsControlPanel params={chartParams} setParams={setChartParams} />
             </div>
          </div>

          <div className="pointer-events-auto">
               <ErrorDisplay error={error} onClose={() => setError(null)} />
               {showDocs && <DocsOverlay onClose={() => setShowDocs(false)} />}
               <ShaderEditor 
                    isOpen={showEditor} 
                    onClose={() => setShowEditor(false)} 
                    code={shaderCode} 
                    onCodeChange={handleCodeChange} 
                    error={error}
               />
               <StatusBar fps={stats.fps} resolution={`${stats.width}x${stats.height}`} />
          </div>
      </div>
    </div>
  );
};

export default App;
