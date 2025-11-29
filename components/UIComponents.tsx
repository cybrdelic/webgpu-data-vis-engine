
import React, { useState, useEffect, useRef } from 'react';
import { ShaderError } from '../types';
import Editor, { useMonaco, Monaco } from '@monaco-editor/react';

// --- Types ---
export interface MenuItem {
    label: string;
    action: () => void;
    shortcut?: string;
}

export interface MenuGroup {
    label: string;
    items: MenuItem[];
}

export interface PieChartConfig {
    innerRadius?: number;
    explosion?: number;
    rotationSpeed?: number;
    gapSize?: number;
    activeColor?: number[];
}

// --- Icons ---
const CopyIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
  </svg>
);

const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-500">
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
);

// --- Components ---

export const DocsOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    return (
        <div className="absolute inset-0 z-[60] bg-black/90 backdrop-blur-xl flex items-center justify-center p-8">
            <div className="bg-[#050505] border border-white/10 w-full max-w-4xl h-full max-h-[800px] rounded-lg flex flex-col shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                    <div>
                        <h2 className="text-2xl font-bold text-white tracking-tight mb-1">Web Component Usage</h2>
                    </div>
                    <button onClick={onClose} className="px-4 py-2 border border-white/20 hover:bg-white/10 text-xs font-bold uppercase tracking-widest transition-colors rounded">
                        Close
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar p-8 space-y-12">
                    <p className="text-gray-400">Documentation content here...</p>
                </div>
            </div>
        </div>
    );
};

