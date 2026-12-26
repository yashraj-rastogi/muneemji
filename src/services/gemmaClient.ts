export interface ExtractedBillItem {
  raw_text: string;
  name_guess: string;
  quantity: number | null;
  unit: string | null;
  confidence: number;
}

/**
 * Suggest item details via Gemma 4 Smart Add (G2)
 */
export async function suggestItem(name: string): Promise<any> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  if (!isOnline) {
    return null;
  }

  try {
    const response = await fetch('/api/gemma/suggest-item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });

    if (!response.ok) return null;
    const json = await response.json();
    return json.ok ? json.data : null;
  } catch {
    return null;
  }
}
