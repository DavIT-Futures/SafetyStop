/**
 * „Powstała na Malediwach”: the liveaboard (dhoni) at sunset, a diver on the 5 m stop with a phone,
 * a manta, a reef shark and stingrays on the sand. Plain SVG (no CSS, no filters) so the same string
 * renders in the app (SvgXml) and on the website (scripts/build_site.mjs reads it from this file).
 */
export const MALDIVES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B6FA8"/><stop offset=".55" stop-color="#F59E6B"/><stop offset="1" stop-color="#FFD39A"/></linearGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23B3C8"/><stop offset=".35" stop-color="#1280A3"/><stop offset=".75" stop-color="#0A4F74"/><stop offset="1" stop-color="#073A57"/></linearGradient>
<linearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9B48A"/><stop offset="1" stop-color="#8E7A57"/></linearGradient>
<linearGradient id="ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".22"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
<radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF4D6"/><stop offset=".45" stop-color="#FFD27A"/><stop offset="1" stop-color="#FFB050" stop-opacity="0"/></radialGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#9FF3E8" stop-opacity=".9"/><stop offset="1" stop-color="#9FF3E8" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="120" fill="url(#sky)"/>
<circle cx="610" cy="112" r="70" fill="url(#sun)"/>
<circle cx="610" cy="112" r="20" fill="#FFF1C9"/>
<path d="M660 120 C 680 104 720 100 760 108 C 775 112 790 116 800 120 Z" fill="#2E5B3C"/>
<path d="M712 108 C 714 92 716 80 722 68" stroke="#3A2A1C" stroke-width="3" fill="none"/>
<path d="M722 68 C 708 62 698 66 690 74 M722 68 C 736 60 748 64 754 72 M722 68 C 716 56 706 52 698 54 M722 68 C 730 54 742 52 750 56 M722 68 C 724 60 722 52 718 48" stroke="#1F4A2C" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M742 112 C 743 100 746 92 750 84" stroke="#3A2A1C" stroke-width="2.5" fill="none"/>
<path d="M750 84 C 740 80 732 84 728 90 M750 84 C 760 78 770 82 774 88 M750 84 C 746 74 738 72 732 74 M750 84 C 756 74 764 72 770 76" stroke="#1F4A2C" stroke-width="4" stroke-linecap="round" fill="none"/>
<g>
<path d="M200 112 L 372 112 L 360 124 L 214 124 Z" fill="#F4F0E6"/>
<path d="M214 124 L 360 124 L 356 127 L 218 127 Z" fill="#1E3A52"/>
<rect x="226" y="96" width="112" height="16" rx="2" fill="#FBF8F1"/>
<rect x="232" y="100" width="10" height="6" fill="#2A4F6B"/><rect x="248" y="100" width="10" height="6" fill="#2A4F6B"/><rect x="264" y="100" width="10" height="6" fill="#2A4F6B"/><rect x="280" y="100" width="10" height="6" fill="#2A4F6B"/><rect x="296" y="100" width="10" height="6" fill="#2A4F6B"/><rect x="312" y="100" width="10" height="6" fill="#2A4F6B"/>
<path d="M238 96 L 330 96 L 322 86 L 246 86 Z" fill="#E9E1D0"/>
<path d="M200 112 C 192 104 188 96 190 90" stroke="#F4F0E6" stroke-width="4" fill="none" stroke-linecap="round"/>
<line x1="286" y1="86" x2="286" y2="62" stroke="#E9E1D0" stroke-width="2"/>
<path d="M286 64 L 302 68 L 286 72 Z" fill="#D63E3E"/>
</g>
<rect y="118" width="800" height="332" fill="url(#sea)"/>
<path d="M0 120 Q 25 115 50 120 T 100 120 T 150 120 T 200 120 T 250 120 T 300 120 T 350 120 T 400 120 T 450 120 T 500 120 T 550 120 T 600 120 T 650 120 T 700 120 T 750 120 T 800 120 V 126 H 0 Z" fill="#FFFFFF" fill-opacity=".35"/>
<polygon points="430,120 480,120 560,450 380,450" fill="url(#ray)"/>
<polygon points="520,120 545,120 650,450 560,450" fill="url(#ray)"/>
<polygon points="300,120 330,120 300,450 200,450" fill="url(#ray)"/>
<polygon points="640,120 660,120 790,450 730,450" fill="url(#ray)"/>
<line x1="287" y1="127" x2="287" y2="190" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="4 4"/>
<rect x="281" y="160" width="12" height="4" rx="2" fill="#FFB020"/>
<g fill="#FFFFFF" fill-opacity=".55">
<circle cx="146" cy="146" r="3"/><circle cx="141" cy="136" r="2.2"/><circle cx="148" cy="130" r="1.6"/><circle cx="143" cy="124" r="1.2"/>
</g>
<g>
<ellipse cx="190" cy="174" rx="12" ry="5" fill="#ECEFF2" transform="rotate(-6 190 174)"/>
<path d="M158 168 C 175 162 205 164 228 170 C 232 174 230 180 224 181 C 200 182 175 182 160 178 Z" fill="#0F2433"/>
<rect x="176" y="158" width="36" height="9" rx="4.5" fill="#E8EDF1"/>
<path d="M226 171 L 262 166 M226 178 L 262 182" stroke="#0F2433" stroke-width="7" stroke-linecap="round"/>
<path d="M260 164 L 292 154 L 294 164 Z M260 184 L 294 192 L 290 182 Z" fill="#FFB020"/>
<circle cx="153" cy="168" r="8" fill="#0F2433"/>
<rect x="143" y="163" width="8" height="6" rx="2" fill="#9FD8F0"/>
<path d="M162 175 C 152 180 142 182 134 180" stroke="#0F2433" stroke-width="5" stroke-linecap="round" fill="none"/>
<circle cx="128" cy="180" r="14" fill="url(#glow)"/>
<rect x="124" y="172" width="9" height="15" rx="2" fill="#9FF3E8" stroke="#0F2433" stroke-width="1.5"/>
</g>
<g fill="#0B2A3D" fill-opacity=".45">
<path d="M520 160 l 10 -3 l 0 6 Z"/><path d="M536 152 l 10 -3 l 0 6 Z"/><path d="M548 164 l 10 -3 l 0 6 Z"/><path d="M562 156 l 10 -3 l 0 6 Z"/><path d="M528 172 l 10 -3 l 0 6 Z"/><path d="M576 168 l 10 -3 l 0 6 Z"/><path d="M590 158 l 10 -3 l 0 6 Z"/><path d="M552 178 l 10 -3 l 0 6 Z"/>
</g>
<g>
<path d="M430 206 C 444 206 460 210 476 218 C 516 226 556 228 600 224 C 584 240 552 252 516 258 C 494 262 470 268 450 280 C 444 286 438 290 430 292 C 422 290 416 286 410 280 C 390 268 366 262 344 258 C 308 252 276 240 260 224 C 304 228 344 226 384 218 C 400 210 416 206 430 206 Z" fill="#14202B"/>
<path d="M418 208 C 412 200 408 194 404 196 C 402 202 406 208 412 212 Z M442 208 C 448 200 452 194 456 196 C 458 202 454 208 448 212 Z" fill="#14202B"/>
<path d="M430 290 C 431 310 433 330 438 346" stroke="#14202B" stroke-width="2.5" fill="none" stroke-linecap="round"/>
<path d="M392 230 C 404 226 416 228 424 236 C 410 238 398 236 392 230 Z M468 230 C 456 226 444 228 436 236 C 450 238 462 236 468 230 Z" fill="#FFFFFF" fill-opacity=".85"/>
<path d="M330 236 C 350 240 370 238 388 234" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="2" fill="none"/>
<path d="M530 236 C 510 240 490 238 472 234" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="2" fill="none"/>
</g>
<g transform="translate(-10 -44)">
<path d="M545 326 C 560 318 590 312 625 312 L 634 288 L 648 312 C 670 313 690 317 704 322 L 738 298 L 724 326 L 734 350 L 702 332 C 680 336 655 339 625 339 L 612 356 L 600 338 C 580 336 560 332 545 326 Z" fill="#5E7584"/>
<path d="M548 328 C 570 334 600 338 625 339 C 655 339 680 336 702 332 C 670 332 600 334 548 328 Z" fill="#DCE6EC"/>
<path d="M630 298 L 634 288 L 640 299 Z M730 305 L 738 298 L 734 308 Z" fill="#FFFFFF"/>
<circle cx="558" cy="323" r="1.8" fill="#0B1620"/>
<path d="M572 322 l 0 6 M576 321 l 0 6 M580 320 l 0 6" stroke="#46596A" stroke-width="1"/>
</g>
<g>
<path d="M90 262 C 104 250 124 244 140 250 C 156 244 176 250 190 262 C 172 264 156 268 140 278 C 124 268 108 264 90 262 Z" fill="#1B2A36"/>
<path d="M140 278 C 140 300 136 318 128 334" stroke="#1B2A36" stroke-width="1.6" fill="none"/>
<g fill="#FFFFFF" fill-opacity=".8"><circle cx="118" cy="257" r="1.6"/><circle cx="128" cy="262" r="1.6"/><circle cx="152" cy="262" r="1.6"/><circle cx="162" cy="257" r="1.6"/><circle cx="140" cy="258" r="1.6"/><circle cx="108" cy="261" r="1.4"/><circle cx="172" cy="261" r="1.4"/></g>
</g>
<path d="M0 392 C 120 378 220 388 330 384 C 450 380 560 392 680 384 C 730 381 770 384 800 388 V 450 H 0 Z" fill="url(#sand)"/>
<g>
<path d="M240 410 C 258 396 290 394 312 404 C 300 416 278 420 256 418 Z" fill="#6E6450"/>
<path d="M312 404 C 330 404 346 400 360 394" stroke="#6E6450" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M410 428 C 424 418 448 416 464 424 C 456 434 440 436 424 434 Z" fill="#7A6E57"/>
<path d="M464 424 C 478 424 490 420 500 414" stroke="#7A6E57" stroke-width="1.8" fill="none" stroke-linecap="round"/>
<g fill="#3E8FD0"><circle cx="262" cy="406" r="1.4"/><circle cx="276" cy="403" r="1.4"/><circle cx="290" cy="406" r="1.4"/><circle cx="270" cy="412" r="1.4"/><circle cx="284" cy="412" r="1.4"/></g>
</g>
<g>
<path d="M40 392 C 30 360 46 340 52 320 M52 360 C 64 344 70 334 66 316 M46 376 C 32 366 24 352 26 338" stroke="#E86A5E" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M580 388 C 576 360 590 340 610 330 C 630 340 642 360 640 388 Z" fill="#E59A4A"/>
<path d="M590 372 C 596 360 604 352 610 346 M610 346 C 618 356 624 364 630 374" stroke="#C47A30" stroke-width="2" fill="none"/>
<path d="M700 388 C 700 360 690 340 676 326 M700 388 C 704 360 716 344 732 334 M700 388 C 698 370 704 352 712 340" stroke="#C84F8A" stroke-width="3" stroke-linecap="round" fill="none"/>
<ellipse cx="760" cy="384" rx="30" ry="16" fill="#D9C27A"/>
<ellipse cx="760" cy="382" rx="22" ry="10" fill="#E8D594"/>
<ellipse cx="130" cy="392" rx="26" ry="12" fill="#9E7BC4"/>
<ellipse cx="370" cy="388" rx="18" ry="8" fill="#5FB39A"/>
</g>
</svg>`;
