globalThis.Path2D = class { moveTo(){} lineTo(){} quadraticCurveTo(){} closePath(){} };
globalThis.document = { createElement: () => ({ width:0,height:0,getContext: () => ({ createImageData: (w,h)=>({data:new Uint8ClampedArray(w*h*4)}), putImageData(){} }) }) };
