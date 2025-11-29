
import React, { useState, useEffect, useRef } from 'react';
import WebGPURenderer, { WebGPURendererRef, HoverData, LabelData } from './components/FireRenderer';
import { ErrorDisplay, MenuBar, MenuGroup, ShaderEditor, StatusBar, DataInspector, ViewControls, LabelOverlay, Sidebar, AssetTable, DashboardOverlay, MarketPieChart } from './components/UIComponents';
import { ShaderError } from './types';
import { BOILERPLATE_SHADER_WGSL } from './constants';

const App: React.FC = () => {
  const [error, setError] = useState<ShaderError | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [shaderCode, setShaderCode] = useState(BOILERPLATE_SHADER_WGSL);
  const [stats, setStats] = useState({ fps: 0, width: 0, height: 0 });
  const [hoverData, setHoverData] = useState<HoverData>({ x: 0, y: 0, value: 0, change: 0, volume: 0, active: false });
  const [labels, setLabels] = useState<LabelData[]>([]);
  const [marketData, setMarketData] = useState<any[]>([]);
  
  // View State
  const [activeView, setActiveView] = useState('map'); // 'map', 'analytics', 'table', 'chart'

  const rendererRef = useRef<WebGPURendererRef>(null);

  // Debounce Shader Updates
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCodeChange = (newCode: string) => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
          setShaderCode(newCode);
      }, 500); 
  };

  // Menu Configuration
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
    <div className="w-screen h-screen relative bg-[#050505] overflow-hidden font-sans text-white select-none pt-10 pb-6 antialiased flex">
      
      {/* Sidebar Navigation */}
      <Sidebar activeView={activeView} onViewChange={setActiveView} />

      <div className="flex-1 relative h-full">
          {/* Top Menu Bar */}
          <MenuBar menus={menus} />
          
          {/* Main 3D Canvas Layer (Always rendered, blurred when background) */}
          <div className={`absolute inset-0 z-0 top-10 bottom-0 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] 
              ${showEditor ? 'translate-x-[550px]' : 'translate-x-0'}
              ${activeView !== 'map' ? 'filter blur-2xl opacity-40 scale-105' : 'opacity-100'}
          `}>
            <WebGPURenderer 
              ref={rendererRef}
              shaderCode={shaderCode}
              onError={(e) => setError(e)}
              onClearError={() => setError(null)}
              onStatsUpdate={setStats}
              onHoverUpdate={setHoverData}
              onLabelsUpdate={setLabels}
              onDataLoaded={setMarketData}
              showUI={activeView === 'map'}
            />
            {/* 3D Overlays (Only show in Map View) */}
            <div className={`transition-opacity duration-300 ${activeView === 'map' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                <LabelOverlay labels={labels} />
            </div>
          </div>

          {/* Map View Controls */}
          {activeView === 'map' && (
             <div className="relative z-10 pointer-events-auto">
                 <ViewControls 
                    onSortChange={(m) => rendererRef.current?.setSortMode(m)}
                    onHeightChange={(m) => rendererRef.current?.setHeightMode(m)}
                 />
                 <DataInspector data={hoverData} />
             </div>
          )}

          {/* Analytics View */}
          {activeView === 'analytics' && (
             <DashboardOverlay data={marketData} />
          )}

          {/* Chart View */}
          {activeView === 'chart' && (
             <MarketPieChart data={marketData} />
          )}

          {/* Table View */}
          {activeView === 'table' && (
             <AssetTable data={marketData} />
          )}

          {/* Global Overlays */}
          <div className="pointer-events-auto">
               <ErrorDisplay error={error} onClose={() => setError(null)} />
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
