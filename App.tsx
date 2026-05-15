@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600&family=Inter:wght@400;500;600&display=swap');
@import "tailwindcss";

@theme {
  --font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
  --font-serif: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
  
  --color-brand-sage: #007aff;
  --color-brand-cream: #f2f2f7;
  --color-brand-rose: #ff3b30;
}

:root { 
    --ios-bg: #ffffff; 
    --ios-secondary: #f2f2f7; 
    --ios-text: #1c1c1e; 
    --ios-blue: #007aff; 
    --ios-gray: #8e8e93; 
    --ios-border: #d1d1d6; 
    --radius-lg: 12px; 
    --radius-md: 8px; 
    --font-main: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif; 
} 

* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; } 

body { 
    font-family: var(--font-main); 
    background-color: var(--ios-bg); 
    color: var(--ios-text); 
    margin: 0; 
    display: flex; 
    flex-direction: column; 
    height: 100vh; 
    -webkit-font-smoothing: antialiased; 
} 

/* --- POLISHED UTILITIES --- */ 
.glass-header { 
    padding: 10px 16px; 
    border-bottom: 0.5px solid var(--ios-border); 
    display: flex; 
    justify-content: space-between; 
    align-items: center; 
    background: rgba(255, 255, 255, 0.8); 
    backdrop-filter: blur(20px); 
    position: sticky; 
    top: 0; 
    z-index: 100; 
} 

.btn-ios { 
    background: var(--ios-secondary); 
    border: none; 
    padding: 6px 12px; 
    border-radius: var(--radius-md); 
    font-size: 13px; 
    font-weight: 500; 
    color: var(--ios-blue); 
    cursor: pointer; 
    transition: opacity 0.2s; 
} 

.btn-ios:active { opacity: 0.5; } 

.card { 
    background: white; 
    border: 0.5px solid var(--ios-border); 
    border-radius: var(--radius-lg); 
    padding: 12px; 
    margin: 6px 0; 
} 

/* --- LAYOUT GRID --- */ 
.horizontal-grid { 
    display: flex; 
    flex: 1; 
    width: 100%; 
    overflow-x: hidden; 
} 

.grid-col { 
    flex: 1; 
    min-width: 0; 
    border-right: 0.5px solid var(--ios-border); 
    padding: 8px; 
}

