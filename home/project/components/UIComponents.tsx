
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

export interface LabelData {
    id: number;
    x: number;
    y: number;
    text: string;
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

const DashboardIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7"></rect>
        <rect x="14" y="3" width="7" height="7"></rect>
        <rect x="14" y="14" width="7" height="7"></rect>
        <rect x="3" y="14" width="7" height="7"></rect>
    </svg>
);

const GlobeIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="2" y1="12" x2="22" y2="12"></line>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
    </svg>
);

const TableIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"></path>
    </svg>
);

const PieChartIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path>
        <path d="M22 12A10 10 0 0 0 12 2v10z"></path>
    </svg>
);

// --- Components ---

export const Sidebar: React.FC<{ activeView: string; onViewChange: (v: string) => void }> = ({ activeView, onViewChange }) => {
    return (
        <div className="fixed top-10 left-0 bottom-6 w-16 bg-black/90 border-r border-white/10 flex flex-col items-center py-4 z-50 backdrop-blur-xl">
             <button onClick={() => onViewChange('analytics')} className={`p-3 rounded-xl mb-4 transition-all ${activeView === 'analytics' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'text-gray-500 hover:text-white hover:bg-white/10'}`}>
                 <DashboardIcon />
             </button>
             <button onClick={() => onViewChange('map')} className={`p-3 rounded-xl mb-4 transition-all ${activeView === 'map' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'text-gray-500 hover:text-white hover:bg-white/10'}`}>
                 <GlobeIcon />
             </button>
             <button onClick={() => onViewChange('chart')} className={`p-3 rounded-xl mb-4 transition-all ${activeView === 'chart' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'text-gray-500 hover:text-white hover:bg-white/10'}`}>
                 <PieChartIcon />
             </button>
             <button onClick={() => onViewChange('table')} className={`p-3 rounded-xl mb-4 transition-all ${activeView === 'table' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'text-gray-500 hover:text-white hover:bg-white/10'}`}>
                 <TableIcon />
             </button>
        </div>
    );
};

