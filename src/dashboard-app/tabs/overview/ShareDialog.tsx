import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  copyShareImage,
  downloadShareImage,
  drawShareImage,
  shareDescription,
  accountDescription,
  SHARE_RATIOS,
  SHARE_TEMPLATES,
  type ShareData,
  type ShareRatio,
  type ShareTemplate,
} from '../../../dashboard/share-image.js';
import { t } from '../../../i18n/index.js';
import { Button } from '../../../ui/components/Button';
import { SHARE_ACCOUNT_MODES, type ShareAccountMode, type ShareStyle } from '../../share-style';

const RATIOS = Object.keys(SHARE_RATIOS) as ShareRatio[];

function Choice<T extends string>({ label, options, value, onChange, name }: { label: string; options: T[]; value: T; onChange: (next: T) => void; name: (option: T) => string }) {
  const id = useId();
  return (
    <div>
      <p id={id} className="mb-1.5 text-sm font-medium">{label}</p>
      <SegmentedControl aria-labelledby={id} value={value} onValueChange={next => next && onChange(next)} className="flex flex-wrap gap-1.5">
        {options.map(option => (
          <SegmentedControlItem
            key={option}
            value={option}
            className="cursor-pointer rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-fg hover:border-muted data-checked:border-fg data-checked:bg-fg data-checked:text-card"
          >
            {name(option)}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

/** Keeps a canvas showing the share image for these choices; `scale` below 1 for a thumbnail. */
export function useShareCanvas(canvas: RefObject<HTMLCanvasElement | null>, data: ShareData, template: ShareTemplate, ratio: ShareRatio, scale = 1): void {
  useLayoutEffect(() => {
    let live = true;
    const draw = () => live && canvas.current && drawShareImage(canvas.current, data, template, ratio, scale);
    draw();
    // Draw again once the bundled typeface is ready for canvas use.
    void document.fonts?.load('700 40px "Be Vietnam Pro"').then(draw, () => {});
    return () => {
      live = false;
    };
  }, [canvas, data, template, ratio, scale]);
}

function Thumbnail({ data, template, ratio }: { data: ShareData; template: ShareTemplate; ratio: ShareRatio }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useShareCanvas(canvas, data, template, ratio, 0.12);
  return <canvas ref={canvas} aria-hidden="true" className="h-14 w-auto max-w-full rounded-sm md:h-10 shadow-sm" />;
}

/** The artworks as live thumbnails of this very image: a grid, or one scrolling row on narrow screens (side panel). */
function TemplatePicker({ data, ratio, value, onChange }: { data: ShareData; ratio: ShareRatio; value: ShareTemplate; onChange: (next: ShareTemplate) => void }) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  // Open with the remembered artwork in view when the thumbnails scroll sideways (a no-op for the grid).
  useEffect(() => {
    const el = row.current;
    const picked = el?.querySelector<HTMLElement>('[data-checked]');
    if (el && picked) el.scrollLeft = picked.offsetLeft - (el.clientWidth - picked.offsetWidth) / 2;
  }, []);
  return (
    <div>
      <p id={id} className="mb-1.5 text-sm font-medium">{t('share.template')}</p>
      <div ref={row} className="relative overflow-x-auto pb-1 md:overflow-visible md:pb-0">
      <SegmentedControl aria-labelledby={id} value={value} onValueChange={next => next && onChange(next)} className="flex w-max gap-1.5 md:grid md:w-auto md:grid-cols-4">
        {SHARE_TEMPLATES.map(option => (
          <SegmentedControlItem
            key={option}
            value={option}
            className="flex w-20 shrink-0 cursor-pointer flex-col items-center gap-1 rounded-lg md:w-auto border border-line bg-card p-1 pb-1.5 text-xs leading-tight text-fg hover:border-muted data-checked:border-fg data-checked:bg-bg data-checked:font-semibold"
          >
            <Thumbnail data={data} template={option} ratio={ratio} />
            {t(`share.template.${option}`)}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      </div>
    </div>
  );
}

/** A period the image can sum up: the latest year, or the dashboard's selected range. */
export interface ShareOption {
  key: 'year' | 'range';
  label: string;
  data: ShareData;
}

function useCorsImage(src: string | undefined): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setImage(null);
    if (!src) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setImage(img);
    img.src = src;
    return () => {
      img.onload = null;
    };
  }, [src]);
  return image?.src === src ? image : null;
}

interface ShareDialogProps {
  options: ShareOption[];
  accountName: string;
  avatarUrl?: string;
  style: ShareStyle;
  onStyle: (next: ShareStyle) => void;
  onClose: () => void;
}

export function ShareDialog({ options, accountName, avatarUrl, style, onStyle, onClose }: ShareDialogProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [period, setPeriod] = useState(options[0].key);
  const { template, ratio } = style;
  const setTemplate = (next: ShareTemplate) => onStyle({ ...style, template: next });
  const setRatio = (next: ShareRatio) => onStyle({ ...style, ratio: next });
  const [copied, setCopied] = useState<'pending' | 'done' | 'failed' | null>(null);
  const copyGeneration = useRef(0);
  const [account, setAccount] = useState<ShareAccountMode>('none');
  const avatar = useCorsImage(account === 'avatar' ? avatarUrl : undefined);
  const selected = options.find(o => o.key === period) ?? options[0];
  const data = useMemo(() => ({
    ...selected.data,
    account: accountName && account !== 'none' ? { name: accountName, avatar: account === 'avatar', image: avatar } : null,
  }), [selected.data, account, accountName, avatar]);

  useShareCanvas(canvas, data, template, ratio);
  useLayoutEffect(() => {
    copyGeneration.current++;
    setCopied(null);
    return () => { copyGeneration.current++; };
  }, [data, template, ratio, account]);

  const copy = () => {
    if (!canvas.current) return;
    const generation = ++copyGeneration.current;
    setCopied('pending');
    const finish = (result: 'done' | 'failed') => {
      if (copyGeneration.current === generation) setCopied(result);
    };
    void copyShareImage(canvas.current).then(() => finish('done'), () => finish('failed'));
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogBackdrop className="fixed inset-0 bg-black/50" />
      <DialogContent className="fixed inset-0 m-auto flex h-fit max-h-[calc(100dvh-1rem)] w-[min(56rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-line bg-card p-0 text-fg">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2">
          <DialogTitle className="text-lg font-semibold">{t('share.title')}</DialogTitle>
          <DialogClose render={<Button variant="outline" />}>{t('share.close')}</DialogClose>
        </header>
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto p-3 md:grid-cols-[minmax(0,1fr)_21rem] md:p-5">
          <div className="flex items-center justify-center rounded-xl bg-bg p-2 md:sticky md:top-0 md:max-h-[calc(100dvh-13rem)]">
            <canvas ref={canvas} role="img" aria-label={shareDescription(data)} className="max-h-[32dvh] w-auto max-w-full rounded-md shadow-md md:max-h-[55dvh]" />
          </div>
          <div className="flex min-w-0 flex-col gap-4 md:gap-3">
            {options.length > 1 && (
              <Choice label={t('share.period')} options={options.map(o => o.key)} value={selected.key} onChange={setPeriod} name={key => options.find(o => o.key === key)!.label} />
            )}
            {accountName && (
              <Choice label={t('share.account')} options={SHARE_ACCOUNT_MODES} value={account} onChange={setAccount} name={o => t(`share.account.${o}`)} />
            )}
            <div>
              <Choice label={t('share.ratio')} options={RATIOS} value={ratio} onChange={setRatio} name={o => t(`share.ratio.${o}`)} />
              <p className="mt-1.5 text-xs text-muted">
                {t(`share.ratio.${ratio}.use`)} <span className="num">{SHARE_RATIOS[ratio].join(' × ')} px</span>
              </p>
            </div>
            <TemplatePicker data={data} ratio={ratio} value={template} onChange={setTemplate} />
          </div>
        </div>
        <footer className="shrink-0 border-t border-line bg-card px-3 py-3">
          <p className="mb-2 text-center text-xs text-muted wrap-anywhere">
            {data.period ?? selected.label} · {accountDescription(data.account)}
          </p>
          <p role="status" className={`mb-2 text-center text-sm empty:hidden ${copied === 'failed' ? 'text-bad' : copied === 'pending' ? 'text-muted' : 'text-good'}`}>{copied && t(`share.copy.${copied}`)}</p>
          <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
            <Button variant="solid" className="min-h-11" onClick={() => canvas.current && downloadShareImage(canvas.current)}>{t('share.download')}</Button>
            <Button variant="outline" className="min-h-11" onClick={() => void copy()}>{t('share.copy')}</Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
