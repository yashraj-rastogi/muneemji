export function ShopMark() {
  return <svg viewBox="0 0 100 100" aria-hidden="true" className="w-full h-full">
    <g stroke="#20231f" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
      <rect x="13" y="29" width="74" height="60" rx="18" fill="#ffc83d"/>
      <path d="M6 35 17 12Q18 9 23 9H77Q82 9 83 12L94 35V41Q83 55 72 41Q61 55 50 41Q39 55 28 41Q17 55 6 41Z" fill="#ff7145"/>
      <path d="M28 41 33 10H50V41Q39 55 28 41ZM72 41 67 10H77Q82 9 83 12L94 35V41Q83 55 72 41Z" fill="#fff8e7"/>
      <path d="M6 35H94M44 60Q50 56 56 60M45 74Q50 79 55 74" fill="none"/>
      {[33,67].map(x=><g key={x}><circle cx={x} cy="61" r="11" fill="#fff8e7"/><circle cx={x} cy="61" r="2.4"/></g>)}
    </g>
  </svg>;
}
