import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@ui-sdk/react/alert-dialog';
import { t } from '../i18n/index.js';
import { Button } from '../ui/components/Button';
import type { AccountChoice, AccountQuestion } from './host';

export function AccountDecisionDialog({ question, choose }: { question: AccountQuestion; choose: (choice: AccountChoice) => void }) {
  const unknown = question.reason === 'unknown';
  return (
    <AlertDialog open onOpenChange={(open, { returnValue }) => {
      if (!open) choose(returnValue === 'replace' || returnValue === 'merge' ? returnValue : 'cancel');
    }}>
      <AlertDialogBackdrop className="fixed inset-0 bg-black/50" />
      <AlertDialogContent className="fixed inset-0 m-auto grid h-fit max-h-[90dvh] w-[min(26rem,calc(100vw-2rem))] gap-4 overflow-y-auto rounded-2xl border border-line bg-card p-5 text-fg">
        <AlertDialogTitle className="text-lg font-semibold">{t(unknown ? 'account.unknown' : 'account.different')}</AlertDialogTitle>
        <AlertDialogDescription className="text-sm">{t(unknown ? 'account.check' : 'account.warning')}</AlertDialogDescription>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
          <dt>{t('account.saved')}</dt><dd className="break-words font-medium">{question.saved || t('account.unnamed')}</dd>
          <dt>{t('account.scanned')}</dt><dd className="break-words font-medium">{question.scanned || t('account.unnamed')}</dd>
        </dl>
        <div className="grid gap-2">
          <AlertDialogClose render={<Button variant="secondary" />}>{t('account.cancel')}</AlertDialogClose>
          {unknown && <AlertDialogClose value="merge" render={<Button />}>{t('account.merge')}</AlertDialogClose>}
          <AlertDialogClose value="replace" render={<Button variant="outline" className="text-bad" />}>{t('account.replace')}</AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
