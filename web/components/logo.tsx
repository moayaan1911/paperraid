import Image from "next/image";

/**
 * @notice PaperRaid R mark: the transparent icon from the brand set, used in the header and footer.
 * @author moayaan.eth
 */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <Image
      src="/icon-mark.png"
      alt=""
      width={256}
      height={256}
      className={className}
      aria-hidden="true"
      priority
    />
  );
}
