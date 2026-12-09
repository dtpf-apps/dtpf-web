import { useTranslation } from 'react-i18next';
import type { ExperienceEntry } from 'config/profile';

const TEXT = 'text-[13px] leading-relaxed text-text-secondary print:leading-snug';

function Bullets({ keys, vars }: { keys: string[]; vars: Record<string, string> }) {
  const { t } = useTranslation();
  return (
    <ul className={`mt-1.5 list-disc space-y-1 pl-4 marker:text-text-muted ${TEXT}`}>
      {keys.map((key) => (
        <li key={key} className="break-inside-avoid">
          {t(key, vars)}
        </li>
      ))}
    </ul>
  );
}

/**
 * What sits under an experience entry's heading on About and on the CV: its context paragraph,
 * its bullets and, for an employer with several roles, one titled block per stage. Plain
 * elements on purpose: the CV page is printed to PDF and must not carry an animation.
 */
export default function ExperienceDetails({
  entry,
  vars,
}: {
  entry: ExperienceEntry;
  vars: Record<string, string>;
}) {
  const { t } = useTranslation();

  return (
    <>
      {entry.contextKey && <p className={`mt-1 ${TEXT}`}>{t(entry.contextKey)}</p>}
      {entry.bulletKeys && <Bullets keys={entry.bulletKeys} vars={vars} />}
      {entry.stages?.map((stage) => (
        // A stage may continue on the next printed page, but its heading never stays behind alone.
        <div key={stage.roleKey} className="mt-3">
          <h4 className="break-after-avoid text-[13px] font-semibold">
            {t(stage.roleKey)}
            <span className="font-mono text-[11px] font-normal text-text-muted">
              {' · '}
              {t(stage.periodKey)}
            </span>
          </h4>
          <Bullets keys={stage.bulletKeys} vars={vars} />
        </div>
      ))}
    </>
  );
}
