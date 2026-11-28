// Hand-made stand-ins used when no F13 key is configured.
// Keys are matched against the subject (longest match wins).
export const MOCKS = {
  'human body': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="skin"><path d="M200 20 C235 20 250 50 245 85 C242 100 235 108 228 112 L290 135 C310 142 318 160 320 180 L330 270 L305 272 L292 190 L282 250 L285 390 L235 390 L210 270 L190 270 L165 390 L115 390 L118 250 L108 190 L95 272 L70 270 L80 180 C82 160 90 142 110 135 L172 112 C165 108 158 100 155 85 C150 50 165 20 200 20Z" fill="#f4c7a1"/></g>
  <g id="brain"><ellipse cx="200" cy="55" rx="34" ry="24" fill="#f28fad"/></g>
  <g id="left lung"><path d="M150 150 C130 160 128 220 138 240 C150 250 172 240 178 225 L182 160 C176 148 160 146 150 150Z" fill="#ff9a8b"/></g>
  <g id="right lung"><path d="M250 150 C270 160 272 220 262 240 C250 250 228 240 222 225 L218 160 C224 148 240 146 250 150Z" fill="#ff9a8b"/></g>
  <g id="heart"><path d="M205 185 C205 170 225 168 228 182 C231 196 215 210 205 220 C195 210 182 198 186 184 C190 172 205 172 205 185Z" fill="#d7263d"/></g>
  <g id="liver"><path d="M150 245 C180 238 210 240 228 250 C220 270 185 278 155 270Z" fill="#8c3b2e"/></g>
  <g id="stomach"><path d="M232 250 C255 245 268 262 258 282 C248 300 225 296 222 280 C220 268 226 258 232 250Z" fill="#f6a04d"/></g>
  <g id="intestines"><path d="M160 290 Q200 280 240 290 Q250 310 230 320 Q200 330 170 320 Q150 312 160 290Z" fill="#e9b872"/></g>
</svg>`,
  heart: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="heart muscle"><path d="M200 120 C200 60 290 50 320 110 C350 170 300 260 200 350 C100 260 50 170 80 110 C110 50 200 60 200 120Z" fill="#b5172d"/></g>
  <g id="aorta"><path d="M195 120 C190 60 230 30 270 45 L262 70 C238 62 222 80 225 120Z" fill="#e63946"/></g>
  <g id="pulmonary artery"><path d="M170 125 C160 85 130 70 105 80 L112 102 C130 96 142 108 145 130Z" fill="#4361ee"/></g>
  <g id="vena cava"><rect x="250" y="70" width="26" height="90" rx="12" fill="#3a0ca3"/></g>
  <g id="right atrium"><ellipse cx="135" cy="160" rx="45" ry="35" fill="#4895ef"/></g>
  <g id="left atrium"><ellipse cx="265" cy="160" rx="45" ry="35" fill="#ff6b6b"/></g>
  <g id="right ventricle"><path d="M110 200 L195 200 L195 320 C160 290 120 250 110 200Z" fill="#4cc9f0"/></g>
  <g id="left ventricle"><path d="M205 200 L290 200 C280 250 240 290 205 320Z" fill="#ff8fa3"/></g>
</svg>`,
  cell: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="cell membrane"><ellipse cx="200" cy="200" rx="185" ry="165" fill="#ffd6a5" stroke="#e76f51" stroke-width="8"/></g>
  <g id="endoplasmic reticulum"><path d="M120 120 Q160 100 150 140 Q140 175 180 165 Q215 155 205 190" fill="none" stroke="#9d4edd" stroke-width="12" stroke-linecap="round"/></g>
  <g id="nucleus"><circle cx="210" cy="215" r="62" fill="#7b2cbf"/></g>
  <g id="nucleolus"><circle cx="225" cy="205" r="20" fill="#c77dff"/></g>
  <g id="mitochondrion"><ellipse cx="105" cy="250" rx="45" ry="22" fill="#f77f00" transform="rotate(-25 105 250)"/></g>
  <g id="golgi apparatus"><path d="M290 110 Q320 120 330 150 M282 125 Q308 135 316 160 M275 140 Q298 150 304 172" fill="none" stroke="#06d6a0" stroke-width="9" stroke-linecap="round"/></g>
  <g id="lysosome"><circle cx="315" cy="270" r="18" fill="#ef476f"/></g>
  <g id="vacuole"><ellipse cx="140" cy="320" rx="30" ry="18" fill="#90e0ef"/></g>
</svg>`,
  mitochondri: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="outer membrane"><ellipse cx="200" cy="200" rx="185" ry="110" fill="#f77f00"/></g>
  <g id="matrix"><ellipse cx="200" cy="200" rx="160" ry="88" fill="#ffba08"/></g>
  <g id="cristae"><path d="M80 150 L80 230 M120 125 L120 275 M160 115 L160 230 M200 115 L200 285 M240 170 L240 285 M280 125 L280 275 M320 150 L320 250" stroke="#d00000" stroke-width="14" stroke-linecap="round" fill="none"/></g>
  <g id="mitochondrial dna"><circle cx="180" cy="200" r="16" fill="none" stroke="#3a86ff" stroke-width="5"/></g>
  <g id="atp synthase"><circle cx="262" cy="150" r="10" fill="#8338ec"/><circle cx="262" cy="250" r="10" fill="#8338ec"/><circle cx="142" cy="250" r="10" fill="#8338ec"/></g>
  <g id="ribosome"><circle cx="222" cy="230" r="7" fill="#06d6a0"/><circle cx="100" cy="200" r="7" fill="#06d6a0"/></g>
</svg>`,
  rocket: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="exhaust flame"><path d="M170 320 Q200 395 230 320 Q215 345 200 330 Q185 345 170 320Z" fill="#ff9f1c"/></g>
  <g id="left fin"><path d="M150 250 L105 320 L160 300Z" fill="#e63946"/></g>
  <g id="right fin"><path d="M250 250 L295 320 L240 300Z" fill="#e63946"/></g>
  <g id="body"><path d="M150 140 Q200 40 250 140 L250 300 L150 300Z" fill="#f1faee" stroke="#1d3557" stroke-width="6"/></g>
  <g id="nose cone"><path d="M160 120 Q200 30 240 120Z" fill="#e63946"/></g>
  <g id="window"><circle cx="200" cy="185" r="28" fill="#a8dadc" stroke="#1d3557" stroke-width="6"/></g>
  <g id="nozzle"><rect x="170" y="300" width="60" height="22" rx="4" fill="#457b9d"/></g>
  <g id="stripe"><rect x="150" y="250" width="100" height="16" fill="#457b9d"/></g>
</svg>`,
  house: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="chimney"><rect x="255" y="70" width="34" height="70" fill="#9c6644"/></g>
  <g id="roof"><path d="M60 180 L200 70 L340 180Z" fill="#bc4749"/></g>
  <g id="walls"><rect x="85" y="180" width="230" height="170" fill="#f2e8cf"/></g>
  <g id="door"><rect x="175" y="255" width="50" height="95" rx="6" fill="#6a994e"/></g>
  <g id="left window"><rect x="105" y="210" width="50" height="45" fill="#a7c4e0" stroke="#386641" stroke-width="5"/></g>
  <g id="right window"><rect x="245" y="210" width="50" height="45" fill="#a7c4e0" stroke="#386641" stroke-width="5"/></g>
  <g id="door knob"><circle cx="215" cy="305" r="5" fill="#f2e8cf"/></g>
  <g id="path"><path d="M175 350 L225 350 L250 395 L150 395Z" fill="#dda15e"/></g>
</svg>`,
  flower: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <g id="stem"><rect x="193" y="200" width="14" height="190" fill="#2a9d8f"/></g>
  <g id="left leaf"><path d="M193 300 Q130 260 120 300 Q150 330 193 310Z" fill="#52b788"/></g>
  <g id="right leaf"><path d="M207 270 Q270 230 280 270 Q250 300 207 280Z" fill="#52b788"/></g>
  <g id="top petal"><ellipse cx="200" cy="100" rx="35" ry="50" fill="#ff70a6"/></g>
  <g id="bottom petal"><ellipse cx="200" cy="220" rx="35" ry="50" fill="#ff70a6"/></g>
  <g id="left petal"><ellipse cx="140" cy="160" rx="50" ry="35" fill="#ff9770"/></g>
  <g id="right petal"><ellipse cx="260" cy="160" rx="50" ry="35" fill="#ff9770"/></g>
  <g id="center"><circle cx="200" cy="160" r="32" fill="#ffd670"/></g>
</svg>`,
};

// Fallback chain for offline demos: unknown subjects dive body → heart → cell → mitochondrion.
export const MOCK_CHAIN = ['human body', 'heart', 'cell', 'mitochondri'];
