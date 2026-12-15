export function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <svg viewBox="0 0 600 510" fill="none">
        <defs>
          <linearGradient id="cloudFace" x2=".35" y2="1">
            <stop stopColor="#fff" />
            <stop offset=".31" stopColor="#c9cbff" />
            <stop offset=".64" stopColor="#988bff" />
            <stop offset="1" stopColor="#5a43de" />
          </linearGradient>
          <linearGradient id="edge">
            <stop stopColor="#786aff" />
            <stop offset=".5" stopColor="#4633a3" />
            <stop offset=".92" stopColor="#9a8aff" />
            <stop offset="1" stopColor="#dbd1ff" />
          </linearGradient>
          <radialGradient id="shine" cx=".35" cy=".12" r=".87">
            <stop stopColor="white" stopOpacity=".7" />
            <stop offset=".8" stopColor="#9282ff" stopOpacity="0" />
          </radialGradient>
          <path
            id="cloudShape"
            d="M215 337a69 69 0 0 1-8-137 94 94 0 0 1 183 15 61 61 0 0 1-4 122Z"
          />
          <path
            id="star"
            d="M0 -14Q1 -1 12 0Q1 1 0 14Q-1 1-12 0Q-1-1 0-14"
            fill="currentColor"
          />
        </defs>
        <g transform="rotate(-22 300 255)" stroke="currentColor">
          <ellipse cx="300" cy="255" rx="272" ry="133" opacity=".28" />
          <ellipse cx="300" cy="255" rx="333" ry="182" opacity=".14" />
          <ellipse cx="300" cy="255" rx="395" ry="226" opacity=".08" />
          <circle cx="28" cy="255" r="6" fill="#b2aaff" />
          <circle cx="517" cy="175" r="6" fill="#fdd6b6" />
        </g>
        <g transform="rotate(-9 300 255)">
          <use href="#cloudShape" y="17" fill="url(#edge)" />
          <use href="#cloudShape" y="9" fill="url(#edge)" />
          <use
            href="#cloudShape"
            fill="url(#cloudFace)"
            stroke="#eceaff"
            strokeWidth="2"
          />
          <use href="#cloudShape" fill="url(#shine)" />
          <path
            d="M228 201Q247 144 304 148"
            stroke="white"
            opacity=".8"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M204 313H390"
            stroke="white"
            strokeOpacity=".16"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
        <path
          d="M48 357a272 133 -22 0 0 504 -204"
          stroke="currentColor"
          strokeOpacity=".62"
          strokeWidth="1.6"
        />
        <use href="#star" x="135" y="180" />
        <use href="#star" x="479" y="316" />
        <use href="#star" x="431" y="86" />
        <circle cx="390" cy="362" r="3" fill="currentColor" />
      </svg>
    </div>
  );
}
