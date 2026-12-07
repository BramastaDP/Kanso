export default function Loading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-end justify-between border-b border-border-subtle pb-4">
        <div className="space-y-2">
          <div className="h-3 w-36 rounded bg-surface" />
          <div className="h-7 w-28 rounded-lg bg-surface" />
        </div>
        <div className="h-8 w-32 rounded-lg bg-surface" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="h-56 rounded-xl border border-border-subtle bg-surface" />
          <div className="h-44 rounded-xl border border-border-subtle bg-surface" />
        </div>
        <div className="space-y-4 lg:col-span-5">
          <div className="h-36 rounded-xl border border-border-subtle bg-surface" />
          <div className="h-48 rounded-xl border border-border-subtle bg-surface" />
        </div>
      </div>
    </div>
  );
}
