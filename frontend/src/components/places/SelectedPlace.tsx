import { Button } from '../ui/Button';

type SelectedPlaceProps = {
  title: string;
  detail: string;
  actionText?: string;
  changeLabel: string;
  onChange: () => void;
};

export const SelectedPlace = ({
  title,
  detail,
  actionText = 'Change',
  changeLabel,
  onChange,
}: SelectedPlaceProps) => (
  <div className="flex items-center justify-between gap-4">
    <div className="min-w-0">
      <p className="font-semibold">{title}</p>
      <p className="text-sm text-muted">{detail}</p>
    </div>
    <Button variant="link" aria-label={changeLabel} onClick={onChange}>
      {actionText}
    </Button>
  </div>
);
