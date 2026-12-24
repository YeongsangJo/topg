// The TOP G mark: a cassowary striking forward, in the text colour with a gold eye, with nothing behind it (owner, 2026-12-23).
// The gaps of the full drawing close up when it is small, so up to 40 px wide a simpler drawing with a bigger eye is used.
// The same drawings are in app/logo/topg-mark*.svg.
const FULL = 'M150,-70L893,90L1000,405Q1090,465 1215,520L905,556Q730,572 570,650Q655,530 790,524L1135,503L770,484Q665,484 600,580L532,476Q565,395 668,338Q850,415 985,452L1140,490Q1040,466 930,412Q790,345 640,272Q470,300 312,418Q400,325 528,258Q372,90 150,-70ZM-20,712L330,468Q470,352 612,332Q505,400 478,482L548,592Q300,632 -20,712Z';
const FULL_EYE = 'M738,402L908,461L796,463Z';
const SMALL = 'M150,-70L893,90L1000,405Q1090,465 1215,520L905,560Q560,590 -20,712L330,486Q470,392 650,362L1085,484Q990,432 930,404L640,262Q470,290 300,418Q400,318 528,250Q372,90 150,-70Z';
const SMALL_EYE = 'M690,410L940,484L775,492Z';

export function BrandMark({ width }: { width: number }) {
  const small = width <= 40;
  return (
    <svg viewBox="-20 -70 1235 782" width={width} height={Math.round(width * 782 / 1235)} aria-hidden="true" data-brand-mark style={{ flex: 'none', display: 'block' }}>
      <path d={small ? SMALL : FULL} style={{ fill: 'var(--color-text-primary)' }} />
      <path d={small ? SMALL_EYE : FULL_EYE} style={{ fill: 'light-dark(#F2B632, #D08A00)' }} />
    </svg>
  );
}
