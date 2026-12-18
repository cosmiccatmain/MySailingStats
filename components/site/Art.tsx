// Brand mark: a sprit sail over a pram hull (an Optimist), drawn in the current text colour.

/** "sailingstats.com", with the .com set lighter. */
export function Wordmark() {
  return (
    <span className="wordmark">
      sailingstats<span className="tld">.com</span>
    </span>
  );
}

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden fill="currentColor">
      <path d="M14.6 3.5v18.2H5.2z" />
      <path d="M16.6 6.8l9 14.9h-9z" opacity="0.55" />
      <path d="M4 24.2h24l-2.7 3.4H6.7z" />
    </svg>
  );
}
