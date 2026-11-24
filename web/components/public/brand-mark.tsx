import styles from "./brand-mark.module.css";

/**
 * Placeholder wordmark until a logo is chosen from design/logo-concepts. Text set in the brand face, lowercase per the
 * logo brief. Decorative: the link or heading around it carries the accessible name.
 */
export function BrandMark({ className, surface }: { className?: string; surface?: "light" }) {
  return (
    <span className={[styles.mark, className].filter(Boolean).join(" ")} data-surface={surface} aria-hidden="true">
      <span className={styles.dot} />
      supercuts
    </span>
  );
}
