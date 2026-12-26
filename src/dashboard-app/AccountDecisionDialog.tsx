import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog';
import { t } from '../i18n/index.js';
import { Button } from '../ui/components/Button';
import type { AccountChoice, AccountQuestion } from './host';

export function AccountDecisionDialog({ question, choose }: { question: AccountQuestion; choose: (choice: AccountChoice) => void }) {
  const unknown = question.reason === 'unknown';
  return (
    <Dialog open onOpenChange={open => !open && choose('cancel')}>
      <DialogBackdrop className="fixed inset-0 bg-black/50" />
      <DialogContent className="fixed inset-0 m-auto grid h-fit max-h-[90dvh] w-[min(26rem,calc(100vw-2rem))] gap-4 overflow-y-auto rounded-2xl border border-line bg-card p-5 text-fg">
        <DialogTitle className="text-lg font-semibold">{t(unknown ? 'account.unknown' : 'account.different')}</DialogTitle>
        <DialogDescription className="text-sm">{t(unknown ? 'account.check' : 'account.warning')}</DialogDescription>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
          <dt>{t('account.saved')}</dt><dd className="break-words font-medium">{question.saved || t('account.unnamed')}</dd>
          <dt>{t('account.scanned')}</dt><dd className="break-words font-medium">{question.scanned || t('account.unnamed')}</dd>
        </dl>
        <div className="grid gap-2">
          <Button variant="secondary" onClick={() => choose('cancel')}>{t('account.cancel')}</Button>
          {unknown && <Button onClick={() => choose('merge')}>{t('account.merge')}</Button>}
          <Button variant="outline" className="text-bad" onClick={() => choose('replace')}>{t('account.replace')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
