import { createPortal, flushSync } from 'react-dom';
import { useState } from 'react';
import { useTranslation } from '../i18n';

export function PrintReceipt({ text }: { text: string }) {
  const { t } = useTranslation();
  const [printing, setPrinting] = useState(false);
  function print() {
    flushSync(() => setPrinting(true));
    // Keep the selected receipt available until the native dialog closes.
    window.addEventListener('afterprint', () => setPrinting(false), { once: true });
    window.print();
  }
  return (
    <>
      <button type="button" className="block min-h-14 text-brand-dark font-bold" onClick={print}>
        {t('book.print')}
      </button>
      {printing && createPortal(
        <article id="shop-receipt">
          <style>{`
            @media screen { #shop-receipt { display: none } }
            @media print {
              @page { margin: 5mm }
              body > :not(#shop-receipt) { display: none !important }
              html, body { display:block!important; height:auto!important; overflow:visible!important; background:white!important }
              #shop-receipt { color:black; font: 10pt/1.5 sans-serif; max-width:72mm; margin:auto; white-space:pre-wrap; overflow-wrap:anywhere }
              #shop-receipt::first-line { font-size:14pt; font-weight:bold }
            }
          `}</style>
          {text}
        </article>, document.body)}
    </>
  );
}
