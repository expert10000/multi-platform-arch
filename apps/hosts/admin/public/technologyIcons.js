// Local, decorative vector identifiers. No CDN or network requests.
// Brand-inspired silhouettes; labels remain the authoritative accessible names.
const art={
 native:'<path fill="#0078d4" d="M2 4l9-1v9H2zm10-1 10-1v10H12zM2 13h9v9l-9-1zm10 0h10v10l-10-1z"/>',
 docker:'<path fill="#2496ed" d="M2 10h3V7h3v3h1V7h3v3h1V4h3v6h3c1-3 3-3 4-2l-1 3c-1 2-3 2-4 2-1 6-5 9-11 9C3 22 1 17 1 13v-3z"/><path fill="#fff" d="M5 11h2v2H5zm4 0h2v2H9zm4 0h2v2h-2z"/>',
 portable:'<g fill="none" stroke="#326d99" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7l9-4 9 4v13H3zM3 7l9 5 9-5M12 12v8M8 5l9 5"/><path d="M8 16h2"/></g>',
 web:'<g fill="none" stroke="#0078d4" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20M4 6h16M4 18h16"/></g>',
 electron:'<g fill="none" stroke="#258ca9" stroke-width="1.5"><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></g><circle cx="12" cy="12" r="2" fill="#258ca9"/>',
 maui:'<rect x="2" y="2" width="20" height="20" rx="4" fill="#7655c5"/><path fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M5 17V7l4 5 3-5 3 5 4-5v10"/>',
 uno:'<path fill="#159cc7" d="M2 3h7v7H2zM15 3h7v7h-7zM2 16h7v6H2z"/><path fill="#7655c5" d="M15 16h7v6h-7z"/><path fill="#159cc7" d="M8 9h8v8H8z"/>',
 'uno-wasm':'<rect x="2" y="2" width="20" height="20" rx="4" fill="#6546c2"/><path stroke="white" fill="none" stroke-width="2" d="M5 7l2 10 3-6 3 6 2-10M17 17l2-10 2 10"/>',
 node:'<path fill="#339933" d="M12 1l10 6v10l-10 6-10-6V7z"/><path fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" d="M9 7v9c0 3-4 3-5 0m8 0c1 2 6 2 6-1 0-3-6-2-6-5 0-3 5-3 6-1"/>',
 spring:'<path fill="#6db33f" d="M22 2c-2 2-4 3-7 3C8 3 3 7 3 13c0 3 2 6 5 7 8 4 15-3 14-18z"/><path fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" d="M5 20C9 15 15 15 19 8M9 15l-1-4"/>',
 aspnet:'<rect x="1" y="3" width="22" height="18" rx="4" fill="#512bd4"/><text x="12" y="15" font-size="7.5" font-weight="700" font-family="Arial,sans-serif" text-anchor="middle" fill="#fff">.NET</text>',
 python:'<path fill="#3776ab" d="M12 1C6 1 5 3 5 7h8v2H3c-3 0-3 3-3 5s2 5 5 5h3v-4c0-3 2-5 5-5h6V6c0-4-3-5-7-5z"/><path fill="#ffd343" d="M12 23c6 0 7-2 7-6h-8v-2h10c3 0 3-3 3-5s-2-5-5-5h-3v4c0 3-2 5-5 5H5v4c0 4 3 5 7 5z"/><circle cx="9" cy="4" r="1" fill="#fff"/><circle cx="15" cy="20" r="1" fill="#fff"/>',
 shared:'<g stroke="#b18425" fill="none" stroke-width="1.8"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0M3 16c0 4 18 4 18 0"/></g>',
 independent:'<g stroke="#526477" fill="none" stroke-width="1.8"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0M3 16c0 4 18 4 18 0"/></g>',
 contract:'<g fill="none" stroke="#6551a4" stroke-width="1.8" stroke-linejoin="round"><path d="M5 2h10l4 4v16H5zM15 2v5h4M8 11h8M8 15h8M8 18h6"/></g>'
};
export function technologyIcon(key,className="dashboard-tech-icon"){
 const node=document.createElement("span");node.className=className;
 node.setAttribute("aria-hidden","true");
 if(art[key])node.innerHTML='<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" focusable="false">'+art[key]+'</svg>';
 return node;
}
