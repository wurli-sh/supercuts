import Image from "next/image";

export function UsdcAmount({ amount }: { amount: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span>{amount}</span>
      <Image src="/icons/usdc.svg" alt="USDC" title="USDC" width={16} height={16} className="size-4 shrink-0" />
    </span>
  );
}
