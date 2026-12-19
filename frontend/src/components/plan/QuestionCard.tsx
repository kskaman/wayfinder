import type { PlanResponse } from '@wayfinder/shared';
import { SourceLabel } from '../places/SourceLabel';

type QuestionCardProps = {
  response: Extract<PlanResponse, { outcome: 'question' }>;
  disabled: boolean;
  onChoose: (placeId: string) => void;
};

export const QuestionCard = ({ response, disabled, onChoose }: QuestionCardProps) => (
  <section aria-label="Question" className="space-y-3">
    <p role="status" className="text-xl font-semibold tracking-tight text-balance">
      {response.question}
    </p>
    {response.options.length > 0 && (
      <>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {response.options.map(({ placeId, name, address }) => (
            <li key={placeId}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChoose(placeId)}
                className="w-full px-4 py-3 text-left -outline-offset-2! transition-colors hover:bg-soft disabled:opacity-60"
              >
                <span className="block font-semibold">{name}</span>
                <span className="block text-sm text-muted">{address}</span>
              </button>
            </li>
          ))}
        </ul>
        <SourceLabel source={response.source} />
      </>
    )}
  </section>
);