export const MarketPieChart: React.FC<{ data: any[], config?: PieChartConfig, onHoverColor?: (color: string) => void }> = ({ data, config = {} as PieChartConfig, onHoverColor }) => {
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [entranceAnim, setEntranceAnim] = useState(false);
    const legendItemRefs = useRef<(HTMLDivElement | null)[]>([]);

    const holeSize = config.innerRadius || 0.6;
    const explosion = config.explosion || 0.15;
    const speed = config.rotationSpeed || 12;
    const gap = config.gapSize || 0.02;
    const glowColor = config.activeColor || [0, 0.94, 1.0];

    useEffect(() => {
        const timer = setTimeout(() => setEntranceAnim(true), 100);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (hoveredIndex !== null && legendItemRefs.current[hoveredIndex]) {
            legendItemRefs.current[hoveredIndex]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [hoveredIndex]);

    if (!data || data.length === 0) return null;

    const sorted = [...data].sort((a,b) => (b.market_cap || 0) - (a.market_cap || 0));
    const top = sorted.slice(0, 8);
    const otherCap = sorted.slice(8).reduce((acc, curr) => acc + (curr.market_cap || 0), 0);
    const totalCap = sorted.reduce((acc, curr) => acc + (curr.market_cap || 0), 0);
    
    const chartData = [
        ...top.map(c => ({ name: c.name, value: c.market_cap || 0, color: '', price: c.current_price })),
        { name: 'Others', value: otherCap, color: '#333', price: 0 }
    ];

    const colors = ['#00f0ff', '#00ff41', '#ffe600', '#ff003c', '#bd00ff', '#ff8400', '#0047ff', '#ffffff', '#22d3ee'];
    let cumPercent = 0;
    
    const slices = chartData.map((slice, i) => {
        const percent = slice.value / totalCap;
        const startPercent = cumPercent;
        cumPercent += percent;
        const endPercent = cumPercent;
        
        const startX = Math.cos(2 * Math.PI * startPercent - Math.PI / 2);
        const startY = Math.sin(2 * Math.PI * startPercent - Math.PI / 2);
        const endX = Math.cos(2 * Math.PI * endPercent - Math.PI / 2);
        const endY = Math.sin(2 * Math.PI * endPercent - Math.PI / 2);
        
        const midAngle = 2 * Math.PI * (startPercent + percent/2) - Math.PI / 2;
        const explodeX = Math.cos(midAngle) * explosion; 
        const explodeY = Math.sin(midAngle) * explosion;

        const largeArcFlag = percent > 0.5 ? 1 : 0;
        const pathData = `M 0 0 L ${startX} ${startY} A 1 1 0 ${largeArcFlag} 1 ${endX} ${endY} Z`;
        
        return { 
            ...slice, 
            path: pathData, 
            color: slice.name === 'Others' ? '#334155' : colors[i % colors.length],
            explodeStyle: { transform: `translate(${explodeX}px, ${explodeY}px)` },
            midAngle
        };
    });

    useEffect(() => {
        if (onHoverColor) {
            if (hoveredIndex !== null) {
                onHoverColor(slices[hoveredIndex].color);
            } else {
                onHoverColor('#00f0ff');
            }
        }
    }, [hoveredIndex]);

    const activeSlice = hoveredIndex !== null ? slices[hoveredIndex] : null;
    const centerLabel = activeSlice ? activeSlice.name : "Total Cap";
    const centerValue = activeSlice 
        ? `$${(activeSlice.value/1e9).toFixed(2)}B` 
        : `$${(totalCap/1e9).toFixed(2)}B`;
    const centerSub = activeSlice && activeSlice.price ? `$${activeSlice.price}` : "Global Market";

    const toHex = (c: number) => Math.round(c * 255).toString(16).padStart(2, '0');
    const glowHex = `#${toHex(glowColor[0])}${toHex(glowColor[1])}${toHex(glowColor[2])}`;

    return (
        <div className={`absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-700 ${entranceAnim ? 'opacity-100' : 'opacity-0'}`}>
            <div className="bg-black/40 backdrop-blur-md border border-white/5 rounded-2xl flex flex-col md:flex-row items-center justify-center gap-12 p-12 shadow-2xl pointer-events-auto">
                <div className="relative w-72 h-72 md:w-[450px] md:h-[450px] shrink-0" style={{ perspective: '1000px' }}>
                    <svg 
                        viewBox="-1.4 -1.4 2.8 2.8" 
                        className={`w-full h-full drop-shadow-2xl transition-transform duration-1000 ease-out ${entranceAnim ? 'rotate-0 scale-100' : '-rotate-90 scale-75'}`}
                        style={{ transformStyle: 'preserve-3d' }}
                    >
                        <defs>
                            <filter id="neon-bloom" x="-100%" y="-100%" width="300%" height="300%">
                                <feGaussianBlur stdDeviation="0.08" result="coloredBlur" />
                                <feMerge>
                                    <feMergeNode in="coloredBlur" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        </defs>

                        {slices.map((slice, i) => {
                            const isHovered = hoveredIndex === i;
                            const isDimmed = hoveredIndex !== null && !isHovered;
                            
                            return (
                                <g key={i} 
                                   style={{ 
                                       transition: 'all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                                       transform: isHovered ? slice.explodeStyle.transform : 'translate(0,0)',
                                       opacity: isDimmed ? 0.3 : 1
                                   }}
                                   onMouseEnter={() => setHoveredIndex(i)}
                                   onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    <path 
                                        d={slice.path} 
                                        fill={slice.color} 
                                        stroke="#050505" 
                                        strokeWidth={gap} 
                                        className="cursor-pointer"
                                        style={{ 
                                            filter: isHovered ? 'url(#neon-bloom)' : 'none',
                                        }}
                                    />
                                </g>
                            );
                        })}
                        
                        <circle cx="0" cy="0" r={holeSize} fill="#050505" stroke="#333" strokeWidth="0.01" />
                        
                        <circle 
                            cx="0" cy="0" r={holeSize - 0.03} 
                            fill="none" 
                            stroke={activeSlice ? activeSlice.color : glowHex} 
                            strokeWidth="0.01" 
                            strokeDasharray="0.1 0.1" 
                            className="animate-spin-slow"
                            style={{ animationDuration: `${60 / Math.max(1, speed)}s` }}
                        />
                    </svg>

                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="text-center transition-all duration-300 transform">
                            <div className="text-gray-500 text-[10px] font-mono uppercase tracking-[0.2em] mb-1 animate-pulse">{centerLabel}</div>
                            <div className={`text-4xl md:text-5xl font-bold tracking-tighter mb-1 transition-colors duration-300 ${activeSlice ? 'text-white' : 'text-gray-200'}`} style={{ textShadow: activeSlice ? `0 0 20px ${activeSlice.color}40` : 'none' }}>
                                {centerValue}
                            </div>
                            <div className="text-xs font-mono text-gray-400 bg-white/5 rounded-full px-3 py-1 inline-block border border-white/5">
                                {centerSub}
                            </div>
                        </div>
                    </div>
                </div>
                
                {/* Interactive Legend */}
                <div className="flex flex-col gap-2 max-h-96 overflow-y-auto custom-scrollbar pr-4 w-full md:w-80">
                     <h3 className="text-white font-bold uppercase tracking-widest text-sm mb-4 border-b border-white/10 pb-2 flex justify-between items-center">
                        <span>Assets</span>
                        <span className="text-[9px] bg-white/10 px-2 py-1 rounded text-gray-400">LIVE</span>
                     </h3>
                     
                     {slices.map((slice, i) => {
                         const isHovered = hoveredIndex === i;
                         const percent = ((slice.value / totalCap) * 100).toFixed(1);
                         
                         return (
                             <div 
                                key={i} 
                                ref={(el) => legendItemRefs.current[i] = el}
                                onMouseEnter={() => setHoveredIndex(i)}
                                onMouseLeave={() => setHoveredIndex(null)}
                                className={`flex items-center gap-3 text-xs font-mono p-3 rounded-md transition-all duration-200 cursor-pointer border border-transparent
                                    ${isHovered ? 'bg-white/10 border-white/20 translate-x-2' : 'hover:bg-white/5 text-gray-400'}
                                `}
                             >
                                 <div 
                                    className={`w-3 h-3 rounded-full shrink-0 transition-all duration-300 ${isHovered ? 'scale-125 shadow-[0_0_10px_currentColor]' : ''}`} 
                                    style={{ backgroundColor: slice.color, color: slice.color }}
                                 ></div>
                                 
                                 <div className="flex flex-col">
                                     <span className={`font-bold transition-colors ${isHovered ? 'text-white' : 'text-gray-300'}`}>{slice.name}</span>
                                     {isHovered && <span className="text-[9px] text-gray-500">Vol: ${(slice.value/1e9).toFixed(2)}B</span>}
                                 </div>
                                 
                                 <span className={`ml-auto font-bold transition-all ${isHovered ? 'text-white text-sm' : ''}`}>
                                    {percent}%
                                 </span>
                             </div>
                         );
                     })}
                </div>
            </div>
        </div>
    )
}

interface StatusBarProps {
    fps: number;
    resolution: string;
}

export const StatusBar: React.FC<StatusBarProps> = ({ fps, resolution }) => (
    <div className="fixed bottom-0 left-0 right-0 h-6 bg-black/90 border-t border-white/10 backdrop-blur-md flex items-center justify-between px-4 text-[10px] font-mono uppercase text-gray-500 z-50 select-none">
        <div className="flex gap-4">
            <span className="text-blue-500 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
                Connected
            </span>
            <span>{resolution}</span>
        </div>
        <div className="flex gap-4">
             <span>{fps} FPS</span>
             <span className="hidden sm:inline text-gray-300">Live Market Data</span>
        </div>
    </div>
);

interface ErrorDisplayProps {
  error: ShaderError | null;
  onClose: () => void;
}

export const ErrorDisplay: React.FC<ErrorDisplayProps> = ({ error, onClose }) => {
  if (!error) return null;
  return (
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl px-6">
      <div className="bg-black/95 border border-red-600 shadow-[0_0_50px_rgba(220,38,38,0.3)] backdrop-blur-xl p-6 rounded-lg">
            <div className="flex justify-between items-start mb-4">
                <h2 className="text-sm font-bold text-red-500 uppercase tracking-widest">Rendering Error</h2>
                <button onClick={() => navigator.clipboard.writeText(error.message)} className="text-red-800 hover:text-red-500 text-[10px] uppercase tracking-widest transition-colors">
                    Copy
                </button>
            </div>
            <div className="font-mono text-xs text-red-300 mb-6 bg-red-950/30 p-4 rounded border border-red-900/50 whitespace-pre-wrap select-text overflow-x-auto max-h-60 custom-scrollbar">
                {error.message}
            </div>
            <button onClick={onClose} className="w-full border border-red-900 text-red-500 py-2 hover:bg-red-900/20 uppercase text-xs font-bold tracking-widest transition-all rounded">Dismiss</button>
      </div>
    </div>
  );
};

export const MenuBar: React.FC<{ menus: MenuGroup[] }> = ({ menus }) => {
    const [openMenu, setOpenMenu] = useState<string | null>(null);

    return (
        <div className="fixed top-0 left-0 right-0 h-10 bg-black/90 border-b border-white/10 flex items-center px-4 z-50 select-none backdrop-blur-md">
            <div className="font-bold tracking-tighter mr-8 text-sm">DATAVIZ<span className="text-blue-500">.GPU</span></div>
            <div className="flex h-full">
                {menus.map(menu => (
                    <div key={menu.label} className="relative h-full" onMouseEnter={() => openMenu && setOpenMenu(menu.label)}>
                        <button 
                            onClick={() => setOpenMenu(openMenu === menu.label ? null : menu.label)}
                            className={`h-full px-4 text-[10px] font-bold uppercase tracking-widest transition-colors ${openMenu === menu.label ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white'}`}
                        >
                            {menu.label}
                        </button>
                        {openMenu === menu.label && (
                            <>
                                <div className="fixed inset-0 z-40" onClick={() => setOpenMenu(null)} />
                                <div className="absolute top-full left-0 min-w-[220px] bg-black/95 border border-white/20 shadow-2xl py-2 z-50 backdrop-blur-xl rounded-b-lg">
                                    {menu.items.map((item, i) => (
                                        <button 
                                            key={i} 
                                            onClick={() => { item.action(); setOpenMenu(null); }}
                                            className="w-full text-left px-4 py-2 text-[10px] font-mono text-gray-300 hover:bg-blue-500/20 hover:text-blue-400 flex justify-between group transition-colors"
                                        >
                                            <span className="uppercase tracking-wider">{item.label}</span>
                                            {item.shortcut && <span className="text-gray-600 group-hover:text-blue-400 opacity-50">{item.shortcut}</span>}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

interface ShaderEditorProps {
    isOpen: boolean;
    onClose: () => void;
    code: string;
    onCodeChange: (code: string) => void;
    error: ShaderError | null;
}

export const ShaderEditor: React.FC<ShaderEditorProps> = ({ isOpen, onClose, code, onCodeChange, error }) => {
    const [copied, setCopied] = useState(false);
    const editorRef = useRef<any>(null);
    const monacoRef = useRef<Monaco | null>(null);

    const handleCopy = async () => {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleBeforeMount = (monaco: Monaco) => {
        monaco.languages.register({ id: 'wgsl' });
        monaco.languages.setMonarchTokensProvider('wgsl', {
            keywords: ['fn', 'let', 'var', 'if', 'else', 'for', 'return', 'struct', 'uniform', 'storage', 'read', 'write', 'read_write', 'step', 'mix', 'smoothstep', 'length', 'sin', 'cos', 'fract', 'floor', 'ceil', 'abs', 'pow', 'sqrt', 'exp', 'log', 'min', 'max', 'clamp', 'normalize', 'cross', 'dot', 'reflect'],
            typeKeywords: ['f32', 'i32', 'u32', 'bool', 'vec2f', 'vec3f', 'vec4f', 'mat4x4f', 'mat3x3f', 'array'],
            tokenizer: {
                root: [
                    [/[a-z_$][\w$]*/, { cases: { '@keywords': 'keyword', '@typeKeywords': 'type', '@default': 'identifier' } }],
                    [/[0-9]+(\.[0-9]*)?/, 'number'],
                    [/\/\/.*/, 'comment'],
                ]
            }
        });
        monaco.editor.defineTheme('void-dark', {
            base: 'vs-dark',
            inherit: true,
            rules: [],
            colors: { 'editor.background': '#050505' }
        });
    };

    const handleOnMount = (editor: any, monaco: Monaco) => {
        editorRef.current = editor;
        monacoRef.current = monaco;
    };

    return (
        <div className={`fixed top-10 left-16 bottom-6 w-[550px] bg-black/95 border-r border-white/10 z-30 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] backdrop-blur-sm ${isOpen ? 'translate-x-0' : '-translate-x-[120%]'}`}>
            <div className="h-10 border-b border-white/10 flex items-center justify-between px-4 bg-white/5">
                <div className="flex items-center gap-4">
                    <span className="text-[10px] font-bold font-mono text-gray-400 uppercase tracking-widest">shader.wgsl</span>
                    {error && <span className="text-[10px] text-red-500 animate-pulse font-bold">● ERR</span>}
                </div>
                <div className="flex items-center gap-4">
                    <button 
                        onClick={handleCopy} 
                        className="flex items-center gap-2 text-gray-500 hover:text-white transition-colors group"
                    >
                        {copied ? <CheckIcon /> : <CopyIcon />}
                        <span className="font-mono uppercase text-[9px] tracking-widest group-hover:text-blue-400">{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <div className="w-px h-3 bg-white/10"></div>
                    <button onClick={onClose} className="text-[9px] text-gray-500 hover:text-white uppercase font-mono tracking-widest hover:text-red-400 transition-colors">Close</button>
                </div>
            </div>
            <div className="w-full h-[calc(100%-40px)]">
                <Editor
                    height="100%"
                    defaultLanguage="wgsl"
                    theme="void-dark"
                    value={code}
                    onChange={(val) => val && onCodeChange(val)}
                    beforeMount={handleBeforeMount}
                    onMount={handleOnMount}
                    options={{ 
                        minimap: { enabled: false }, 
                        fontSize: 12, 
                        fontFamily: "'JetBrains Mono', monospace",
                        scrollBeyondLastLine: false,
                        padding: { top: 16 },
                        lineNumbers: 'on',
                        renderLineHighlight: 'line',
                    }}
                />
            </div>
        </div>
    );
};
