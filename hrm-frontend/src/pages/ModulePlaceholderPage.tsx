interface ModulePlaceholderPageProps {
  title: string;
  owner: string;
}

export function ModulePlaceholderPage({
  title,
  owner,
}: ModulePlaceholderPageProps) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
        <span className="rounded bg-zinc-900 px-2.5 py-1 text-xs font-medium text-yellow-400">
          {owner}
        </span>
      </div>
      <p className="mt-2 text-sm text-zinc-600">
        This module screen will be implemented in the upcoming phase.
      </p>
    </div>
  );
}
