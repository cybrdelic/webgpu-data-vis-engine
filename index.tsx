
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DataVizEngine } from './components/WebComponentWrapper';

// 1. Register Web Component
if (!customElements.get('dataviz-engine')) {
    customElements.define('dataviz-engine', DataVizEngine);
}

// 2. Standard React Mount (for Development / Standalone)
const container = document.getElementById('root');

if (container) {
    // Check if a root already exists on this container (persisted across HMR)
    // We store the root instance on the DOM node itself using a custom property.
    let root = (container as any)._reactRoot;

    if (!root) {
        try {
            root = ReactDOM.createRoot(container);
            (container as any)._reactRoot = root;
        } catch (e) {
            // Error #310: A root already exists but we lost the reference.
            // Recovery: Replace the dirty node with a clean clone.
            console.warn("Recovering from React Root collision (#310)...");
            const newContainer = container.cloneNode(false) as HTMLElement;
            if (container.parentNode) {
                container.parentNode.replaceChild(newContainer, container);
                root = ReactDOM.createRoot(newContainer);
                (newContainer as any)._reactRoot = root;
            }
        }
    }

    if (root) {
        root.render(
          <React.StrictMode>
            <App />
          </React.StrictMode>
        );
    }
}
