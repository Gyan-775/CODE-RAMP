// client/src/components/LoadingSpinner.tsx
export function LoadingSpinner({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-20" data-testid="loading-spinner">
      <div className="relative h-9 w-9">
        <div className="absolute inset-0 rounded-full border-2 border-[#d7d9e8]" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-indigo-600" />
      </div>
      <p className="text-sm text-gray-500">{label}</p>
    </div>
  );
}
