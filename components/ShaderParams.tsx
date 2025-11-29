
import React, { useState } from 'react';
import { ShaderParam, UniformLayout } from '../types';

// --- Logic ---
export const calculateUniformLayout = (params: ShaderParam[], startOffset: number = 0): UniformLayout => {
  let currentOffset = startOffset;
  const offsetMap: Record<string, number> = {};

  params.forEach(param => {
    let alignment = 4;
    let size = 4;

    if (param.type === 'color' || param.type === 'vec3') {
      alignment = 16;
      size = 16;
    }

    const padding = (alignment - (currentOffset % alignment)) % alignment;
    currentOffset += padding;
    offsetMap[param.id] = currentOffset;
    currentOffset += size;
  });

  const totalPadding = (16 - (currentOffset % 16)) % 16;
  const totalSize = currentOffset + totalPadding;

  return { size: totalSize, offsetMap };
};

export const writeParamsToBuffer = (
  data: Float32Array, 
  params: ShaderParam[], 
  layout: UniformLayout
) => {
  params.forEach(param => {
    const floatOffset = layout.offsetMap[param.id] / 4;
    if (param.type === 'float') {
      data[floatOffset] = param.value;
    } else if (param.type === 'color' || param.type === 'vec3') {
      data[floatOffset] = param.value[0];
      data[floatOffset + 1] = param.value[1];
      data[floatOffset + 2] = param.value[2];
      // Padding float at +3 is left alone
    }
  });
};

// --- UI Components ---

interface ParamsControlPanelProps {
  params: ShaderParam[];
  setParams: React.Dispatch<React.SetStateAction<ShaderParam[]>>;
}

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}

const SliderControl: React.FC<SliderControlProps> = ({ label, value, min, max, step, onChange }) => (
    <div className="mb-4">
        <div className="flex justify-between items-baseline mb-1">
            <label className="text-[10px] font-mono uppercase text-gray-400">{label}</label>
            <span className="text-[10px] font-mono text-white">{value.toFixed(2)}</span>
        </div>
        <input
            type="range" min={min} max={max} step={step} value={value}
            onChange={(e) => onChange(parseFloat(e.target.value))}
            className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer"
        />
    </div>
);

interface ColorControlProps {
  label: string;
  value: [number, number, number];
  onChange: (v: [number, number, number]) => void;
}

const ColorControl: React.FC<ColorControlProps> = ({ label, value, onChange }) => {
    const toHex = (c: number) => Math.round(c * 255).toString(16).padStart(2, '0');
    const hexColor = `#${toHex(value[0])}${toHex(value[1])}${toHex(value[2])}`;
    
    return (
        <div className="mb-4 flex justify-between items-center">
             <label className="text-[10px] font-mono uppercase text-gray-400">{label}</label>
             <div className="flex items-center gap-2">
                <div className="w-8 h-4 border border-white/20" style={{ backgroundColor: hexColor }}></div>
                <input 
                    type="color" 
                    value={hexColor}
                    onChange={(e) => {
                        const hex = e.target.value;
                        const r = parseInt(hex.substring(1,3), 16) / 255;
                        const g = parseInt(hex.substring(3,5), 16) / 255;
                        const b = parseInt(hex.substring(5,7), 16) / 255;
                        onChange([r, g, b]);
                    }}
                    className="opacity-0 w-0 h-0"
                    id={`color-${label}`}
                />
                <label htmlFor={`color-${label}`} className="text-[9px] text-gray-500 cursor-pointer hover:text-white uppercase">Pick</label>
             </div>
        </div>
    );
};

export const ParamsControlPanel: React.FC<ParamsControlPanelProps> = ({ params, setParams }) => {
  const [isOpen, setIsOpen] = useState(true);
  const [copied, setCopied] = useState(false);

  const updateParam = (id: string, value: any) => {
    setParams(prev => prev.map(p => p.id === id ? { ...p, value } : p));
  };

  const copyConfig = async () => {
      const config = JSON.stringify(params, null, 2);
      await navigator.clipboard.writeText(config);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`fixed right-6 top-20 w-64 z-40 transition-transform duration-300 ${isOpen ? 'translate-x-0' : 'translate-x-[calc(100%+24px)]'}`}>
        <div className="bg-black/80 border border-white/10 backdrop-blur-md shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between p-3 border-b border-white/10 bg-white/5 cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
                 <span className="text-[10px] font-bold uppercase tracking-widest text-white">Properties</span>
                 <div className={`w-2 h-2 bg-blue-500 rounded-full ${isOpen ? 'animate-pulse' : ''}`}></div>
            </div>

            {/* Controls */}
            {isOpen && (
                <div className="p-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
                    {params.map(p => {
                        if (p.type === 'float') {
                            return <SliderControl key={p.id} label={p.label} value={p.value} min={(p as any).min} max={(p as any).max} step={(p as any).step} onChange={(v) => updateParam(p.id, v)} />;
                        } else if (p.type === 'color' || p.type === 'vec3') {
                            return <ColorControl key={p.id} label={p.label} value={p.value} onChange={(v) => updateParam(p.id, v)} />;
                        }
                        return null;
                    })}
                    
                    <button 
                        onClick={copyConfig}
                        className="w-full mt-4 py-2 border border-white/10 text-[9px] uppercase tracking-widest text-gray-400 hover:text-white hover:bg-white/5 transition-colors flex items-center justify-center gap-2"
                    >
                        {copied ? <span>Copied!</span> : <span>Copy Config JSON</span>}
                    </button>
                    
                    <div className="mt-4 pt-4 border-t border-white/10 text-[9px] text-gray-600 text-center">
                        DATAVIZ ENGINE
                    </div>
                </div>
            )}
        </div>
        
        {/* Re-open Tab if closed */}
        {!isOpen && (
            <button 
                onClick={() => setIsOpen(true)}
                className="absolute top-0 right-full mr-2 bg-black border border-white/20 p-2 text-white hover:bg-white/10"
            >
                <div className="w-4 h-4 grid grid-cols-2 gap-[2px]">
                    <div className="bg-white/50"></div><div className="bg-white/50"></div>
                    <div className="bg-white/50"></div><div className="bg-white/50"></div>
                </div>
            </button>
        )}
    </div>
  );
};
