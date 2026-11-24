/* eslint-disable @next/next/no-img-element -- tiny static SVGs; next/image adds nothing here */
/** Chain and token logos from GMWalletApp/crypto-icons (branded set), copied to public/icons. See docs/friction.md. */
export function HashKeyLogo({ className }: { className?: string }) {
  return <img src="/icons/hashkey.svg" alt="" width={24} height={24} className={className} />;
}

export function UsdcLogo({ className }: { className?: string }) {
  return <img src="/icons/usdc.svg" alt="" width={24} height={24} className={className} />;
}
