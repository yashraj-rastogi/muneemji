import { PrintReceipt } from '../components/PrintReceipt';
import { useState, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AppShell } from '../components/AppShell';
import { db } from '../db/schema';
import { timeline, quickTotals } from '../domain/activity';
import { post, balance } from '../db/book';
import {
  money,
  paise,
  subtotal,
  value,
  type Line,
  type Entry,
} from '../domain/trade';
import { generateId } from '../lib/uuid';
import { generateWhatsAppLink, phoneNumber } from '../domain/share';
import { useTranslation } from '../i18n';

function downloadText(content: string, file: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: 'text/plain;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = file + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const box = 'rounded-2xl border border-line bg-surface p-4 space-y-3 shadow-xs';
const field = 'w-full min-w-0 p-3 rounded-xl bg-canvas border border-line';
const action =
  'rounded-xl bg-brand text-white p-3 font-bold disabled:opacity-40';
const light = 'rounded-xl bg-brand-soft text-brand-dark p-3 font-semibold';
const tabs = ['Bill', 'Orders', 'Khata', 'Today', 'History'] as const;
const modes = ['Cash', 'UPI', 'Credit'] as const;
type Tab = (typeof tabs)[number];
const stamp = (e: Entry) => new Date(e.at).toLocaleString('en-IN');
const unit = (l: Line) =>
  l.unit === 'pcs' ? 'piece' : l.unit === 'g' ? 'kg' : 'L';

export default function Book() {
  const { lang, t: label } = useTranslation();
  const items =
    useLiveQuery(() => db.items.filter((i) => !i.archived).toArray()) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.toArray()) ?? [];
  const history =
    useLiveQuery(() => db.book.orderBy('at').reverse().toArray()) ?? [];
  const store = useLiveQuery(async () =>
    String((await db.settings.get('shopName'))?.value || 'MuneemJi'),
  );
  const [tab, select] = useState<Tab>('Bill');
  const [lines, set] = useState<Line[]>([]);
  const [party, name] = useState('');
  const [phone, contact] = useState('');
  const [mode, pay] = useState<Entry['mode']>('Cash');
  const [discount, reduce] = useState('0');
  const [query, search] = useState('');
  const [error, warn] = useState('');
  const [view, focus] = useState('');
  const [supplier, wholesale] = useState(false);
  const lock = useRef(false);
  const order = tab === 'Orders';
  const total = subtotal(lines) - (order ? 0 : paise(discount));
  const accounts = [
    ...new Set(
      history
        .filter((e) =>
          supplier
            ? e.kind === 'delivery'
            : e.kind === 'bill' && e.mode === 'Credit',
        )
        .map((e) => e.party),
    ),
  ];
  const change = (next: Tab) => {
    if (lines.length && next !== tab && !confirm('Discard the current draft?'))
      return;
    if (next !== tab) {
      set([]);
      name('');
      contact('');
      pay('Cash');
      reduce('0');
      search('');
      focus('');
      warn('');
      select(next);
    }
  };
  const save = async (entry: Entry) => {
    if (lock.current) return;
    lock.current = true;
    try {
      await post(entry);
      set([]);
      name('');
      contact('');
      pay('Cash');
      reduce('0');
      search('');
      warn('');
      focus(entry.id);
      select('History');
      window.scrollTo(0, 0);
    } catch (err) {
      warn(
        err instanceof Error && err.message === 'INSUFFICIENT'
          ? 'Insufficient stock. Check the quantities. Nothing was saved.'
          : err instanceof Error && err.message.length < 100
            ? err.message
            : 'Check the name, prices and quantities.',
      );
      window.scrollTo(0, 0);
    } finally {
      lock.current = false;
    }
  };
  const draft: Entry = {
    id: generateId(),
    at: Date.now(),
    party: party.trim(),
    phone,
    kind: order ? 'order' : 'bill',
    mode: order ? 'Credit' : mode,
    discount: order ? 0 : paise(discount),
    total,
    lines,
  };
  const [filter, setFilter] = useState('');
  const [date, setDate] = useState('');
  const [term, setTerm] = useState('');
  const [limit, more] = useState(50);
  const moves = useLiveQuery(() => db.movements.toArray()) ?? [];
  const allItems = useLiveQuery(() => db.items.toArray()) ?? [];
  const quick = quickTotals(moves, new Date().setHours(0, 0, 0, 0));
  const events =
    tab === 'History' ? timeline(history, moves, allItems, lang) : [];
  const shown = events.filter((e) =>
    view
      ? e.id === view
      : (!filter || e.kind === filter) &&
        (!date ||
          new Date(e.at).toDateString() ===
            new Date(date + 'T00:00:00').toDateString()) &&
        e.search.toLowerCase().includes(term.trim().toLowerCase()),
  );
  const today = history.filter((e) => e.at >= new Date().setHours(0, 0, 0, 0));
  const sum = (kind: Entry['kind'], m?: Entry['mode']) =>
    today
      .filter((e) => e.kind === kind && (!m || e.mode === m))
      .reduce((n, e) => n + e.total, 0);
  const sales = today.filter((e) => e.kind === 'bill' || e.kind === 'refund');
  const profit =
    Number.isFinite(quick.cost) &&
    sales.every((e) => e.lines.every((l) => l.cost !== undefined))
      ? money(
          sales.reduce(
            (s, e) =>
              s +
              (e.kind === 'refund' ? -1 : 1) *
                (e.total - e.lines.reduce((n, l) => n + value(l, l.cost), 0)),
            quick.revenue - quick.cost,
          ),
        )
      : label('book.missing');
  const report = [
    store,
    new Date().toLocaleDateString('en-IN'),
    label('book.net') + ' ' + money(sum('bill') - sum('refund')),
    ...modes.map(
      (m) =>
        label('book.' + m) +
        ' ' +
        label('book.sales') +
        ' ' +
        money(sum('bill', m) - sum('refund', m)),
    ),
    label('book.collected') + ' ' + money(sum('collection')),
    label('book.received') +
      ' ' +
      money(sum('delivery') - sum('purchaseReturn')),
    label('book.paid') + ' ' + money(sum('payment')),
    label('book.profit') + ' ' + profit,
    label('activity.quick') +
      ' · ' +
      money(quick.revenue) +
      ' (' +
      quick.priced +
      ')',
    label('activity.unpriced') + ' · ' + quick.unpriced,
    label('activity.total') +
      ' · ' +
      money(sum('bill') - sum('refund') + quick.revenue),
  ].join('\n');
  const receipt = (e: Entry) =>
    [
      store,
      e.kind.toUpperCase() + ' · ' + stamp(e),
      '#' + e.id.slice(0, 8),
      e.kind === 'refund' && e.against ? label('book.original') + ' #' + e.against.slice(0, 8) : '',
      e.party,
      ...e.lines.map(
        (l) =>
          l.name +
          ' · ' +
          l.qty +
          ' ' +
          l.unit +
          ' × ' +
          money(l.price) +
          '/' +
          unit(l) +
          ' = ' +
          money(value(l)),
      ),
      e.discount ? label('book.less') + ' ' + money(e.discount) : '',
      money(e.total) + ' · ' + (e.kind === 'order' ? 'Requested' : e.mode),
    ]
      .filter(Boolean)
      .join('\n');
  function follow(e: Entry) {
    if (e.kind === 'bill' && !history.some((h) => h.against === e.id))
      return (
        <button
          className={light}
          onClick={() => {
            if (confirm('Return the entire bill and restore the items?'))
              void save({
                ...e,
                id: generateId(),
                against: e.id,
                kind: 'refund',
              });
          }}
        >
          Return full bill
        </button>
      );
    if (e.kind !== 'order' && e.kind !== 'delivery') return null;
    const left = e.lines
      .map((l) => ({
        ...l,
        qty:
          l.qty -
          history
            .filter((h) => h.against === e.id)
            .reduce(
              (n, h) => n + (h.lines.find((i) => i.item === l.item)?.qty || 0),
              0,
            ),
      }))
      .filter((l) => l.qty > 0);
    const receiving = e.kind === 'order';
    if (!left.length)
      return <p>{receiving ? 'Received in full' : 'Returned in full'}</p>;
    return (
      <details>
        <summary className={light}>
          {receiving ? 'Receive pending goods' : 'Return to supplier'}
        </summary>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const selected = left
              .map((l) => ({ ...l, qty: Number(data.get(l.item)) }))
              .filter((l) => l.qty);
            if (
              selected.length &&
              confirm('Update stock by ' + money(subtotal(selected)) + '?')
            )
              void save({
                ...e,
                id: generateId(),
                against: e.id,
                kind: receiving ? 'delivery' : 'purchaseReturn',
                lines: selected,
                total: subtotal(selected),
              });
          }}
        >
          {left.map((l) => (
            <label key={l.item}>
              {l.name} · up to {l.qty} {l.unit}
              <input
                type="number"
                min="0"
                max={l.qty}
                className={field}
                defaultValue="0"
                name={l.item}
              />
            </label>
          ))}
          <button className={action}>Confirm quantities</button>
        </form>
      </details>
    );
  }
  return (
    <AppShell headerTitle={label('book.title')} headerSubtitle={store}>
      <div className="space-y-3">
        <nav className="flex flex-wrap gap-1">
          {tabs.map((t) => (
            <button
              key={t}
              className={tab === t ? action : light}
              onClick={() => change(t)}
            >
              {label('book.' + t)}
            </button>
          ))}
        </nav>
        {error && (
          <p role="alert" className="text-danger font-bold">
            {error}
          </p>
        )}
        {(order || tab === 'Bill') && (
          <>
            <div className={box}>
              <h2 className="font-bold text-lg">
                {label(order ? 'book.purchase' : 'book.new')}
              </h2>
              {order && (
                <select
                  className={field}
                  onChange={(ev) => {
                    const s = suppliers.find((i) => i.id === ev.target.value);
                    name(s?.name || '');
                    contact(s?.whatsapp || '');
                  }}
                >
                  <option value="">Choose supplier</option>
                  {suppliers.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <input
                className={field}
                placeholder={label(order ? 'book.supplier' : 'book.customer')}
                maxLength={150}
                value={party}
                onChange={(e) => name(e.target.value)}
              />
              <input
                className={field}
                placeholder={label('book.mobile')}
                type="tel"
                value={phone}
                onChange={(e) => contact(e.target.value)}
              />
              <input
                className={field}
                type="search"
                value={query}
                placeholder={label('book.search')}
                onChange={(e) => search(e.target.value)}
              />
              <div className="max-h-36 overflow-auto">
                {items
                  .filter(
                    (i) =>
                      !lines.some((l) => l.item === i.id) &&
                      [...Object.values(i.names), ...i.aliases]
                        .join(' ')
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                  )
                  .map((i) => (
                    <button
                      key={i.id}
                      className="text-left w-full p-3 border-b border-line"
                      onClick={() => {
                        set([
                          ...lines,
                          {
                            item: i.id,
                            name: i.names[lang],
                            unit: i.baseUnit,
                            qty: i.defaultSaleQty,
                            price:
                              (order ? i.costPricePaise : i.sellPricePaise) ||
                              0,
                            cost: i.costPricePaise,
                          },
                        ]);
                        search('');
                      }}
                    >
                      + {i.emoji} {i.names[lang]}
                    </button>
                  ))}
              </div>
            </div>
            {lines.map((l) => (
              <section key={l.item} className={box}>
                <button
                  className="float-right text-danger"
                  onClick={() => set(lines.filter((i) => i !== l))}
                >
                  Remove
                </button>
                <strong>{l.name}</strong>
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    Qty ({l.unit})
                    <input
                      className={field}
                      type="number"
                      min="1"
                      max="10000000"
                      defaultValue={l.qty}
                      onChange={(e) =>
                        set(
                          lines.map((i) =>
                            i === l
                              ? {
                                  ...i,
                                  qty: e.target.validity.valid
                                    ? Number(e.target.value)
                                    : 0,
                                }
                              : i,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    ₹ / {unit(l)}
                    <input
                      className={field}
                      type="number"
                      min="0.01"
                      step=".01"
                      defaultValue={l.price ? l.price / 100 : ''}
                      onChange={(e) =>
                        set(
                          lines.map((i) =>
                            i === l
                              ? {
                                  ...i,
                                  price:
                                    paise(e.target.value) <= 100000000
                                      ? paise(e.target.value)
                                      : 0,
                                }
                              : i,
                          ),
                        )
                      }
                    />
                  </label>
                </div>
                <p>
                  {money(value(l))}{' '}
                  {items.find((i) => i.id === l.item)?.mrpPaise
                    ? ' · MRP ' +
                      money(items.find((i) => i.id === l.item)!.mrpPaise!)
                    : ''}
                </p>
              </section>
            ))}
            <div className={box}>
              {!order && (
                <>
                  <label>
                    {label('book.discount')}
                    <input
                      className={field}
                      type="number"
                      min="0"
                      step=".01"
                      value={discount}
                      onChange={(e) => reduce(e.target.value)}
                      onBlur={() => {
                        if (!discount) reduce('0');
                      }}
                    />
                  </label>
                  <div className="flex gap-2">
                    {modes.map((m) => (
                      <button
                        key={m}
                        className={mode === m ? action : light}
                        onClick={() => pay(m)}
                      >
                        {label('book.' + m)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p className="text-sm">
                {order
                  ? 'Stock changes on receipt. Record payments in Khata.'
                  : label('book.method')}
              </p>
              <button
                className={action + ' w-full'}
                disabled={
                  !Number.isSafeInteger(total) ||
                  total <= 0 ||
                  lines.some(
                    (l) =>
                      !Number.isSafeInteger(l.qty) || l.qty <= 0 || !l.price,
                  )
                }
                onClick={() => save(draft)}
              >
                {label(order ? 'book.saveOrder' : 'book.saveBill')} ·{' '}
                {money(total || 0)}
              </button>
            </div>
          </>
        )}
        {tab === 'Today' && (
          <section className={box}>
            <pre className="whitespace-pre-wrap font-sans leading-8">
              {report}
            </pre>
            <button
              className={action}
              onClick={() =>
                downloadText(
                  report,
                  'Closing-' + new Date().toLocaleDateString('en-CA'),
                )
              }
            >
              {label('book.download')}
            </button>
            <a
              className={light + ' block'}
              href={generateWhatsAppLink('', report)}
            >
              {label('book.share')}
            </a>
          </section>
        )}
        {tab === 'Khata' && (
          <>
            <button
              className={supplier ? light : action}
              onClick={() => wholesale(false)}
            >
              {label('book.customers')}
            </button>{' '}
            <button
              className={supplier ? action : light}
              onClick={() => wholesale(true)}
            >
              {label('book.suppliers')}
            </button>
            {!accounts.length && (
              <p>
                {supplier
                  ? 'Receive an order to create a payable.'
                  : 'Save a credit bill to start a khata.'}
              </p>
            )}
            {accounts.map((key) => {
              const due = balance(history, key, supplier);
              const rows = history.filter(
                (e) =>
                  e.party === key &&
                  (supplier
                    ? ['delivery', 'payment', 'purchaseReturn'].includes(e.kind)
                    : e.kind === 'collection' ||
                      (e.mode === 'Credit' &&
                        ['bill', 'refund'].includes(e.kind))),
              );
              const number = phoneNumber(
                rows.find((e) => e.phone)?.phone || '',
              );
              return (
                <section key={key} className={box}>
                  <h3 className="font-bold">
                    {key} · {money(due)}
                  </h3>
                  <details>
                    <summary>{label('book.statement')}</summary>
                    {rows.map((e) => (
                      <p key={e.id}>
                        {stamp(e)} · {e.kind} {money(e.total)}
                      </p>
                    ))}
                  </details>
                  {due > 0 && (
                    <>
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const data = new FormData(event.currentTarget);
                          void save({
                            ...draft,
                            party: key,
                            phone: number,
                            total: paise(String(data.get('amount'))),
                            mode: data.get('pay') === 'UPI' ? 'UPI' : 'Cash',
                            kind: supplier ? 'payment' : 'collection',
                          });
                        }}
                      >
                        <input
                          required
                          name="amount"
                          className={field}
                          type="number"
                          step=".01"
                          min=".01"
                          max={due / 100}
                          placeholder={label('book.amount')}
                        />
                        <select name="pay">
                          <option>Cash</option>
                          <option>UPI</option>
                        </select>
                        <button className={action}>
                          {label(supplier ? 'book.pay' : 'book.collect')}
                        </button>
                      </form>
                      {!supplier && (
                        <a
                          className="block text-brand-dark"
                          href={generateWhatsAppLink(
                            number,
                            'Namaste ' +
                              key +
                              ', pending balance at ' +
                              store +
                              ' is ' +
                              money(due) +
                              '. Please confirm payment.',
                          )}
                        >
                          Open WhatsApp reminder
                        </a>
                      )}
                    </>
                  )}
                </section>
              );
            })}
          </>
        )}
        {tab === 'History' && (
          <>
            {view && (
              <button className={light} onClick={() => focus('')}>
                Show all entries
              </button>
            )}
            {!view && (
              <div className={box}>
                <input
                  className={field}
                  placeholder={label('book.search')}
                  type="search"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                />
                <select
                  aria-label="Transaction type"
                  className={field}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">{label('activity.all')}</option>
                  {Array.from(new Set(events.map((e) => e.kind))).map((k) => (
                    <option key={k} value={k}>
                      {label('activity.' + k)}
                    </option>
                  ))}
                </select>
                <input
                  className={field}
                  type="date"
                  aria-label="Transaction date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            )}
            {!shown.length && <p>No entries yet.</p>}
            {shown.slice(0, limit).map((row) => {
              if ('movement' in row) {
                const m = row.movement;
                return (
                  <section className={box} key={row.id}>
                    <p className="text-xs">
                      {label('activity.' + row.kind)} ·{' '}
                      {new Date(m.at).toLocaleString('en-IN')}
                    </p>
                    <strong className={row.reversed ? 'line-through' : ''}>
                      {row.name} · {m.qty} {row.unit}
                    </strong>
                    {row.reversed && <p>{label('activity.VOID')}</p>}
                    {m.type === 'SALE' && (
                      <p>
                        {m.salePaise === undefined
                          ? label('activity.unpriced')
                          : money(m.salePaise)}
                      </p>
                    )}
                  </section>
                );
              }
              const e = row.entry;
              return (
                <section key={e.id} className={box}>
                  <pre className="font-sans whitespace-pre-wrap break-words">
                    {receipt(e)}
                  </pre>
                  <a
                    className="block text-brand-dark"
                    href={generateWhatsAppLink(e.phone, receipt(e))}
                  >
                    Open WhatsApp draft
                  </a>
                  <button
                    className={light}
                    onClick={() => downloadText(receipt(e), 'MuneemJi-' + e.id)}
                  >
                    {label('book.receipt')}
                  </button>
                    {(e.kind === 'bill' || e.kind === 'refund') && <PrintReceipt text={receipt(e)} />}
                  {follow(e)}
                </section>
              );
            })}
            {shown.length > limit && (
              <button className={light} onClick={() => more(limit + 50)}>
                {label('activity.more')}
              </button>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