export const AssetTable: React.FC<{ data: any[] }> = ({ data }) => {
    return (
        <div className="absolute inset-4 top-16 left-20 bg-black/80 backdrop-blur-xl border border-white/10 rounded-lg overflow-hidden flex flex-col">
            <div className="p-4 border-b border-white/10 bg-white/5 flex justify-between items-center">
                <h2 className="text-sm font-bold uppercase tracking-widest text-white">Market Data</h2>
                <span className="text-xs font-mono text-gray-400">{data.length} Assets Loaded</span>
            </div>
            <div className="flex-1 overflow-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                    <thead className="bg-white/5 sticky top-0 z-10">
                        <tr>
                            <th className="p-3 text-[10px] uppercase font-bold text-gray-400 tracking-wider">Asset</th>
                            <th className="p-3 text-[10px] uppercase font-bold text-gray-400 tracking-wider text-right">Price</th>
                            <th className="p-3 text-[10px] uppercase font-bold text-gray-400 tracking-wider text-right">24h %</th>
                            <th className="p-3 text-[10px] uppercase font-bold text-gray-400 tracking-wider text-right">Market Cap</th>
                            <th className="p-3 text-[10px] uppercase font-bold text-gray-400 tracking-wider text-right">Volume</th>
                        </tr>
                    </thead>
                    <tbody className="font-mono text-xs">
                        {data.map((row, i) => (
                            <tr key={i} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                                <td className="p-3 font-bold text-white">{row.name}</td>
                                <td className="p-3 text-right text-gray-300">${row.current_price}</td>
                                <td className={`p-3 text-right ${(row.price_change_percentage_24h || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {(row.price_change_percentage_24h || 0).toFixed(2)}%
                                </td>
                                <td className="p-3 text-right text-gray-400">${(row.market_cap || 0).toLocaleString()}</td>
                                <td className="p-3 text-right text-gray-400">${(row.total_volume || 0).toLocaleString()}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export const MarketPieChart: React.FC<{ data: any[] }> = ({ data }) => {
    if (!data || data.length === 0) return null;

    // Process Data
    const sorted = [...data].sort((a,b) => (b.market_cap || 0) - (a.market_cap || 0));
    const top = sorted.slice(0, 8);
    const otherCap = sorted.slice(8).reduce((acc, curr) => acc + (curr.market_cap || 0), 0);
    const totalCap = sorted.reduce((acc, curr) => acc + (curr.market_cap || 0), 0);
    
    const chartData = [
        ...top.map(c => ({ name: c.name, value: c.market_cap || 0, color: '' })),
        { name: 'Others', value: otherCap, color: '#333' }
    ];

    // Neon palette
    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#6366f1', '#14b8a6', '#22d3ee'];
    
    let cumPercent = 0;
    
    const slices = chartData.map((slice, i) => {
        const percent = slice.value / totalCap;
        const startPercent = cumPercent;
        cumPercent += percent;
        const endPercent = cumPercent;
        
        // Coordinates
        const startX = Math.cos(2 * Math.PI * startPercent - Math.PI / 2);
        const startY = Math.sin(2 * Math.PI * startPercent - Math.PI / 2);
        const endX = Math.cos(2 * Math.PI * endPercent - Math.PI / 2);
        const endY = Math.sin(2 * Math.PI * endPercent - Math.PI / 2);
        
        const largeArcFlag = percent > 0.5 ? 1 : 0;
        
        const pathData = `M 0 0 L ${startX} ${startY} A 1 1 0 ${largeArcFlag} 1 ${endX} ${endY} Z`;
        
        return { ...slice, path: pathData, color: slice.name === 'Others' ? '#334155' : colors[i % colors.length] };
    });

    return (
        <div className="absolute inset-4 top-16 left-20 bg-black/80 backdrop-blur-xl border border-white/10 rounded-lg flex flex-col md:flex-row items-center justify-center gap-12 p-8 shadow-2xl">
            <div className="relative w-64 h-64 md:w-96 md:h-96 shrink-0">
                <svg viewBox="-1.2 -1.2 2.4 2.4" className="w-full h-full transform -rotate-0 drop-shadow-2xl">
                    {slices.map((slice, i) => (
                        <path 
                            key={i} 
                            d={slice.path} 
                            fill={slice.color} 
                            stroke="#050505" 
                            strokeWidth="0.02"
                            className="hover:opacity-80 transition-opacity cursor-pointer"
                        >
                            <title>{slice.name}: {((slice.value / totalCap) * 100).toFixed(1)}%</title>
                        </path>
                    ))}
                    {/* Inner Circle for Donut Chart look */}
                    <circle cx="0" cy="0" r="0.6" fill="#050505" />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="text-center">
                        <div className="text-gray-500 text-xs font-mono uppercase tracking-widest mb-1">Total Cap</div>
                        <div className="text-white text-2xl font-bold tracking-tight">${(totalCap/1e9).toFixed(1)}B</div>
                    </div>
                </div>
            </div>
            
            {/* Legend */}
            <div className="flex flex-col gap-2 max-h-96 overflow-y-auto custom-scrollbar pr-4 w-full md:w-auto">
                 <h3 className="text-white font-bold uppercase tracking-widest text-sm mb-4 border-b border-white/10 pb-2">Market Dominance</h3>
                 {slices.map((slice, i) => (
                     <div key={i} className="flex items-center gap-3 text-xs font-mono hover:bg-white/5 p-2 rounded transition-colors cursor-default">
                         <div className="w-3 h-3 rounded-full shrink-0 shadow-[0_0_10px_currentColor]" style={{ backgroundColor: slice.color, color: slice.color }}></div>
                         <span className="text-gray-300 w-24 truncate">{slice.name}</span>
                         <span className="text-white font-bold ml-auto">{((slice.value / totalCap) * 100).toFixed(1)}%</span>
                     </div>
                 ))}
            </div>
        </div>
    )
}

export const DashboardOverlay: React.FC<{ data: any[] }> = ({ data }) => {
    const topGainer = data.reduce((prev, current) => ((prev.price_change_percentage_24h || 0) > (current.price_change_percentage_24h || 0)) ? prev : current, {});
    const topLoser = data.reduce((prev, current) => ((prev.price_change_percentage_24h || 0) < (current.price_change_percentage_24h || 0)) ? prev : current, {});
    const totalCap = data.reduce((acc, curr) => acc + (curr.market_cap || 0), 0);

    return (
        <div className="absolute inset-4 top-16 left-20 grid grid-cols-1 md:grid-cols-3 gap-6 overflow-auto">
             {/* Stats Cards */}
             <div className="bg-black/80 backdrop-blur-xl border border-white/10 p-6 rounded-lg shadow-2xl">
                 <h3 className="text-xs uppercase font-bold text-gray-500 mb-2">Total Market Cap</h3>
                 <div className="text-3xl font-mono text-white font-light">${(totalCap / 1e9).toFixed(2)}B</div>
                 <div className="w-full bg-white/10 h-1 mt-4 rounded-full overflow-hidden">
                     <div className="h-full bg-blue-500 w-2/3 animate-pulse"></div>
                 </div>
             </div>

             <div className="bg-black/80 backdrop-blur-xl border border-white/10 p-6 rounded-lg shadow-2xl relative overflow-hidden group">
                 <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                     <svg width="64" height="64" viewBox="0 0 24 24" fill="currentColor" className="text-emerald-500"><path d="M12 2L2 22h20L12 2z"/></svg>
                 </div>
                 <h3 className="text-xs uppercase font-bold text-emerald-500 mb-2">Top Gainer</h3>
                 <div className="text-2xl font-bold text-white mb-1">{topGainer.name || "Loading..."}</div>
                 <div className="text-xl font-mono text-emerald-400">+{parseFloat(topGainer.price_change_percentage_24h || 0).toFixed(2)}%</div>
             </div>

             <div className="bg-black/80 backdrop-blur-xl border border-white/10 p-6 rounded-lg shadow-2xl relative overflow-hidden group">
                 <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                     <svg width="64" height="64" viewBox="0 0 24 24" fill="currentColor" className="text-rose-500"><path d="M12 22L22 2H2L12 22z"/></svg>
                 </div>
                 <h3 className="text-xs uppercase font-bold text-rose-500 mb-2">Top Loser</h3>
                 <div className="text-2xl font-bold text-white mb-1">{topLoser.name || "Loading..."}</div>
                 <div className="text-xl font-mono text-rose-400">{parseFloat(topLoser.price_change_percentage_24h || 0).toFixed(2)}%</div>
             </div>

             {/* Recent Activity / Mini Table */}
             <div className="md:col-span-2 bg-black/80 backdrop-blur-xl border border-white/10 p-6 rounded-lg shadow-2xl flex flex-col">
                 <h3 className="text-xs uppercase font-bold text-gray-500 mb-4">High Volume Activity</h3>
                 <div className="flex-1 overflow-auto custom-scrollbar max-h-64">
                     {data.sort((a,b) => (b.total_volume || 0) - (a.total_volume || 0)).slice(0, 10).map((coin, i) => (
                         <div key={i} className="flex justify-between items-center py-2 border-b border-white/5 last:border-0 hover:bg-white/5 px-2 rounded cursor-pointer transition-colors">
                             <div className="flex items-center gap-3">
                                 <span className="text-gray-500 font-mono text-xs w-4">{i+1}</span>
                                 <span className="font-bold text-sm">{coin.name}</span>
                             </div>
                             <div className="font-mono text-xs text-gray-300">${(coin.total_volume || 0).toLocaleString()}</div>
                         </div>
                     ))}
                 </div>
             </div>

             {/* System Status */}
             <div className="bg-black/80 backdrop-blur-xl border border-white/10 p-6 rounded-lg shadow-2xl">
                 <h3 className="text-xs uppercase font-bold text-gray-500 mb-4">System Status</h3>
                 <div className="space-y-4">
                     <div className="flex justify-between items-center">
                         <span className="text-xs font-mono text-gray-400">API Status</span>
                         <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-2 py-1 rounded uppercase font-bold">Optimal</span>
                     </div>
                     <div className="flex justify-between items-center">
                         <span className="text-xs font-mono text-gray-400">GPU Engine</span>
                         <span className="text-[10px] bg-blue-500/20 text-blue-400 px-2 py-1 rounded uppercase font-bold">Active</span>
                     </div>
                     <div className="flex justify-between items-center">
                         <span className="text-xs font-mono text-gray-400">Data Points</span>
                         <span className="text-xs font-mono text-white">256 Nodes</span>
                     </div>
                 </div>
             </div>
        </div>
    );
};

interface ViewControlsProps {
    onSortChange: (mode: any) => void;
    onHeightChange: (mode: any) => void;
}

export const ViewControls: React.FC<ViewControlsProps> = ({ onSortChange, onHeightChange }) => {
    return (
        <div className="fixed top-14 left-20 z-40 flex gap-2">
            <div className="bg-black/90 border border-white/10 backdrop-blur rounded p-1 flex gap-1 shadow-xl">
                <span className="text-[10px] uppercase font-bold text-gray-500 px-2 py-1 flex items-center">Sort By:</span>
                {['RANK', 'GAINER', 'LOSER', 'VOLATILITY'].map(m => (
                    <button key={m} onClick={() => onSortChange(m)} className="px-2 py-1 text-[10px] text-gray-300 hover:bg-white/10 rounded uppercase font-mono transition-colors">{m}</button>
                ))}
            </div>
            <div className="bg-black/90 border border-white/10 backdrop-blur rounded p-1 flex gap-1 shadow-xl">
                <span className="text-[10px] uppercase font-bold text-gray-500 px-2 py-1 flex items-center">Height:</span>
                {['MARKET_CAP', 'VOLUME', 'CHANGE'].map(m => (
                    <button key={m} onClick={() => onHeightChange(m)} className="px-2 py-1 text-[10px] text-gray-300 hover:bg-white/10 rounded uppercase font-mono transition-colors">{m.replace('_', ' ')}</button>
                ))}
            </div>
        </div>
    );
};

export const LabelOverlay: React.FC<{ labels: LabelData[] }> = ({ labels }) => {
    return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {labels.map(l => (
                <div 
                    key={l.id} 
                    className="absolute text-[10px] font-bold text-white bg-black/50 px-1 rounded backdrop-blur-sm border border-white/10 transform -translate-x-1/2 -translate-y-full shadow-lg"
                    style={{ left: l.x, top: l.y - 10 }}
                >
                    {l.text}
                </div>
            ))}
        </div>
    );
};

interface DataInspectorProps {
    data: { x: number; y: number; value: number; change: number; volume: number; label?: string; active: boolean };
}

export const DataInspector: React.FC<DataInspectorProps> = ({ data }) => {
    if (!data.active) return null;

    const isBullish = data.change >= 0;
    const statusColor = isBullish ? "text-emerald-400" : "text-rose-400";
    
    // Parse label if available
    const [name, price] = data.label ? data.label.split('($') : ["Unknown", "0"];

    return (
        <div className="fixed bottom-10 left-20 z-40">
            <div className="bg-black/90 border border-white/20 backdrop-blur-xl p-5 w-72 shadow-2xl rounded-sm">
                <div className="flex justify-between items-center mb-3 pb-2 border-b border-white/10">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Asset Details</span>
                    <span className="text-[10px] font-mono text-white/50">#{data.x + data.y*16}</span>
                </div>
                
                <div className="mb-4">
                     <h3 className="text-xl font-bold text-white leading-none tracking-tight mb-1">{name}</h3>
                     <div className={`text-sm font-mono flex items-center gap-2 ${statusColor}`}>
                        <span>${price ? price.replace(')', '') : '0.00'}</span>
                        <span className="text-[10px] px-1.5 py-0.5 bg-white/10 rounded">
                            {data.change > 0 ? '+' : ''}{(data.change * 10).toFixed(2)}%
                        </span>
                     </div>
                </div>
                
                <div className="grid grid-cols-2 gap-2 text-xs font-mono text-gray-300">
                    <div className="flex justify-between">
                        <span className="text-gray-500">Vol Ratio</span>
                        <span>{data.volume.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                        <span className="text-gray-500">Significance</span>
                        <span>{(data.value * 100).toFixed(0)}</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

interface StatusBarProps {
    fps: number;
    resolution: string;
}

export const StatusBar: React.FC<StatusBarProps> = ({ fps, resolution }) => (
    <div className="fixed bottom-0 left-0 right-0 h-6 bg-black/90 border-t border-white/10 backdrop-blur-md flex items-center justify-between px-4 text-[10px] font-mono uppercase text-gray-500 z-50 select-none pl-20">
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
            <div className="font-bold tracking-tighter mr-8 text-sm pl-16">DATAVIZ<span className="text-blue-500">.GPU</span></div>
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
