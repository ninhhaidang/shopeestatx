import { useMemo } from 'react';
import { deliveryDateOf } from '../../dashboard/delivery-date.js';
import { mayHaveRoundedId } from '../../dashboard/merge.js';
import { t } from '../../i18n/index.js';
import { formatDateTime } from '../../i18n/format.js';
import type { OrderData } from '../../types/index.js';
import { money } from '../format';

export function HistoryReview({ data }: { data: OrderData }) {
  const atRisk = useMemo(() => data.orders.some(mayHaveRoundedId), [data.orders]);
  const pending = data.pendingReview ?? [];
  if (!atRisk && !pending.length) return null;

  return (
    <section aria-label={t('history.review')} className="mx-auto mb-4 grid max-w-[104rem] gap-2 rounded-xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn-fg">
      {atRisk && <p>{t('history.rounded')}</p>}
      {pending.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">{t('history.pending', { n: pending.length })}</summary>
          <p className="my-2">{t('history.withheld')}</p>
          <ul className="max-h-64 divide-y divide-warn-line overflow-y-auto [overflow-wrap:anywhere]">
            {pending.map(order => {
              const delivered = deliveryDateOf(order);
              return (
                <li key={order.orderId} className="py-2">
                  <p className="font-medium">{order.name} · {money(order.refundAmount || order.subTotal)}</p>
                  <p>{order.shopName} · {order.status}</p>
                  <p className="num"><span>{order.orderId}</span> · {delivered ? formatDateTime(delivered) : t('table.noDate')}</p>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
