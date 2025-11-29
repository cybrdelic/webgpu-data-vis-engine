
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '../App';

export class DataVizEngine extends HTMLElement {
  private root: ReactDOM.Root | null = null;
  private mountPoint: HTMLDivElement;

  static get observedAttributes() {
    return ['view', 'controls', 'theme'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.mountPoint = this.createMountPoint();
  }

  private createMountPoint(): HTMLDivElement {
    const el = document.createElement('div');
    el.style.width = '100%';
    el.style.height = '100%';
    return el;
  }

  connectedCallback() {
    if (!this.shadowRoot) return;

    // 1. Inject Styles
    // In a real build, we'd import the CSS string. Here we clone the Tailwind script/styles from the main document
    // to ensure the component looks right inside the Shadow DOM isolation.
    const styleSheets = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'));
    styleSheets.forEach(style => {
        this.shadowRoot?.appendChild(style.cloneNode(true));
    });
    
    // Also grab the Tailwind config script if present
    const scripts = Array.from(document.querySelectorAll('script'));
    scripts.forEach(script => {
        if (script.innerText.includes('tailwind.config')) {
            const newScript = document.createElement('script');
            newScript.innerText = script.innerText;
            this.shadowRoot?.appendChild(newScript);
            
            // Re-inject the tailwind CDN specifically for shadow dom if needed, 
            // but usually cloning the style tags is enough if Tailwind has processed the page.
            // For robustness in a standalone HTML import, we add the CDN link directly:
            const cdn = document.createElement('script');
            cdn.src = "https://cdn.tailwindcss.com";
            this.shadowRoot?.appendChild(cdn);
        }
    });

    // Ensure mount point is in shadow DOM
    if (!this.mountPoint.isConnected) {
        this.shadowRoot.appendChild(this.mountPoint);
    }
    
    this.render();
  }

  attributeChangedCallback(name: string, oldValue: string, newValue: string) {
    if (oldValue !== newValue) {
      this.render();
    }
  }

  disconnectedCallback() {
    // 1. Unmount React
    if (this.root) {
      try {
          this.root.unmount();
      } catch (e) {
          console.warn("Error unmounting React root:", e);
      }
      this.root = null; 
    }

    // 2. Destroy and Recreate Mount Point
    // This is critical to avoid Error #310. If we just remove the div but reuse the object,
    // it might still retain internal React Fiber markers. We must create a fresh HTMLElement.
    if (this.mountPoint) {
        this.mountPoint.remove();
        this.mountPoint = this.createMountPoint();
    }
  }

  getProps() {
    return {
      initialView: this.getAttribute('view') || 'map',
      showControls: this.getAttribute('controls') !== 'false', // Default true
      isWebComponent: true,
    };
  }

  render() {
    // Safety check: ensure mountPoint is still in DOM (shadow root)
    if (!this.shadowRoot || !this.mountPoint.isConnected) return;

    if (!this.root) {
      try {
        this.root = ReactDOM.createRoot(this.mountPoint);
      } catch (e) {
        // If createRoot fails here, it likely means our disconnectedCallback didn't run cleanly 
        // (e.g. moved in DOM without full disconnect). 
        // We force a clean slate on the specific element.
        console.warn("Recovering WebComponent Root...", e);
        const newMount = this.createMountPoint();
        this.mountPoint.replaceWith(newMount);
        this.mountPoint = newMount;
        this.root = ReactDOM.createRoot(this.mountPoint);
      }
    }
    const props = this.getProps();
    this.root.render(
      <React.StrictMode>
        <div className="w-full h-full relative bg-[#050505] text-white font-sans antialiased">
            <App {...props} />
        </div>
      </React.StrictMode>
    );
  }
}
