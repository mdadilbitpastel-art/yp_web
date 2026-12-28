/** Shown under a list whose next page failed, instead of trying in a loop. */
export default function LoadMoreError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="py-4 text-center text-sm text-[#666666] dark:text-[#888888]">
      {message}{" "}
      <button
        type="button"
        onClick={onRetry}
        className="cursor-pointer font-medium text-[#356FEE] underline dark:text-[#20BDFF]"
      >
        Try again
      </button>
    </div>
  );
}
