// The Reading Helper logo mark (docs/design/logo, option 1: Wren with an open book).
// Decorative: the product name sits right next to it, so it is hidden from screen readers.
export function Logo({ size = 38 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      data-testid="mascot-logo"
      aria-hidden="true"
      focusable="false"
    >
      {/* Sky background — not the saturated primary, so Wren never sits on its own blues */}
      <rect width="512" height="512" rx="96" fill="#A9DCFF" />
      <path
        d="M256 92c96 0 156 70 156 170 0 100-70 160-156 160S100 362 100 262c0-100 60-170 156-170z"
        fill="#0B1033"
      />
      <path
        d="M238 100c-6-28 4-48 24-54-2 14 2 24 8 30 8-14 22-18 34-14-12 8-16 22-18 38z"
        fill="#FFD86B"
      />
      <path
        d="M256 214c60 0 96 42 96 96 0 58-42 100-96 100s-96-42-96-100c0-54 36-96 96-96z"
        fill="#F4F6FA"
      />
      <circle cx="212" cy="196" r="30" fill="#fff" />
      <circle cx="300" cy="196" r="30" fill="#fff" />
      <circle cx="214" cy="206" r="15" fill="#0B1033" />
      <circle cx="298" cy="206" r="15" fill="#0B1033" />
      <circle cx="219" cy="200" r="5" fill="#fff" />
      <circle cx="303" cy="200" r="5" fill="#fff" />
      <path
        d="M236 236q20-8 40 0l-20 24z"
        fill="#FFB020"
        stroke="#FFB020"
        strokeWidth="8"
        strokeLinejoin="round"
      />
      <path d="M130 352q64-24 126 10 62-34 126-10v88q-64-24-126 10-62-34-126-10z" fill="#2032C4" />
      <path d="M142 360q52-18 108 8v68q-56-24-108-8z" fill="#fff" />
      <path d="M370 360q-52-18-108 8v68q56-24 108-8z" fill="#fff" />
    </svg>
  );
}
