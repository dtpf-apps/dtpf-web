import { isStaging } from 'utils/isStaging';

export default function StagingBadge() {
  if (!isStaging) return null;

  return (
    <div className="print:hidden pointer-events-none fixed bottom-3 left-3 z-[9999] select-none rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-black shadow-lg">
      Staging
    </div>
  );
}
