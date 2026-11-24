import styles from "./brand-mark.module.css";

/**
 * Placeholder wordmark until a logo is chosen from design/logo-concepts: a split dot and "supercuts" in the brand face,
 * lowercase per the logo brief. Drawn as SVG, like roof's mark, so it scales as one piece and the footer ghost is a
 * graphic rather than low-contrast text. Decorative: the link or heading around it carries the accessible name.
 */
export function BrandMark({ className, surface }: { className?: string; surface?: "light" }) {
  return (
    <svg className={[styles.mark, className].filter(Boolean).join(" ")} data-surface={surface} viewBox="0 0 184 40" aria-hidden="true" focusable="false">
      <path d="M12 12a9 9 0 0 0 0 18z" fill="currentColor" />
      <path d="M12 12a9 9 0 0 1 0 18z" className={styles.half} />
      <text x="28" y="30.5" textLength="152" lengthAdjust="spacingAndGlyphs" className={styles.word}>
        supercuts
      </text>
    </svg>
  );
}
